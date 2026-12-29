//! `sweep`: once every raise is done, return leftovers to the owner. Anyone
//! may call this.
//!
//! Accounts: route, route_vault (writable), owner_quote (writable; must be the
//! owner's own associated token account), token_program.

use pinocchio::{AccountView, ProgramResult};
use pinocchio_token::instructions::Transfer;

use crate::{
    checks::{self, AccountList, TOKEN_PROGRAM_ID},
    error::{require, CheckError, OverflowError},
    events,
    state::{Route, RouteSeeds},
};

pub fn process(accounts: &[AccountView]) -> ProgramResult {
    let mut list = AccountList::new(accounts);
    let route = list.next()?;
    let state = Route::load(route)?;
    let route_vault = list.next()?;
    let vault = checks::token_account(route_vault)?;
    let owner_quote = list.next()?;
    let owner_quote_account = checks::token_account(owner_quote)?;
    let token_program = list.next()?;
    checks::program(token_program, &TOKEN_PROGRAM_ID)?;

    checks::no_duplicates(
        &[(route, false), (route_vault, true), (owner_quote, true), (token_program, false)],
        &[],
    )?;
    state.check_address(route.address())?;

    require(&vault.owner == route.address(), CheckError::ConstraintTokenOwner)?;
    require(
        route_vault.address() == &checks::associated_token_address(route.address(), &state.quote_mint),
        CheckError::ConstraintAssociated,
    )?;
    checks::writable(route_vault)?;
    checks::writable(owner_quote)?;
    checks::address(owner_quote, &checks::associated_token_address(&state.owner, &state.quote_mint))?;
    require(owner_quote_account.owner == state.owner, CheckError::ConstraintTokenOwner)?;
    require(vault.mint == state.quote_mint, CheckError::ConstraintTokenMint)?;
    require(owner_quote_account.mint == state.quote_mint, CheckError::ConstraintTokenMint)?;

    // Handler.
    require(state.is_finished(), OverflowError::RouteNotFinished)?;
    sweep_vault(&state, route, route_vault, vault.amount, owner_quote)
}

/// Sends the whole vault balance to the owner's token account, if there is
/// any. The caller has checked both token accounts and the Token program.
pub fn sweep_vault(
    state: &Route,
    route: &AccountView,
    route_vault: &AccountView,
    amount: u64,
    owner_quote: &AccountView,
) -> ProgramResult {
    if amount == 0 {
        return Ok(());
    }
    RouteSeeds::of(state).sign(|signers| {
        Transfer::new(route_vault, owner_quote, route, amount).invoke_signed(signers)
    })?;
    events::swept(route.address(), amount);
    Ok(())
}
