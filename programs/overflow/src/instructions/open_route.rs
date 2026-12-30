//! `open_route(route_id: u64, amount: u64)`: create a route and fund it. The
//! ranked presales follow the named accounts, best choice first.
//!
//! Accounts: owner (writable, signer), route (writable), quote_mint,
//! route_vault (writable), owner_quote (writable), token_program,
//! associated_token_program, system_program, then 1 to 3 presales.

use pinocchio::{error::ProgramError, AccountView, ProgramResult};
use pinocchio_associated_token_account::instructions::CreateIdempotent;
use pinocchio_system::instructions::{Allocate, Assign, CreateAccount, Transfer as SystemTransfer};
use pinocchio_token::instructions::Transfer;

use crate::{
    checks::{self, AccountList, Rent, ASSOCIATED_TOKEN_PROGRAM_ID, SYSTEM_PROGRAM_ID, TOKEN_PROGRAM_ID},
    error::{require, CheckError, OverflowError},
    events,
    presale::PresaleView,
    state::{Leg, Route, RouteSeeds, MAX_LEGS, ROUTE_LEN, ROUTE_SEED},
    unix_now, ID,
};

pub fn process(accounts: &[AccountView], args: &[u8]) -> ProgramResult {
    let Some((route_id, rest)) = args.split_first_chunk::<8>() else {
        return Err(CheckError::InstructionDidNotDeserialize.into());
    };
    let Some(amount) = rest.first_chunk::<8>() else {
        return Err(CheckError::InstructionDidNotDeserialize.into());
    };
    let route_id = u64::from_le_bytes(*route_id);
    let amount = u64::from_le_bytes(*amount);

    // Load each account in order.
    let mut list = AccountList::new(accounts);
    let owner = list.next()?;
    checks::signer(owner)?;
    let route = list.next()?;
    let quote_mint = list.next()?;
    checks::mint(quote_mint)?;
    let route_vault = list.next()?;
    let owner_quote = list.next()?;
    let owner_quote_account = checks::token_account(owner_quote)?;
    let token_program = list.next()?;
    checks::program(token_program, &TOKEN_PROGRAM_ID)?;
    let associated_token_program = list.next()?;
    checks::program(associated_token_program, &ASSOCIATED_TOKEN_PROGRAM_ID)?;
    let system_program = list.next()?;
    checks::program(system_program, &SYSTEM_PROGRAM_ID)?;
    let ranked = list.rest();

    checks::no_duplicates(
        &[
            (owner, true),
            (route, true),
            (quote_mint, false),
            (route_vault, true),
            (owner_quote, true),
            (token_program, false),
            (associated_token_program, false),
            (system_program, false),
        ],
        ranked,
    )?;

    let rent = Rent::get()?;
    let id = route_id.to_le_bytes();
    let (expected, bump) = pinocchio::Address::find_program_address(
        &[ROUTE_SEED, owner.address().as_ref(), &id],
        &ID,
    );
    require(route.address() == &expected, CheckError::ConstraintSeeds)?;
    create_route(owner, route, &rent, RouteSeeds::new(owner.address(), route_id, bump))?;
    require(
        !(route.owned_by(&SYSTEM_PROGRAM_ID) && route.lamports() == 0),
        CheckError::AccountNotInitialized,
    )?;
    require(route.owned_by(&ID), CheckError::AccountOwnedByWrongProgram)?;
    checks::writable(route)?;
    require(rent.is_exempt(route.lamports(), route.data_len()), CheckError::ConstraintRentExempt)?;

    // The vault: the route's associated token account for the quote mint.
    let vault_address = checks::associated_token_address(route.address(), quote_mint.address());
    if route_vault.owned_by(&SYSTEM_PROGRAM_ID) {
        // Anchor built this call from the derived address, so a wrong vault
        // failed inside the runtime (MissingAccount). Refuse it here instead,
        // with the error a wrong vault gets below.
        require(route_vault.address() == &vault_address, CheckError::AccountNotAssociatedTokenAccount)?;
        CreateIdempotent {
            funding_account: owner,
            account: route_vault,
            wallet: route,
            mint: quote_mint,
            system_program,
            token_program,
        }
        .invoke()?;
    }
    let vault = checks::token_account(route_vault)?;
    require(&vault.mint == quote_mint.address(), CheckError::ConstraintTokenMint)?;
    require(&vault.owner == route.address(), CheckError::ConstraintTokenOwner)?;
    require(
        route_vault.owned_by(token_program.address()),
        CheckError::ConstraintAssociatedTokenTokenProgram,
    )?;
    require(route_vault.address() == &vault_address, CheckError::AccountNotAssociatedTokenAccount)?;
    checks::writable(route_vault)?;
    require(
        rent.is_exempt(route_vault.lamports(), route_vault.data_len()),
        CheckError::ConstraintRentExempt,
    )?;

    checks::writable(owner)?;
    checks::writable(owner_quote)?;
    require(&owner_quote_account.owner == owner.address(), CheckError::ConstraintTokenOwner)?;
    require(&owner_quote_account.mint == quote_mint.address(), CheckError::ConstraintTokenMint)?;

    // Handler.
    require(amount > 0, OverflowError::ZeroAmount)?;
    require(!ranked.is_empty() && ranked.len() <= MAX_LEGS, OverflowError::BadLegCount)?;

    let mut legs = [Leg::default(); MAX_LEGS];
    let mut previous_end = unix_now()?;
    for (i, account) in ranked.iter().enumerate() {
        let view = PresaleView::load(account)?;
        view.assert_supported(quote_mint.address())?;
        // A refund only exists once a raise ends, so the next one must still
        // be open at that point. Strict ordering also rules out listing the
        // same raise twice.
        let error = if i == 0 { OverflowError::PresaleEnded } else { OverflowError::LegsNotStaggered };
        require(view.end_time > previous_end, error)?;
        previous_end = view.end_time;
        legs[i].presale = *account.address();
    }

    let state = Route {
        owner: *owner.address(),
        quote_mint: *quote_mint.address(),
        id: route_id,
        bump,
        leg_count: ranked.len() as u8,
        current: 0,
        stopped: false,
        created_at: checks::unix_timestamp()?,
        initial_deposit: amount,
        legs,
    };

    Transfer::new(owner_quote, route_vault, owner, amount).invoke()?;
    events::route_opened(route.address(), owner.address(), amount, state.leg_count);
    state.store(route)
}

/// Creates the route account as Anchor's `init` did, including when someone
/// has already sent SOL to its address: top it up to rent-exempt, then
/// allocate and assign it.
fn create_route(
    owner: &AccountView,
    route: &AccountView,
    rent: &Rent,
    seeds: RouteSeeds,
) -> Result<(), ProgramError> {
    let lamports = rent.minimum_balance(ROUTE_LEN);
    let current = route.lamports();
    if current == 0 {
        return seeds.sign(|signers| {
            CreateAccount { from: owner, to: route, lamports, space: ROUTE_LEN as u64, owner: &ID }
                .invoke_signed(signers)
        });
    }
    require(owner.address() != route.address(), CheckError::TryingToInitPayerAsProgramAccount)?;
    let top_up = lamports.max(1).saturating_sub(current);
    if top_up > 0 {
        SystemTransfer { from: owner, to: route, lamports: top_up }.invoke()?;
    }
    seeds.sign(|signers| {
        Allocate { account: route, space: ROUTE_LEN as u64 }.invoke_signed(signers)?;
        Assign { account: route, owner: &ID }.invoke_signed(signers)
    })
}
