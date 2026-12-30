//! Account checks Anchor used to make for us, done by hand with the same
//! order and the same errors, plus the stricter ones added in this version.

use pinocchio::{
    error::ProgramError,
    sysvars::{clock::Clock, rent::RENT_ID, Sysvar},
    AccountView, Address,
};

use crate::error::{require, CheckError, OverflowError};

pub use pinocchio_associated_token_account::ID as ASSOCIATED_TOKEN_PROGRAM_ID;
pub use pinocchio_system::ID as SYSTEM_PROGRAM_ID;
pub use pinocchio_token::ID as TOKEN_PROGRAM_ID;

/// Hands out an instruction's accounts in order, failing as Anchor did when
/// the list runs out.
pub struct AccountList<'a> {
    accounts: &'a [AccountView],
}

impl<'a> AccountList<'a> {
    pub fn new(accounts: &'a [AccountView]) -> Self {
        Self { accounts }
    }

    pub fn next(&mut self) -> Result<&'a AccountView, ProgramError> {
        let (first, rest) =
            self.accounts.split_first().ok_or(CheckError::AccountNotEnoughKeys)?;
        self.accounts = rest;
        Ok(first)
    }

    /// The accounts after the named ones.
    pub fn rest(&self) -> &'a [AccountView] {
        self.accounts
    }
}

pub fn signer(account: &AccountView) -> Result<(), ProgramError> {
    require(account.is_signer(), CheckError::AccountNotSigner)
}

pub fn writable(account: &AccountView) -> Result<(), ProgramError> {
    require(account.is_writable(), CheckError::ConstraintMut)
}

pub fn address(account: &AccountView, expected: &Address) -> Result<(), ProgramError> {
    require(account.address() == expected, CheckError::ConstraintAddress)
}

/// One of the programs this instruction calls: the exact ID, and executable.
pub fn program(account: &AccountView, id: &Address) -> Result<(), ProgramError> {
    require(account.address() == id, CheckError::InvalidProgramId)?;
    require(account.executable(), CheckError::InvalidProgramExecutable)
}

/// The fields Overflow reads from an SPL token account.
#[derive(Clone, Copy)]
pub struct TokenAccount {
    pub mint: Address,
    pub owner: Address,
    pub amount: u64,
}

const TOKEN_ACCOUNT_LEN: usize = 165;
const MINT_LEN: usize = 82;

fn copy_address(data: &[u8], offset: usize) -> Address {
    let mut bytes = [0u8; 32];
    bytes.copy_from_slice(&data[offset..offset + 32]);
    Address::new_from_array(bytes)
}

/// An SPL `COption` tag: 0 for none, 1 for some. Anything else is corrupt.
fn coption_tag(data: &[u8], offset: usize) -> Result<(), ProgramError> {
    match data[offset..offset + 4] {
        [0, 0, 0, 0] | [1, 0, 0, 0] => Ok(()),
        _ => Err(ProgramError::InvalidAccountData),
    }
}

/// Anchor's `Account<T>` first step for SPL accounts: the account exists and
/// the Token program owns it.
fn owned_by_token_program(account: &AccountView) -> Result<(), ProgramError> {
    require(
        !(account.owned_by(&SYSTEM_PROGRAM_ID) && account.lamports() == 0),
        CheckError::AccountNotInitialized,
    )?;
    require(account.owned_by(&TOKEN_PROGRAM_ID), CheckError::AccountOwnedByWrongProgram)
}

/// Reads a token account's data as `spl_token::state::Account::unpack` does:
/// exactly 165 bytes, valid optional fields and state, and initialized.
pub fn unpack_token_account(account: &AccountView) -> Result<TokenAccount, ProgramError> {
    let data = account.try_borrow()?;
    require(data.len() == TOKEN_ACCOUNT_LEN, ProgramError::InvalidAccountData)?;
    coption_tag(&data, 72)?; // delegate
    let state = data[108];
    require(state <= 2, ProgramError::InvalidAccountData)?; // 0 uninitialized, 1 initialized, 2 frozen
    coption_tag(&data, 109)?; // is_native
    coption_tag(&data, 129)?; // close_authority
    require(state != 0, ProgramError::UninitializedAccount)?;
    let mut amount = [0u8; 8];
    amount.copy_from_slice(&data[64..72]);
    Ok(TokenAccount {
        mint: copy_address(&data, 0),
        owner: copy_address(&data, 32),
        amount: u64::from_le_bytes(amount),
    })
}

