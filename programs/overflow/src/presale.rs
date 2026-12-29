//! Thin, dependency-free bridge to Meteora's Presale Vault program.
//!
//! We read only the fields we need at fixed byte offsets and build the five
//! instructions we call by hand. Offsets and discriminators come from
//! `presale-sdk/src/idl/presale.json` (program v0.1.1) and are checked against
//! the SDK decoder in `tests/overflow.test.ts`.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::{
    instruction::{AccountMeta, Instruction},
    program::invoke_signed,
    pubkey,
};

use crate::error::OverflowError;

pub const PRESALE_PROGRAM_ID: Pubkey = pubkey!("presSVxnf9UU8jMxhgSMqaRwNiT36qeBdNeTRKjTdbj");
pub const PRESALE_AUTHORITY: Pubkey = pubkey!("4Xgt6XKZiowAGNdPWngVAwpYbSwAmbBnRBPtCFXhrypc");
pub const MEMO_PROGRAM_ID: Pubkey = pubkey!("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

const PRESALE_DISCRIMINATOR: [u8; 8] = [38, 215, 222, 14, 115, 220, 52, 168];
const ESCROW_DISCRIMINATOR: [u8; 8] = [31, 213, 123, 187, 186, 22, 218, 155];
const PRESALE_LEN: usize = 1272;

const IX_CREATE_ESCROW: [u8; 8] = [241, 26, 9, 26, 248, 201, 151, 0];
const IX_DEPOSIT: [u8; 8] = [242, 35, 198, 137, 82, 225, 242, 182];
const IX_WITHDRAW: [u8; 8] = [183, 18, 70, 156, 148, 109, 161, 34];
const IX_WITHDRAW_REMAINING: [u8; 8] = [54, 253, 188, 34, 100, 145, 59, 127];
const IX_CLAIM: [u8; 8] = [62, 198, 214, 193, 213, 159, 108, 210];

/// `RemainingAccountsInfo { slices: vec![] }`: no transfer-hook accounts.
const NO_REMAINING_ACCOUNTS: [u8; 4] = [0, 0, 0, 0];

const MODE_PRORATA: u8 = 1;
const WHITELIST_PERMISSIONLESS: u8 = 0;
const SPL_TOKEN_FLAG: u8 = 0;

/// The slice of a Presale account that Overflow cares about.
pub struct PresaleView {
    pub quote_mint: Pubkey,
    pub base_mint: Pubkey,
    pub mode: u8,
    pub whitelist_mode: u8,
    pub maximum_cap: u64,
    pub minimum_cap: u64,
    pub start_time: u64,
    pub end_time: u64,
    pub total_deposit: u64,
    pub base_token_program_flag: u8,
    pub quote_token_program_flag: u8,
    pub buyer_minimum: u64,
    pub buyer_maximum: u64,
    pub deposit_fee_bps: u16,
}

fn read_u64(data: &[u8], offset: usize) -> u64 {
    u64::from_le_bytes(data[offset..offset + 8].try_into().unwrap())
}

fn read_pubkey(data: &[u8], offset: usize) -> Pubkey {
    Pubkey::new_from_array(data[offset..offset + 32].try_into().unwrap())
}

impl PresaleView {
    pub fn load(account: &AccountInfo) -> Result<Self> {
        require_keys_eq!(*account.owner, PRESALE_PROGRAM_ID, OverflowError::NotAPresale);
        let d = account.try_borrow_data()?;
        require!(
            d.len() >= PRESALE_LEN && d[..8] == PRESALE_DISCRIMINATOR,
            OverflowError::NotAPresale
        );
        Ok(Self {
            quote_mint: read_pubkey(&d, 40),
            base_mint: read_pubkey(&d, 72),
            mode: d[201],
            whitelist_mode: d[202],
            maximum_cap: read_u64(&d, 208),
            minimum_cap: read_u64(&d, 216),
            start_time: read_u64(&d, 224),
            end_time: read_u64(&d, 232),
            total_deposit: read_u64(&d, 248),
            base_token_program_flag: d[353],
            quote_token_program_flag: d[354],
            // Registry 0 starts at 472. Permissionless presales use registry 0.
            buyer_minimum: read_u64(&d, 512),
            buyer_maximum: read_u64(&d, 520),
            deposit_fee_bps: u16::from_le_bytes(d[536..538].try_into().unwrap()),
        })
    }

    /// Only presales whose refund behaviour we understand may enter a route.
    pub fn assert_supported(&self, quote_mint: &Pubkey) -> Result<()> {
        require_keys_eq!(self.quote_mint, *quote_mint, OverflowError::QuoteMintMismatch);
        require!(self.mode == MODE_PRORATA, OverflowError::NotProRata);
        require!(
            self.whitelist_mode == WHITELIST_PERMISSIONLESS,
            OverflowError::NotPermissionless
        );
        require!(
            self.quote_token_program_flag == SPL_TOKEN_FLAG
                && self.base_token_program_flag == SPL_TOKEN_FLAG,
            OverflowError::UnsupportedTokenProgram
        );
        require!(self.deposit_fee_bps == 0, OverflowError::DepositFeeUnsupported);
        Ok(())
    }

    pub fn is_ongoing(&self, now: u64) -> bool {
        now >= self.start_time && now < self.end_time
    }

    pub fn has_ended(&self, now: u64) -> bool {
        now >= self.end_time
    }

    pub fn failed(&self) -> bool {
        self.total_deposit < self.minimum_cap
    }

    pub fn oversubscribed(&self) -> bool {
        self.total_deposit > self.maximum_cap
    }
}

/// `Escrow.total_deposit`, after checking the account really belongs to `owner`.
pub fn escrow_deposit(escrow: &AccountInfo, presale: &Pubkey, owner: &Pubkey) -> Result<u64> {
    require_keys_eq!(*escrow.owner, PRESALE_PROGRAM_ID, OverflowError::NotAnEscrow);
    let d = escrow.try_borrow_data()?;
    require!(
        d.len() >= 80 && d[..8] == ESCROW_DISCRIMINATOR,
        OverflowError::NotAnEscrow
    );
    require_keys_eq!(read_pubkey(&d, 8), *presale, OverflowError::NotAnEscrow);
    require_keys_eq!(read_pubkey(&d, 40), *owner, OverflowError::NotAnEscrow);
    Ok(read_u64(&d, 72))
}

pub fn create_escrow<'info>(
    program: &AccountInfo<'info>,
    presale: &AccountInfo<'info>,
    escrow: &AccountInfo<'info>,
    owner: &AccountInfo<'info>,
    payer: &AccountInfo<'info>,
    system_program: &AccountInfo<'info>,
    event_authority: &AccountInfo<'info>,
) -> Result<()> {
    let ix = Instruction {
        program_id: PRESALE_PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(presale.key(), false),
            AccountMeta::new(escrow.key(), false),
            AccountMeta::new_readonly(owner.key(), false),
            AccountMeta::new(payer.key(), true),
            AccountMeta::new_readonly(system_program.key(), false),
            AccountMeta::new_readonly(event_authority.key(), false),
            AccountMeta::new_readonly(program.key(), false),
        ],
        data: IX_CREATE_ESCROW.to_vec(),
    };
    invoke_signed(
        &ix,
        &[
            presale.clone(),
            escrow.clone(),
            owner.clone(),
            payer.clone(),
            system_program.clone(),
            event_authority.clone(),
            program.clone(),
        ],
        &[],
    )?;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn deposit<'info>(
    program: &AccountInfo<'info>,
    presale: &AccountInfo<'info>,
    quote_vault: &AccountInfo<'info>,
    quote_mint: &AccountInfo<'info>,
    escrow: &AccountInfo<'info>,
    payer_token: &AccountInfo<'info>,
    payer: &AccountInfo<'info>,
    token_program: &AccountInfo<'info>,
    event_authority: &AccountInfo<'info>,
    amount: u64,
    seeds: &[&[&[u8]]],
) -> Result<()> {
    let mut data = Vec::with_capacity(20);
    data.extend_from_slice(&IX_DEPOSIT);
    data.extend_from_slice(&amount.to_le_bytes());
    data.extend_from_slice(&NO_REMAINING_ACCOUNTS);
    let ix = Instruction {
        program_id: PRESALE_PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(presale.key(), false),
            AccountMeta::new(quote_vault.key(), false),
            AccountMeta::new_readonly(quote_mint.key(), false),
            AccountMeta::new(escrow.key(), false),
            AccountMeta::new(payer_token.key(), false),
            AccountMeta::new_readonly(payer.key(), true),
            AccountMeta::new_readonly(token_program.key(), false),
            AccountMeta::new_readonly(event_authority.key(), false),
            AccountMeta::new_readonly(program.key(), false),
        ],
        data,
    };
    invoke_signed(
        &ix,
        &[
            presale.clone(),
            quote_vault.clone(),
            quote_mint.clone(),
            escrow.clone(),
            payer_token.clone(),
            payer.clone(),
            token_program.clone(),
            event_authority.clone(),
            program.clone(),
        ],
        seeds,
    )?;
    Ok(())
}

