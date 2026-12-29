//! `enter_leg`: put the route's balance into its current raise. Anyone may
//! call this.
//!
//! Accounts: cranker (writable, signer; pays rent for the presale escrow),
//! route (writable), route_vault (writable), quote_mint, presale (writable),
//! presale_quote_vault (writable), escrow (writable), event_authority,
//! presale_program, token_program, system_program.

use pinocchio::{AccountView, ProgramResult};

use crate::{
    checks::{self, AccountList, SYSTEM_PROGRAM_ID, TOKEN_PROGRAM_ID},
    error::{require, CheckError, OverflowError},
    events,
    presale::{self, PresaleView, PRESALE_PROGRAM_ID},
    state::{LegStatus, Route, RouteSeeds},
    unix_now,
};

pub fn process(accounts: &[AccountView]) -> ProgramResult {
    let mut list = AccountList::new(accounts);
    let cranker = list.next()?;
    checks::signer(cranker)?;
    let route = list.next()?;
    let mut state = Route::load(route)?;
    let route_vault = list.next()?;
    let vault = checks::token_account(route_vault)?;
    let quote_mint = list.next()?;
    checks::mint(quote_mint)?;
    let presale = list.next()?;
    let presale_quote_vault = list.next()?;
    let escrow = list.next()?;
    let event_authority = list.next()?;
    let presale_program = list.next()?;
    let token_program = list.next()?;
    checks::program(token_program, &TOKEN_PROGRAM_ID)?;
    let system_program = list.next()?;
    checks::program(system_program, &SYSTEM_PROGRAM_ID)?;

    checks::no_duplicates(
        &[
            (cranker, true),
            (route, true),
            (route_vault, true),
            (quote_mint, false),
            (presale, true),
            (presale_quote_vault, true),
            (escrow, true),
            (event_authority, false),
            (presale_program, false),
            (token_program, false),
            (system_program, false),
        ],
        &[],
    )?;
    state.check_address(route.address())?;

    checks::writable(cranker)?;
    checks::writable(route)?;
    require(&state.quote_mint == quote_mint.address(), CheckError::ConstraintHasOne)?;
    require(&vault.owner == route.address(), CheckError::ConstraintTokenOwner)?;
    require(
        route_vault.address()
            == &checks::associated_token_address(route.address(), quote_mint.address()),
        CheckError::ConstraintAssociated,
    )?;
    checks::writable(route_vault)?;
    checks::writable(presale)?;
    checks::writable(presale_quote_vault)?;
    checks::writable(escrow)?;
    checks::address(presale_program, &PRESALE_PROGRAM_ID)?;
    require(vault.mint == state.quote_mint, CheckError::ConstraintTokenMint)?;

    // Handler.
    let leg = state.current_leg()?;
    require(leg.status == LegStatus::Pending, OverflowError::WrongLegStatus)?;
    require(&leg.presale == presale.address(), OverflowError::WrongPresale)?;
    // New in this version: the Anchor version took any escrow here.
    presale::require_escrow_of(escrow, &leg.presale, route.address())?;

    let view = PresaleView::load(presale)?;
    view.assert_supported(&state.quote_mint)?;
    require(view.is_ongoing(unix_now()?), OverflowError::PresaleNotOpen)?;

    let before = vault.amount;
    let amount = before.min(view.buyer_maximum);
    require(amount > 0 && amount >= view.buyer_minimum, OverflowError::OutsideBuyerLimits)?;

    // Escrow creation is permissionless and lets anyone name the owner, so a
    // stranger could create ours first. Reuse it instead of failing.
    if escrow.is_data_empty() {
        presale::create_escrow(
            presale_program,
            presale,
            escrow,
            route,
            cranker,
            system_program,
            event_authority,
        )?;
    }

    RouteSeeds::of(&state).sign(|signers| {
        presale::deposit(
            presale_program,
            presale,
            presale_quote_vault,
            quote_mint,
            escrow,
            route_vault,
            route,
            token_program,
            event_authority,
            amount,
            signers,
        )
    })?;

    let after = checks::unpack_token_account(route_vault)?.amount;
    let deposited = before.checked_sub(after).ok_or(pinocchio::error::ProgramError::ArithmeticOverflow)?;

    let index = state.current;
    let entry = &mut state.legs[index as usize];
    entry.deposited = deposited;
    entry.status = LegStatus::Active;

    events::leg_entered(route.address(), index, &leg.presale, deposited);
    state.store(route)
}
