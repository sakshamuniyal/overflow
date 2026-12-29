//! Overflow: ranked-choice routing for oversubscribed raises.
//!
//! A backer deposits once and ranks up to three Meteora pro rata presales.
//! When a raise closes oversubscribed (or fails), anyone can call `roll` to
//! collect the refund and `enter_leg` to put it into the next raise. No admin
//! key exists, and money can only reach the ranked raises or the owner.

use anchor_lang::prelude::*;
use anchor_spl::associated_token::{get_associated_token_address, AssociatedToken};
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

pub mod error;
pub mod presale;
pub mod state;

use error::OverflowError;
use presale::{Payout, PresaleView, MEMO_PROGRAM_ID, PRESALE_AUTHORITY, PRESALE_PROGRAM_ID};
use state::{Leg, LegStatus, Route, MAX_LEGS, ROUTE_SEED};

declare_id!("Hn7xaY2bKiMzbULEvqwcJLwaDwtH4JfQQfkMSkBsygiR");

fn unix_now() -> Result<u64> {
    Ok(Clock::get()?.unix_timestamp as u64)
}

#[program]
pub mod overflow {
    use super::*;

    /// Create a route and fund it. The ranked presales are passed as remaining
    /// accounts, best choice first.
    pub fn open_route<'info>(
        ctx: Context<'_, '_, 'info, 'info, OpenRoute<'info>>,
        route_id: u64,
        amount: u64,
    ) -> Result<()> {
        require!(amount > 0, OverflowError::ZeroAmount);
        let ranked = ctx.remaining_accounts;
        require!(
            !ranked.is_empty() && ranked.len() <= MAX_LEGS,
            OverflowError::BadLegCount
        );

        let quote_mint = ctx.accounts.quote_mint.key();
        let mut legs = [Leg::default(); MAX_LEGS];
        let mut previous_end = unix_now()?;
        for (i, account) in ranked.iter().enumerate() {
            let view = PresaleView::load(account)?;
            view.assert_supported(&quote_mint)?;
            // A refund only exists once a raise ends, so the next one must
            // still be open at that point. Strict ordering also rules out
            // listing the same raise twice.
            if i == 0 {
                require!(view.end_time > previous_end, OverflowError::PresaleEnded);
            } else {
                require!(view.end_time > previous_end, OverflowError::LegsNotStaggered);
            }
            previous_end = view.end_time;
            legs[i].presale = account.key();
        }

        let route = &mut ctx.accounts.route;
        route.owner = ctx.accounts.owner.key();
        route.quote_mint = quote_mint;
        route.id = route_id;
        route.bump = ctx.bumps.route;
        route.leg_count = ranked.len() as u8;
        route.current = 0;
        route.stopped = false;
        route.created_at = Clock::get()?.unix_timestamp;
        route.initial_deposit = amount;
        route.legs = legs;

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.owner_quote.to_account_info(),
                    to: ctx.accounts.route_vault.to_account_info(),
                    authority: ctx.accounts.owner.to_account_info(),
                },
            ),
            amount,
        )?;

        emit!(RouteOpened {
            route: ctx.accounts.route.key(),
            owner: ctx.accounts.owner.key(),
            amount,
            leg_count: ranked.len() as u8,
        });
        Ok(())
    }

    /// Put the route's balance into its current raise. Anyone may call this.
    pub fn enter_leg(ctx: Context<EnterLeg>) -> Result<()> {
        let leg = ctx.accounts.route.current_leg()?;
        require!(leg.status == LegStatus::Pending, OverflowError::WrongLegStatus);
        require_keys_eq!(leg.presale, ctx.accounts.presale.key(), OverflowError::WrongPresale);

        let view = PresaleView::load(&ctx.accounts.presale)?;
        view.assert_supported(&ctx.accounts.route.quote_mint)?;
        require!(view.is_ongoing(unix_now()?), OverflowError::PresaleNotOpen);

        let before = ctx.accounts.route_vault.amount;
        let amount = before.min(view.buyer_maximum);
        require!(
            amount > 0 && amount >= view.buyer_minimum,
            OverflowError::OutsideBuyerLimits
        );

        // Escrow creation is permissionless and lets anyone name the owner, so
        // a stranger could create ours first. Reuse it instead of failing.
        if ctx.accounts.escrow.data_is_empty() {
            presale::create_escrow(
                &ctx.accounts.presale_program,
                &ctx.accounts.presale,
                &ctx.accounts.escrow,
                &ctx.accounts.route.to_account_info(),
                &ctx.accounts.cranker,
                &ctx.accounts.system_program,
                &ctx.accounts.event_authority,
            )?;
        }

        let route = &ctx.accounts.route;
        let id = route.id.to_le_bytes();
        let seeds: &[&[u8]] = &[ROUTE_SEED, route.owner.as_ref(), &id, &[route.bump]];
        presale::deposit(
            &ctx.accounts.presale_program,
            &ctx.accounts.presale,
            &ctx.accounts.presale_quote_vault,
            &ctx.accounts.quote_mint.to_account_info(),
            &ctx.accounts.escrow,
            &ctx.accounts.route_vault.to_account_info(),
            &ctx.accounts.route.to_account_info(),
            &ctx.accounts.token_program.to_account_info(),
            &ctx.accounts.event_authority,
            amount,
            &[seeds],
        )?;

        ctx.accounts.route_vault.reload()?;
        let deposited = before - ctx.accounts.route_vault.amount;

        let route = &mut ctx.accounts.route;
        let index = route.current as usize;
        route.legs[index].deposited = deposited;
        route.legs[index].status = LegStatus::Active;

        emit!(LegEntered {
            route: route.key(),
            leg: index as u8,
            presale: leg.presale,
            deposited,
        });
        Ok(())
    }

    /// Close out the current raise and collect its refund. Anyone may call
    /// this. Pair it with `enter_leg` in one transaction for an instant roll.
    pub fn roll(ctx: Context<Refund>) -> Result<()> {
        let leg = ctx.accounts.route.current_leg()?;
        require!(leg.status == LegStatus::Active, OverflowError::WrongLegStatus);
        require_keys_eq!(leg.presale, ctx.accounts.presale.key(), OverflowError::WrongPresale);

        let view = PresaleView::load(&ctx.accounts.presale)?;
        require!(view.has_ended(unix_now()?), OverflowError::PresaleStillOpen);

        let before = ctx.accounts.route_vault.amount;
        // With no overflow there is nothing to collect, and Meteora's program
        // rejects the call, so skip it.
        if view.failed() || view.oversubscribed() {
            let route = &ctx.accounts.route;
            let id = route.id.to_le_bytes();
            let seeds: &[&[u8]] = &[ROUTE_SEED, route.owner.as_ref(), &id, &[route.bump]];
            ctx.accounts.payout().withdraw_remaining(&[seeds])?;
            ctx.accounts.route_vault.reload()?;
        }
        let refunded = ctx.accounts.route_vault.amount - before;

        let route = &mut ctx.accounts.route;
        let index = route.current as usize;
        route.legs[index].refunded = refunded;
        route.legs[index].status = if view.failed() {
            LegStatus::Failed
        } else {
            LegStatus::Settled
        };
        route.current += 1;

        emit!(LegRolled {
            route: route.key(),
            leg: index as u8,
            presale: leg.presale,
            refunded,
            failed: view.failed(),
        });
        Ok(())
    }

    /// Move past a raise that can no longer be entered: it ended before the
    /// money arrived, or the balance is below its minimum. Anyone may call.
    pub fn skip_leg(ctx: Context<SkipLeg>) -> Result<()> {
        let leg = ctx.accounts.route.current_leg()?;
        require!(leg.status == LegStatus::Pending, OverflowError::WrongLegStatus);
        require_keys_eq!(leg.presale, ctx.accounts.presale.key(), OverflowError::WrongPresale);

        let view = PresaleView::load(&ctx.accounts.presale)?;
        let balance = ctx.accounts.route_vault.amount;
        require!(
            view.has_ended(unix_now()?) || balance == 0 || balance < view.buyer_minimum,
            OverflowError::LegStillEnterable
        );

        let route = &mut ctx.accounts.route;
        let index = route.current as usize;
        route.legs[index].status = LegStatus::Skipped;
        route.current += 1;
        emit!(LegSkipped { route: route.key(), leg: index as u8, presale: leg.presale });
        Ok(())
    }

    /// Send the bought tokens straight to the owner. Anyone may call this.
    pub fn claim(ctx: Context<Claim>, leg: u8) -> Result<()> {
        let route = &ctx.accounts.route;
        require!(leg < route.leg_count, OverflowError::WrongLegStatus);
        let entry = route.legs[leg as usize];
        require!(entry.status == LegStatus::Settled, OverflowError::WrongLegStatus);
        require_keys_eq!(entry.presale, ctx.accounts.presale.key(), OverflowError::WrongPresale);
        presale::escrow_deposit(&ctx.accounts.escrow, &entry.presale, &route.key())?;

        let id = route.id.to_le_bytes();
        let seeds: &[&[u8]] = &[ROUTE_SEED, route.owner.as_ref(), &id, &[route.bump]];
        Payout {
            program: ctx.accounts.presale_program.clone(),
            presale: ctx.accounts.presale.clone(),
            vault: ctx.accounts.presale_base_vault.clone(),
            mint: ctx.accounts.base_mint.to_account_info(),
            presale_authority: ctx.accounts.presale_authority.clone(),
            escrow: ctx.accounts.escrow.clone(),
            destination: ctx.accounts.owner_base.to_account_info(),
            owner: ctx.accounts.route.to_account_info(),
            token_program: ctx.accounts.token_program.to_account_info(),
            memo_program: ctx.accounts.memo_program.clone(),
            event_authority: ctx.accounts.event_authority.clone(),
        }
        .claim(&[seeds])
    }

    /// Owner-only exit. Pulls a live deposit back out if the current raise is
    /// still open, then returns every unspent quote token to the owner.
    pub fn stop(ctx: Context<Stop>) -> Result<()> {
        require!(!ctx.accounts.refund.route.stopped, OverflowError::RouteStopped);

        let route = &ctx.accounts.refund.route;
        let index = route.current as usize;
        let active = route.current < route.leg_count
            && route.legs[index].status == LegStatus::Active;

        if active {
            let leg = route.legs[index];
            require_keys_eq!(
                leg.presale,
                ctx.accounts.refund.presale.key(),
                OverflowError::WrongPresale
            );
            let view = PresaleView::load(&ctx.accounts.refund.presale)?;
            require!(!view.has_ended(unix_now()?), OverflowError::RollFirst);

            let deposited = presale::escrow_deposit(
                &ctx.accounts.refund.escrow,
                &leg.presale,
                &route.key(),
            )?;
            let id = route.id.to_le_bytes();
            let seeds: &[&[u8]] = &[ROUTE_SEED, route.owner.as_ref(), &id, &[route.bump]];
            let before = ctx.accounts.refund.route_vault.amount;
            ctx.accounts.refund.payout().withdraw(deposited, &[seeds])?;
            ctx.accounts.refund.route_vault.reload()?;
            let refunded = ctx.accounts.refund.route_vault.amount - before;

            let route = &mut ctx.accounts.refund.route;
            route.legs[index].refunded = refunded;
            route.legs[index].status = LegStatus::Withdrawn;
        }

        ctx.accounts.refund.route.stopped = true;
        sweep_vault(
            &ctx.accounts.refund.route,
            &ctx.accounts.refund.route_vault,
            &ctx.accounts.owner_quote,
            &ctx.accounts.refund.token_program,
        )
    }

    /// Once every raise is done, return leftovers to the owner. Anyone may call.
    pub fn sweep(ctx: Context<Sweep>) -> Result<()> {
        require!(ctx.accounts.route.is_finished(), OverflowError::RouteNotFinished);
        sweep_vault(
            &ctx.accounts.route,
            &ctx.accounts.route_vault,
            &ctx.accounts.owner_quote,
            &ctx.accounts.token_program,
        )
    }
}

