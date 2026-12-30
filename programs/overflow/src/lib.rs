//! Overflow: ranked-choice routing for oversubscribed raises.
//!
//! A backer deposits once and ranks up to three Meteora pro rata presales.
//! When a raise closes oversubscribed (or fails), anyone can call `roll` to
//! collect the refund and `enter_leg` to put it into the next raise. No admin
//! key exists, and money can only reach the ranked raises or the owner.
//!
//! Written with Pinocchio. Instructions, accounts, errors and events keep the
//! bytes of the Anchor version (tag `v0-anchor`), so its clients still work.

#![no_std]

pub mod checks;
pub mod error;
pub mod events;
pub mod instructions;
pub mod presale;
pub mod state;

use pinocchio::{error::ProgramError, AccountView, Address, ProgramResult};

use error::CheckError;

solana_address::declare_id!("FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa");

#[cfg(not(feature = "no-entrypoint"))]
mod entrypoint {
    pinocchio::program_entrypoint!(crate::process_instruction);
    // Nothing allocates: CPI account lists and data live on the stack.
    pinocchio::no_allocator!();
    pinocchio::nostd_panic_handler!();
}

/// The 8-byte instruction discriminators, as Anchor derived them.
pub mod discriminator {
    pub const OPEN_ROUTE: [u8; 8] = [243, 201, 234, 188, 74, 81, 36, 71];
    pub const ENTER_LEG: [u8; 8] = [41, 195, 32, 11, 233, 83, 150, 80];
    pub const ROLL: [u8; 8] = [143, 143, 93, 91, 13, 254, 64, 93];
    pub const SKIP_LEG: [u8; 8] = [198, 38, 4, 194, 60, 202, 78, 147];
    pub const CLAIM: [u8; 8] = [62, 198, 214, 193, 213, 159, 108, 210];
    pub const STOP: [u8; 8] = [42, 133, 32, 60, 171, 253, 184, 155];
    pub const SWEEP: [u8; 8] = [40, 23, 234, 175, 14, 61, 154, 177];
    /// Anchor's tag for self-CPI events. This program never takes one.
    pub const EVENT_STUB: [u8; 8] = [0xe4, 0x45, 0xa5, 0x2e, 0x51, 0xcb, 0x9a, 0x1d];
}

pub fn process_instruction(
    program_id: &Address,
    accounts: &mut [AccountView],
    data: &[u8],
) -> ProgramResult {
    if program_id != &ID {
        return Err(CheckError::DeclaredProgramIdMismatch.into());
    }
    let accounts: &[AccountView] = accounts;
    let Some((tag, args)) = data.split_first_chunk::<8>() else {
        return Err(CheckError::InstructionFallbackNotFound.into());
    };
    use discriminator::*;
    match *tag {
        OPEN_ROUTE => instructions::open_route::process(accounts, args),
        ENTER_LEG => instructions::enter_leg::process(accounts),
        ROLL => instructions::roll::process(accounts),
        SKIP_LEG => instructions::skip_leg::process(accounts),
        CLAIM => instructions::claim::process(accounts, args),
        STOP => instructions::stop::process(accounts),
        SWEEP => instructions::sweep::process(accounts),
        EVENT_STUB => Err(CheckError::EventInstructionStub.into()),
        _ => Err(CheckError::InstructionFallbackNotFound.into()),
    }
}

/// Chain time as the u64 the presale fields use. Before 1970 wraps, as the
/// Anchor version's `as u64` did.
pub(crate) fn unix_now() -> Result<u64, ProgramError> {
    Ok(checks::unix_timestamp()? as u64)
}
