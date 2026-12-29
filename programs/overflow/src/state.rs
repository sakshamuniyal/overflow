//! The Route account: one backer's ranked list of raises, plus the money
//! moving through it.
//!
//! The Route PDA itself owns the presale escrows and the quote-token vault, so
//! the program can collect refunds without the backer being online. Funds can
//! only ever go to (a) the raises the owner ranked or (b) the owner.
//!
//! The bytes are the Anchor version's Borsh layout, unchanged:
//!
//! | Offset | Field |
//! |---|---|
//! | 0..8 | discriminator |
//! | 8..40 | owner |
//! | 40..72 | quote_mint |
//! | 72..80 | id, u64 |
//! | 80 | bump |
//! | 81 | leg_count |
//! | 82 | current |
//! | 83 | stopped, 0 or 1 |
//! | 84..92 | created_at, i64 |
//! | 92..100 | initial_deposit, u64 |
//! | 100..247 | 3 legs of 49 bytes: presale, deposited u64, refunded u64, status u8 |

use pinocchio::{
    cpi::{Seed, Signer},
    error::ProgramError,
    AccountView, Address,
};

use crate::error::{require, CheckError, OverflowError};

pub const MAX_LEGS: usize = 3;
pub const ROUTE_SEED: &[u8] = b"route";
pub const ROUTE_DISCRIMINATOR: [u8; 8] = [80, 179, 58, 115, 52, 19, 146, 134];
pub const ROUTE_LEN: usize = 247;

const LEGS_OFFSET: usize = 100;
const LEG_LEN: usize = 49;

#[derive(Clone, Copy, Default, PartialEq, Eq, Debug)]
#[repr(u8)]
pub enum LegStatus {
    #[default]
    Pending = 0,
    /// Money is in the raise.
    Active = 1,
    /// Raise succeeded. Any overflow has been collected.
    Settled = 2,
    /// Raise missed its minimum. Everything came back.
    Failed = 3,
    /// Never entered.
    Skipped = 4,
    /// Owner pulled out while the raise was still open.
    Withdrawn = 5,
}

impl LegStatus {
    fn from_byte(byte: u8) -> Option<Self> {
        Some(match byte {
            0 => Self::Pending,
            1 => Self::Active,
            2 => Self::Settled,
            3 => Self::Failed,
            4 => Self::Skipped,
            5 => Self::Withdrawn,
            _ => return None,
        })
    }
}

#[derive(Clone, Copy, Default)]
pub struct Leg {
    pub presale: Address,
    /// Quote tokens sent into this raise.
    pub deposited: u64,
    /// Quote tokens that came back.
    pub refunded: u64,
    pub status: LegStatus,
}

#[derive(Clone, Copy)]
pub struct Route {
    pub owner: Address,
    pub quote_mint: Address,
    pub id: u64,
    pub bump: u8,
    pub leg_count: u8,
    /// Index of the leg being worked on. Equals `leg_count` when finished.
    pub current: u8,
    pub stopped: bool,
    pub created_at: i64,
    pub initial_deposit: u64,
    pub legs: [Leg; MAX_LEGS],
}

fn address_at(data: &[u8], offset: usize) -> Address {
    let mut bytes = [0u8; 32];
    bytes.copy_from_slice(&data[offset..offset + 32]);
    Address::new_from_array(bytes)
}

fn u64_at(data: &[u8], offset: usize) -> u64 {
    let mut bytes = [0u8; 8];
    bytes.copy_from_slice(&data[offset..offset + 8]);
    u64::from_le_bytes(bytes)
}

impl Route {
    /// Reads a Route account with the checks Anchor's `Account<Route>` made,
    /// in the same order and with the same errors.
    pub fn load(account: &AccountView) -> Result<Self, ProgramError> {
        require(
            !(account.owned_by(&pinocchio_system::ID) && account.lamports() == 0),
            CheckError::AccountNotInitialized,
        )?;
        require(account.owned_by(&crate::ID), CheckError::AccountOwnedByWrongProgram)?;
        let data = account.try_borrow()?;
        require(data.len() >= 8, CheckError::AccountDiscriminatorNotFound)?;
        require(data[..8] == ROUTE_DISCRIMINATOR, CheckError::AccountDiscriminatorMismatch)?;
        Self::decode(&data)
    }

