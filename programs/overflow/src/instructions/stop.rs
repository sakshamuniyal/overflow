//! `stop`: owner-only exit. Pulls a live deposit back out if the current raise
//! is still open, then returns every unspent quote token to the owner.
//!
//! Accounts: owner (signer), owner_quote (writable; the owner's quote token
//! account), then the eleven `roll` accounts.

use pinocchio::{error::ProgramError, AccountView, ProgramResult};

use crate::{
    checks::{self, AccountList},
    error::{require, CheckError, OverflowError},
    instructions::{roll::Refund, sweep::sweep_vault},
    presale::{self, PresaleView},
    state::{LegStatus, RouteSeeds},
    unix_now,
};

pub fn process(accounts: &[AccountView]) -> ProgramResult {
    let mut list = AccountList::new(accounts);
    let owner = list.next()?;
    checks::signer(owner)?;
    let owner_quote = list.next()?;
    let owner_quote_account = checks::token_account(owner_quote)?;
    let mut refund = Refund::load(&mut list)?;

    let [r0, r1, r2, r3, r4, r5, r6, r7, r8, r9, r10] = refund.named();
    checks::no_duplicates(
        &[(owner, false), (owner_quote, true), r0, r1, r2, r3, r4, r5, r6, r7, r8, r9, r10],
        &[],
    )?;
    refund.state.check_address(refund.route.address())?;
    refund.check()?;

    checks::writable(owner_quote)?;
    require(&owner_quote_account.owner == owner.address(), CheckError::ConstraintTokenOwner)?;
    require(owner_quote_account.mint == refund.state.quote_mint, CheckError::ConstraintTokenMint)?;
    require(&refund.state.owner == owner.address(), CheckError::ConstraintRaw)?;

    // Handler.
    require(!refund.state.stopped, OverflowError::RouteStopped)?;

    let index = refund.state.current;
    let active = index < refund.state.leg_count
        && refund.state.legs.get(index as usize).map(|leg| leg.status) == Some(LegStatus::Active);

    let mut vault_amount = refund.vault.amount;
    if active {
        let leg = refund.state.legs[index as usize];
        require(&leg.presale == refund.presale.address(), OverflowError::WrongPresale)?;
        let view = PresaleView::load(refund.presale)?;
        require(!view.has_ended(unix_now()?), OverflowError::RollFirst)?;

        presale::require_escrow_of(refund.escrow, &leg.presale, refund.route.address())?;
        let deposited = presale::escrow_deposit(refund.escrow, &leg.presale, refund.route.address())?;
        let before = refund.vault.amount;
        RouteSeeds::of(&refund.state).sign(|signers| refund.payout().withdraw(deposited, signers))?;
        vault_amount = refund.vault_amount()?;
        let refunded = vault_amount.checked_sub(before).ok_or(ProgramError::ArithmeticOverflow)?;

        let entry = &mut refund.state.legs[index as usize];
        entry.refunded = refunded;
        entry.status = LegStatus::Withdrawn;
    }

    refund.state.stopped = true;
    sweep_vault(
        &refund.state,
        refund.route,
        refund.route_vault,
        vault_amount,
        owner_quote,
    )?;
    refund.state.store(refund.route)
}