fn sweep_vault<'info>(
    route: &Account<'info, Route>,
    vault: &Account<'info, TokenAccount>,
    owner_quote: &Account<'info, TokenAccount>,
    token_program: &Program<'info, Token>,
) -> Result<()> {
    if vault.amount == 0 {
        return Ok(());
    }
    let id = route.id.to_le_bytes();
    let seeds: &[&[u8]] = &[ROUTE_SEED, route.owner.as_ref(), &id, &[route.bump]];
    token::transfer(
        CpiContext::new_with_signer(
            token_program.to_account_info(),
            Transfer {
                from: vault.to_account_info(),
                to: owner_quote.to_account_info(),
                authority: route.to_account_info(),
            },
            &[seeds],
        ),
        vault.amount,
    )?;
    emit!(Swept { route: route.key(), amount: vault.amount });
    Ok(())
}

#[derive(Accounts)]
#[instruction(route_id: u64)]
pub struct OpenRoute<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        init,
        payer = owner,
        space = 8 + Route::INIT_SPACE,
        seeds = [ROUTE_SEED, owner.key().as_ref(), &route_id.to_le_bytes()],
        bump
    )]
    pub route: Box<Account<'info, Route>>,
    pub quote_mint: Box<Account<'info, Mint>>,
    #[account(
        init_if_needed,
        payer = owner,
        associated_token::mint = quote_mint,
        associated_token::authority = route
    )]
    pub route_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = quote_mint, token::authority = owner)]
    pub owner_quote: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct EnterLeg<'info> {
    /// Pays rent for the presale escrow. Can be anyone.
    #[account(mut)]
    pub cranker: Signer<'info>,
    #[account(mut, has_one = quote_mint)]
    pub route: Box<Account<'info, Route>>,
    #[account(
        mut,
        associated_token::mint = quote_mint,
        associated_token::authority = route
    )]
    pub route_vault: Box<Account<'info, TokenAccount>>,
    pub quote_mint: Box<Account<'info, Mint>>,
    /// CHECK: parsed by PresaleView and matched to the current leg.
    #[account(mut)]
    pub presale: AccountInfo<'info>,
    /// CHECK: validated by the presale program (has_one on Presale).
    #[account(mut)]
    pub presale_quote_vault: AccountInfo<'info>,
    /// CHECK: PDA validated by the presale program.
    #[account(mut)]
    pub escrow: AccountInfo<'info>,
    /// CHECK: PDA validated by the presale program.
    pub event_authority: AccountInfo<'info>,
    /// CHECK: address constraint.
    #[account(address = PRESALE_PROGRAM_ID)]
    pub presale_program: AccountInfo<'info>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