/// A token account, checked as Anchor's `Account<TokenAccount>` was.
pub fn token_account(account: &AccountView) -> Result<TokenAccount, ProgramError> {
    owned_by_token_program(account)?;
    unpack_token_account(account)
}

/// A mint, checked as Anchor's `Account<Mint>` was: owned by the Token
/// program, exactly 82 bytes, valid optional fields, and initialized.
pub fn mint(account: &AccountView) -> Result<(), ProgramError> {
    owned_by_token_program(account)?;
    let data = account.try_borrow()?;
    require(data.len() == MINT_LEN, ProgramError::InvalidAccountData)?;
    coption_tag(&data, 0)?; // mint_authority
    let initialized = data[45];
    require(initialized <= 1, ProgramError::InvalidAccountData)?;
    coption_tag(&data, 46)?; // freeze_authority
    require(initialized == 1, ProgramError::UninitializedAccount)
}

/// The associated token account of `wallet` for `mint` under SPL Token.
pub fn associated_token_address(wallet: &Address, mint: &Address) -> Address {
    Address::find_program_address(
        &[wallet.as_ref(), TOKEN_PROGRAM_ID.as_ref(), mint.as_ref()],
        &ASSOCIATED_TOKEN_PROGRAM_ID,
    )
    .0
}

/// Rejects an account list where an account the instruction writes to also
/// appears anywhere else. `named` pairs each named account with whether the
/// instruction writes to it; `rest` are the accounts after them, if read.
pub fn no_duplicates(named: &[(&AccountView, bool)], rest: &[AccountView]) -> Result<(), ProgramError> {
    for (i, (account, is_written)) in named.iter().enumerate() {
        if !is_written {
            continue;
        }
        let key = account.address();
        let clash = named
            .iter()
            .enumerate()
            .any(|(j, (other, _))| i != j && other.address() == key)
            || rest.iter().any(|other| other.address() == key);
        require(!clash, OverflowError::DuplicateAccount)?;
    }
    Ok(())
}

/// Chain time, in Unix seconds.
pub fn unix_timestamp() -> Result<i64, ProgramError> {
    Ok(Clock::get()?.unix_timestamp)
}

/// The cluster's rent rule, read in full so the result matches
/// `solana_program::rent::Rent::minimum_balance` whatever the threshold is.
pub struct Rent {
    lamports_per_byte_year: u64,
    exemption_threshold: f64,
}

impl Rent {
    pub fn get() -> Result<Self, ProgramError> {
        // Bincode layout: u64 lamports per byte-year, f64 threshold, u8 burn.
        let mut bytes = [0u8; 17];
        pinocchio::sysvars::get_sysvar(&mut bytes, &RENT_ID, 0)?;
        let mut lamports = [0u8; 8];
        lamports.copy_from_slice(&bytes[..8]);
        let mut threshold = [0u8; 8];
        threshold.copy_from_slice(&bytes[8..16]);
        Ok(Self {
            lamports_per_byte_year: u64::from_le_bytes(lamports),
            exemption_threshold: f64::from_le_bytes(threshold),
        })
    }

    pub fn minimum_balance(&self, data_len: usize) -> u64 {
        let base = (128 + data_len as u64).saturating_mul(self.lamports_per_byte_year);
        // Today's clusters use a threshold of 1 or 2. Both are exact in whole
        // numbers, so skip the floating point the general case needs.
        if self.exemption_threshold == 1.0 {
            base
        } else if self.exemption_threshold == 2.0 {
            base.saturating_mul(2)
        } else {
            (base as f64 * self.exemption_threshold) as u64
        }
    }

    pub fn is_exempt(&self, lamports: u64, data_len: usize) -> bool {
        lamports >= self.minimum_balance(data_len)
    }
}