    /// Decodes everything after the discriminator. Rejects short data, a
    /// `stopped` byte other than 0 or 1, and unknown leg status bytes.
    pub fn decode(data: &[u8]) -> Result<Self, ProgramError> {
        require(data.len() >= ROUTE_LEN, CheckError::AccountDidNotDeserialize)?;
        let stopped = match data[83] {
            0 => false,
            1 => true,
            _ => return Err(CheckError::AccountDidNotDeserialize.into()),
        };
        let mut legs = [Leg::default(); MAX_LEGS];
        for (i, leg) in legs.iter_mut().enumerate() {
            let at = LEGS_OFFSET + i * LEG_LEN;
            leg.presale = address_at(data, at);
            leg.deposited = u64_at(data, at + 32);
            leg.refunded = u64_at(data, at + 40);
            leg.status =
                LegStatus::from_byte(data[at + 48]).ok_or(CheckError::AccountDidNotDeserialize)?;
        }
        Ok(Self {
            owner: address_at(data, 8),
            quote_mint: address_at(data, 40),
            id: u64_at(data, 72),
            bump: data[80],
            leg_count: data[81],
            current: data[82],
            stopped,
            created_at: u64_at(data, 84) as i64,
            initial_deposit: u64_at(data, 92),
            legs,
        })
    }

    /// Writes the whole account, discriminator included, as Anchor did when an
    /// instruction finished. The caller has checked the account is writable.
    pub fn store(&self, account: &AccountView) -> Result<(), ProgramError> {
        // `AccountView` is a copyable pointer to the runtime's account; the
        // borrow flag lives in the account itself, so a copy is still guarded.
        let mut account = *account;
        let mut data = account.try_borrow_mut()?;
        require(data.len() >= ROUTE_LEN, CheckError::AccountDidNotDeserialize)?;
        data[..8].copy_from_slice(&ROUTE_DISCRIMINATOR);
        data[8..40].copy_from_slice(self.owner.as_ref());
        data[40..72].copy_from_slice(self.quote_mint.as_ref());
        data[72..80].copy_from_slice(&self.id.to_le_bytes());
        data[80] = self.bump;
        data[81] = self.leg_count;
        data[82] = self.current;
        data[83] = self.stopped as u8;
        data[84..92].copy_from_slice(&self.created_at.to_le_bytes());
        data[92..100].copy_from_slice(&self.initial_deposit.to_le_bytes());
        for (i, leg) in self.legs.iter().enumerate() {
            let at = LEGS_OFFSET + i * LEG_LEN;
            data[at..at + 32].copy_from_slice(leg.presale.as_ref());
            data[at + 32..at + 40].copy_from_slice(&leg.deposited.to_le_bytes());
            data[at + 40..at + 48].copy_from_slice(&leg.refunded.to_le_bytes());
            data[at + 48] = leg.status as u8;
        }
        Ok(())
    }

    pub fn is_finished(&self) -> bool {
        self.stopped || self.current >= self.leg_count
    }

    pub fn current_leg(&self) -> Result<Leg, ProgramError> {
        require(!self.stopped, OverflowError::RouteStopped)?;
        require(self.current < self.leg_count, OverflowError::WrongLegStatus)?;
        self.legs
            .get(self.current as usize)
            .copied()
            .ok_or_else(|| OverflowError::WrongLegStatus.into())
    }

    /// Moves to the next leg.
    pub fn advance(&mut self) -> Result<(), ProgramError> {
        self.current = self.current.checked_add(1).ok_or(ProgramError::ArithmeticOverflow)?;
        Ok(())
    }

    /// Checks `address` is the PDA this route's stored owner, id and bump give.
    pub fn check_address(&self, address: &Address) -> Result<(), ProgramError> {
        let derived = Address::create_program_address(
            &[ROUTE_SEED, self.owner.as_ref(), &self.id.to_le_bytes(), &[self.bump]],
            &crate::ID,
        )
        .map_err(|_| CheckError::ConstraintSeeds)?;
        require(&derived == address, CheckError::ConstraintSeeds)
    }
}

/// The seeds the route PDA signs with: `["route", owner, id, bump]`.
pub struct RouteSeeds {
    owner: Address,
    id: [u8; 8],
    bump: [u8; 1],
}

impl RouteSeeds {
    pub fn new(owner: &Address, id: u64, bump: u8) -> Self {
        Self { owner: *owner, id: id.to_le_bytes(), bump: [bump] }
    }

    pub fn of(route: &Route) -> Self {
        Self::new(&route.owner, route.id, route.bump)
    }

    /// Runs `f` with the route as the one signer of a CPI.
    pub fn sign<R>(&self, f: impl FnOnce(&[Signer]) -> R) -> R {
        let seeds = [
            Seed::from(ROUTE_SEED),
            Seed::from(self.owner.as_ref()),
            Seed::from(&self.id),
            Seed::from(&self.bump),
        ];
        f(&[Signer::from(&seeds)])
    }
}