/// Accounts needed to pull quote tokens out of the current raise.
#[derive(Accounts)]
pub struct Refund<'info> {
    #[account(mut, has_one = quote_mint)]
    pub route: Box<Account<'info, Route>>,
    #[account(
        mut,
        associated_token::mint = quote_mint,
        associated_token::authority = route
    )]
    pub route_vault: Box<Account<'info, TokenAccount>>,
    pub quote_mint: Box<Account<'info, Mint>>,
    /// CHECK: parsed by PresaleView and matched to the current leg.
    #[account(mut)]
    pub presale: AccountInfo<'info>,
    /// CHECK: validated by the presale program (has_one on Presale).
    #[account(mut)]
    pub presale_quote_vault: AccountInfo<'info>,
    /// CHECK: address constraint.
    #[account(address = PRESALE_AUTHORITY)]
    pub presale_authority: AccountInfo<'info>,
    /// CHECK: validated by the presale program (has_one owner and presale).
    #[account(mut)]
    pub escrow: AccountInfo<'info>,
    /// CHECK: PDA validated by the presale program.
    pub event_authority: AccountInfo<'info>,
    /// CHECK: address constraint.
    #[account(address = PRESALE_PROGRAM_ID)]
    pub presale_program: AccountInfo<'info>,
    /// CHECK: address constraint.
    #[account(address = MEMO_PROGRAM_ID)]
    pub memo_program: AccountInfo<'info>,
    pub token_program: Program<'info, Token>,
}