/// Shared account list of `withdraw`, `withdraw_remaining_quote` and `claim`.
pub struct Payout<'info> {
    pub program: AccountInfo<'info>,
    pub presale: AccountInfo<'info>,
    pub vault: AccountInfo<'info>,
    pub mint: AccountInfo<'info>,
    pub presale_authority: AccountInfo<'info>,
    pub escrow: AccountInfo<'info>,
    pub destination: AccountInfo<'info>,
    pub owner: AccountInfo<'info>,
    pub token_program: AccountInfo<'info>,
    pub memo_program: AccountInfo<'info>,
    pub event_authority: AccountInfo<'info>,
}

impl Payout<'_> {
    fn invoke(&self, data: Vec<u8>, seeds: &[&[&[u8]]]) -> Result<()> {
        let ix = Instruction {
            program_id: PRESALE_PROGRAM_ID,
            accounts: vec![
                AccountMeta::new(self.presale.key(), false),
                AccountMeta::new(self.vault.key(), false),
                AccountMeta::new_readonly(self.mint.key(), false),
                AccountMeta::new_readonly(self.presale_authority.key(), false),
                AccountMeta::new(self.escrow.key(), false),
                AccountMeta::new(self.destination.key(), false),
                AccountMeta::new_readonly(self.owner.key(), true),
                AccountMeta::new_readonly(self.token_program.key(), false),
                AccountMeta::new_readonly(self.memo_program.key(), false),
                AccountMeta::new_readonly(self.event_authority.key(), false),
                AccountMeta::new_readonly(self.program.key(), false),
            ],
            data,
        };
        invoke_signed(
            &ix,
            &[
                self.presale.clone(),
                self.vault.clone(),
                self.mint.clone(),
                self.presale_authority.clone(),
                self.escrow.clone(),
                self.destination.clone(),
                self.owner.clone(),
                self.token_program.clone(),
                self.memo_program.clone(),
                self.event_authority.clone(),
                self.program.clone(),
            ],
            seeds,
        )?;
        Ok(())
    }

    /// Pull a live pro rata deposit back out before the presale ends.
    pub fn withdraw(&self, amount: u64, seeds: &[&[&[u8]]]) -> Result<()> {
        let mut data = IX_WITHDRAW.to_vec();
        data.extend_from_slice(&amount.to_le_bytes());
        data.extend_from_slice(&NO_REMAINING_ACCOUNTS);
        self.invoke(data, seeds)
    }

    /// Collect the oversubscription refund, or everything if the presale failed.
    pub fn withdraw_remaining(&self, seeds: &[&[&[u8]]]) -> Result<()> {
        let mut data = IX_WITHDRAW_REMAINING.to_vec();
        data.extend_from_slice(&NO_REMAINING_ACCOUNTS);
        self.invoke(data, seeds)
    }

    /// Collect the tokens that were bought.
    pub fn claim(&self, seeds: &[&[&[u8]]]) -> Result<()> {
        let mut data = IX_CLAIM.to_vec();
        data.extend_from_slice(&NO_REMAINING_ACCOUNTS);
        self.invoke(data, seeds)
    }
}
