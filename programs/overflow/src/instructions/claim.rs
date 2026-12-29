//! `claim(leg: u8)`: send the bought tokens straight to the owner. Anyone may
//! call this.
//!
//! Accounts: route, base_mint, owner_base (writable; must be the owner's own
//! associated token account), presale (writable), presale_base_vault
//! (writable), presale_authority, escrow (writable), event_authority,
//! presale_program, memo_program, token_program.

use pinocchio::{AccountView, ProgramResult};

use crate::{
    checks::{self, AccountList, TOKEN_PROGRAM_ID},
    error::{require, CheckError, OverflowError},
    presale::{self, Payout, MEMO_PROGRAM_ID, PRESALE_AUTHORITY, PRESALE_PROGRAM_ID},
    state::{LegStatus, Route, RouteSeeds},
};

pub fn process(accounts: &[AccountView], args: &[u8]) -> ProgramResult {
    let &[leg, ..] = args else {
        return Err(CheckError::InstructionDidNotDeserialize.into());
    };

    let mut list = AccountList::new(accounts);
    let route = list.next()?;
    let state = Route::load(route)?;
    let base_mint = list.next()?;
    checks::mint(base_mint)?;
    let owner_base = list.next()?;
    let owner_base_account = checks::token_account(owner_base)?;
    let presale = list.next()?;
    let presale_base_vault = list.next()?;
    let presale_authority = list.next()?;
    let escrow = list.next()?;
    let event_authority = list.next()?;
    let presale_program = list.next()?;
    let memo_program = list.next()?;
    let token_program = list.next()?;
    checks::program(token_program, &TOKEN_PROGRAM_ID)?;

    checks::no_duplicates(
        &[
            (route, false),
            (base_mint, false),
            (owner_base, true),
            (presale, true),
            (presale_base_vault, true),
            (presale_authority, false),
            (escrow, true),
            (event_authority, false),
            (presale_program, false),
            (memo_program, false),
            (token_program, false),
        ],
        &[],
    )?;
    state.check_address(route.address())?;

    // The bought tokens can only go to the route owner's own token account.
    checks::writable(owner_base)?;
    checks::address(owner_base, &checks::associated_token_address(&state.owner, base_mint.address()))?;
    require(owner_base_account.owner == state.owner, CheckError::ConstraintTokenOwner)?;
    checks::writable(presale)?;
    checks::writable(presale_base_vault)?;
    checks::address(presale_authority, &PRESALE_AUTHORITY)?;
    checks::writable(escrow)?;
    checks::address(presale_program, &PRESALE_PROGRAM_ID)?;
    checks::address(memo_program, &MEMO_PROGRAM_ID)?;
    require(&owner_base_account.mint == base_mint.address(), CheckError::ConstraintTokenMint)?;

    // Handler.
    require(leg < state.leg_count, OverflowError::WrongLegStatus)?;
    let entry = *state.legs.get(leg as usize).ok_or(OverflowError::WrongLegStatus)?;
    require(entry.status == LegStatus::Settled, OverflowError::WrongLegStatus)?;
    require(&entry.presale == presale.address(), OverflowError::WrongPresale)?;
    presale::require_escrow_of(escrow, &entry.presale, route.address())?;
    presale::escrow_deposit(escrow, &entry.presale, route.address())?;

    let payout = Payout {
        program: presale_program,
        presale,
        vault: presale_base_vault,
        mint: base_mint,
        presale_authority,
        escrow,
        destination: owner_base,
        owner: route,
        token_program,
        memo_program,
        event_authority,
    };
    RouteSeeds::of(&state).sign(|signers| payout.claim(signers))
}
