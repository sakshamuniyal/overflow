//! `skip_leg`: move past a raise that can no longer be entered. It ended
//! before the money arrived, or the balance is below its minimum. Anyone may
//! call this.
//!
//! Accounts: route (writable), route_vault, presale.

use pinocchio::{AccountView, ProgramResult};

use crate::{
    checks::{self, AccountList},
    error::{require, CheckError, OverflowError},
    events,
    presale::PresaleView,
    state::{LegStatus, Route},
    unix_now,
};

pub fn process(accounts: &[AccountView]) -> ProgramResult {
    let mut list = AccountList::new(accounts);
    let route = list.next()?;
    let mut state = Route::load(route)?;
    let route_vault = list.next()?;
    let vault = checks::token_account(route_vault)?;
    let presale = list.next()?;

    checks::no_duplicates(&[(route, true), (route_vault, false), (presale, false)], &[])?;
    state.check_address(route.address())?;

    checks::writable(route)?;
    require(&vault.owner == route.address(), CheckError::ConstraintTokenOwner)?;
    require(
        route_vault.address() == &checks::associated_token_address(route.address(), &state.quote_mint),
        CheckError::ConstraintAssociated,
    )?;
    require(vault.mint == state.quote_mint, CheckError::ConstraintTokenMint)?;

    // Handler.
    let leg = state.current_leg()?;
    require(leg.status == LegStatus::Pending, OverflowError::WrongLegStatus)?;
    require(&leg.presale == presale.address(), OverflowError::WrongPresale)?;

    let view = PresaleView::load(presale)?;
    let balance = vault.amount;
    require(
        view.has_ended(unix_now()?) || balance == 0 || balance < view.buyer_minimum,
        OverflowError::LegStillEnterable,
    )?;

    let index = state.current;
    state.legs[index as usize].status = LegStatus::Skipped;
    state.advance()?;
    events::leg_skipped(route.address(), index, &leg.presale);
    state.store(route)
}
