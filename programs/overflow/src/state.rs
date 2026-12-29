use anchor_lang::prelude::*;

pub const MAX_LEGS: usize = 3;
pub const ROUTE_SEED: &[u8] = b"route";

/// One backer's ranked list of raises, plus the money moving through it.
///
/// The Route PDA itself owns the presale escrows and the quote-token vault, so
/// the program can collect refunds without the backer being online. Funds can
/// only ever go to (a) the raises the owner ranked or (b) the owner.
#[account]
#[derive(InitSpace)]
pub struct Route {
    pub owner: Pubkey,
    pub quote_mint: Pubkey,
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

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace)]
pub struct Leg {
    pub presale: Pubkey,
    /// Quote tokens sent into this raise.
    pub deposited: u64,
    /// Quote tokens that came back.
    pub refunded: u64,
    pub status: LegStatus,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, PartialEq, Eq, Debug, InitSpace)]
pub enum LegStatus {
    #[default]
    Pending,
    /// Money is in the raise.
    Active,
    /// Raise succeeded. Any overflow has been collected.
    Settled,
    /// Raise missed its minimum. Everything came back.
    Failed,
    /// Never entered.
    Skipped,
    /// Owner pulled out while the raise was still open.
    Withdrawn,
}

impl Route {
    pub fn is_finished(&self) -> bool {
        self.stopped || self.current >= self.leg_count
    }

    pub fn current_leg(&self) -> Result<Leg> {
        require!(!self.stopped, crate::error::OverflowError::RouteStopped);
        require!(
            self.current < self.leg_count,
            crate::error::OverflowError::WrongLegStatus
        );
        Ok(self.legs[self.current as usize])
    }
}
