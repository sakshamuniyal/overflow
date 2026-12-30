//! `roll`: close out the current raise and collect its refund. Anyone may call
//! this. Pair it with `enter_leg` in one transaction for an instant roll.
//!
//! Accounts (the "refund" list, shared with `stop`): route (writable),
//! route_vault (writable), quote_mint, presale (writable), presale_quote_vault
//! (writable), presale_authority, escrow (writable), event_authority,
//! presale_program, memo_program, token_program.

use pinocchio::{error::ProgramError, AccountView, ProgramResult};

use crate::{
    checks::{self, AccountList, TokenAccount, TOKEN_PROGRAM_ID},
    error::{require, CheckError, OverflowError},
    events,
    presale::{self, Payout, PresaleView, MEMO_PROGRAM_ID, PRESALE_AUTHORITY, PRESALE_PROGRAM_ID},
    state::{LegStatus, Route, RouteSeeds},
    unix_now,
};

/// The accounts needed to pull quote tokens out of the current raise.
pub struct Refund<'a> {
    pub route: &'a AccountView,
    pub state: Route,
    pub route_vault: &'a AccountView,
    pub vault: TokenAccount,
    pub quote_mint: &'a AccountView,
    pub presale: &'a AccountView,
    pub presale_quote_vault: &'a AccountView,
    pub presale_authority: &'a AccountView,
    pub escrow: &'a AccountView,
    pub event_authority: &'a AccountView,
    pub presale_program: &'a AccountView,
    pub memo_program: &'a AccountView,
    pub token_program: &'a AccountView,
}

impl<'a> Refund<'a> {
    /// Takes the eleven accounts in order, with the typed checks.
    pub fn load(list: &mut AccountList<'a>) -> Result<Self, ProgramError> {
        let route = list.next()?;
        let state = Route::load(route)?;
        let route_vault = list.next()?;
        let vault = checks::token_account(route_vault)?;
        let quote_mint = list.next()?;
        checks::mint(quote_mint)?;
        let presale = list.next()?;
        let presale_quote_vault = list.next()?;
        let presale_authority = list.next()?;
        let escrow = list.next()?;
        let event_authority = list.next()?;
        let presale_program = list.next()?;
        let memo_program = list.next()?;
        let token_program = list.next()?;
        checks::program(token_program, &TOKEN_PROGRAM_ID)?;
        Ok(Self {
            route,
            state,
            route_vault,
            vault,
            quote_mint,
            presale,
            presale_quote_vault,
            presale_authority,
            escrow,
            event_authority,
            presale_program,
            memo_program,
            token_program,
        })
    }

    /// The accounts paired with whether this list writes to them.
    pub fn named(&self) -> [(&'a AccountView, bool); 11] {
        [
            (self.route, true),
            (self.route_vault, true),
            (self.quote_mint, false),
            (self.presale, true),
            (self.presale_quote_vault, true),
            (self.presale_authority, false),
            (self.escrow, true),
            (self.event_authority, false),
            (self.presale_program, false),
            (self.memo_program, false),
            (self.token_program, false),
        ]
    }

    /// The constraints, in Anchor's order.
    pub fn check(&self) -> ProgramResult {
        checks::writable(self.route)?;
        require(&self.state.quote_mint == self.quote_mint.address(), CheckError::ConstraintHasOne)?;
        require(&self.vault.owner == self.route.address(), CheckError::ConstraintTokenOwner)?;
        require(
            self.route_vault.address()
                == &checks::associated_token_address(self.route.address(), self.quote_mint.address()),
            CheckError::ConstraintAssociated,
        )?;
        checks::writable(self.route_vault)?;
        checks::writable(self.presale)?;
        checks::writable(self.presale_quote_vault)?;
        checks::address(self.presale_authority, &PRESALE_AUTHORITY)?;
        checks::writable(self.escrow)?;
        checks::address(self.presale_program, &PRESALE_PROGRAM_ID)?;
        checks::address(self.memo_program, &MEMO_PROGRAM_ID)?;
        require(self.vault.mint == self.state.quote_mint, CheckError::ConstraintTokenMint)
    }

    /// Payouts from the presale's quote vault back into the route vault.
    pub fn payout(&self) -> Payout<'a> {
        Payout {
            program: self.presale_program,
            presale: self.presale,
            vault: self.presale_quote_vault,
            mint: self.quote_mint,
            presale_authority: self.presale_authority,
            escrow: self.escrow,
            destination: self.route_vault,
            owner: self.route,
            token_program: self.token_program,
            memo_program: self.memo_program,
            event_authority: self.event_authority,
        }
    }

    /// The vault balance now, read again after a CPI.
    pub fn vault_amount(&self) -> Result<u64, ProgramError> {
        Ok(checks::unpack_token_account(self.route_vault)?.amount)
    }
}

pub fn process(accounts: &[AccountView]) -> ProgramResult {
    let mut list = AccountList::new(accounts);
    let mut refund = Refund::load(&mut list)?;
    checks::no_duplicates(&refund.named(), &[])?;
    refund.state.check_address(refund.route.address())?;
    refund.check()?;

    // Handler.
    let leg = refund.state.current_leg()?;
    require(leg.status == LegStatus::Active, OverflowError::WrongLegStatus)?;
    require(&leg.presale == refund.presale.address(), OverflowError::WrongPresale)?;
    presale::require_escrow_of(refund.escrow, &leg.presale, refund.route.address())?;

    let view = PresaleView::load(refund.presale)?;
    require(view.has_ended(unix_now()?), OverflowError::PresaleStillOpen)?;

    let before = refund.vault.amount;
    let mut after = before;
    // With no overflow there is nothing to collect, and Meteora's program
    // rejects the call, so skip it.
    if view.failed() || view.oversubscribed() {
        RouteSeeds::of(&refund.state).sign(|signers| refund.payout().withdraw_remaining(signers))?;
        after = refund.vault_amount()?;
    }
    let refunded = after.checked_sub(before).ok_or(ProgramError::ArithmeticOverflow)?;

    let failed = view.failed();
    let index = refund.state.current;
    let entry = &mut refund.state.legs[index as usize];
    entry.refunded = refunded;
    entry.status = if failed { LegStatus::Failed } else { LegStatus::Settled };
    refund.state.advance()?;

    events::leg_rolled(refund.route.address(), index, &leg.presale, refunded, failed);
    refund.state.store(refund.route)
}