impl<'info> Refund<'info> {
    fn payout(&self) -> Payout<'info> {
        Payout {
            program: self.presale_program.clone(),
            presale: self.presale.clone(),
            vault: self.presale_quote_vault.clone(),
            mint: self.quote_mint.to_account_info(),
            presale_authority: self.presale_authority.clone(),
            escrow: self.escrow.clone(),
            destination: self.route_vault.to_account_info(),
            owner: self.route.to_account_info(),
            token_program: self.token_program.to_account_info(),
            memo_program: self.memo_program.clone(),
            event_authority: self.event_authority.clone(),
        }
    }
}

#[derive(Accounts)]
pub struct SkipLeg<'info> {
    #[account(mut)]
    pub route: Box<Account<'info, Route>>,
    #[account(
        associated_token::mint = route.quote_mint,
        associated_token::authority = route
    )]
    pub route_vault: Box<Account<'info, TokenAccount>>,
    /// CHECK: parsed by PresaleView and matched to the current leg.
    pub presale: AccountInfo<'info>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    pub route: Box<Account<'info, Route>>,
    pub base_mint: Box<Account<'info, Mint>>,
    /// The bought tokens can only go to the route owner's own token account.
    #[account(
        mut,
        address = get_associated_token_address(&route.owner, &base_mint.key()),
        token::authority = route.owner
    )]
    pub owner_base: Box<Account<'info, TokenAccount>>,
    /// CHECK: matched to the requested leg.
    #[account(mut)]
    pub presale: AccountInfo<'info>,
    /// CHECK: validated by the presale program (has_one on Presale).
    #[account(mut)]
    pub presale_base_vault: AccountInfo<'info>,
    /// CHECK: address constraint.
    #[account(address = PRESALE_AUTHORITY)]
    pub presale_authority: AccountInfo<'info>,
    /// CHECK: owner and presale are checked in `escrow_deposit`.
    #[account(mut)]
    pub escrow: AccountInfo<'info>,
    /// CHECK: PDA validated by the presale program.
    pub event_authority: AccountInfo<'info>,
    /// CHECK: address constraint.
    #[account(address = PRESALE_PROGRAM_ID)]
    pub presale_program: AccountInfo<'info>,
    /// CHECK: address constraint.
    #[account(address = MEMO_PROGRAM_ID)]
    pub memo_program: AccountInfo<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Stop<'info> {
    pub owner: Signer<'info>,
    #[account(
        mut,
        token::mint = refund.route.quote_mint,
        token::authority = owner
    )]
    pub owner_quote: Box<Account<'info, TokenAccount>>,
    #[account(constraint = refund.route.owner == owner.key())]
    pub refund: Refund<'info>,
}

#[derive(Accounts)]
pub struct Sweep<'info> {
    pub route: Box<Account<'info, Route>>,
    #[account(
        mut,
        associated_token::mint = route.quote_mint,
        associated_token::authority = route
    )]
    pub route_vault: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        address = get_associated_token_address(&route.owner, &route.quote_mint),
        token::authority = route.owner
    )]
    pub owner_quote: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[event]
pub struct RouteOpened {
    pub route: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
    pub leg_count: u8,
}

#[event]
pub struct LegEntered {
    pub route: Pubkey,
    pub leg: u8,
    pub presale: Pubkey,
    pub deposited: u64,
}

#[event]
pub struct LegRolled {
    pub route: Pubkey,
    pub leg: u8,
    pub presale: Pubkey,
    pub refunded: u64,
    pub failed: bool,
}

#[event]
pub struct LegSkipped {
    pub route: Pubkey,
    pub leg: u8,
    pub presale: Pubkey,
}

#[event]
pub struct Swept {
    pub route: Pubkey,
    pub amount: u64,
}
