//! Thin, dependency-free bridge to Meteora's Presale Vault program.
//!
//! We read only the fields we need at fixed byte offsets and build the five
//! instructions we call by hand. Offsets and discriminators come from
//! `presale-sdk/src/idl/presale.json` (program v0.1.1) and are checked against
//! the SDK decoder in `tests/overflow.test.ts`.
//!
//! Every function here copies what it reads and drops its borrow before
//! returning, so no account is borrowed when a CPI runs.

use pinocchio::{
    cpi::{invoke_signed, Signer},
    error::ProgramError,
    instruction::{InstructionAccount, InstructionView},
    AccountView, Address, ProgramResult,
};
use solana_address::address;

use crate::error::{require, OverflowError};

pub const PRESALE_PROGRAM_ID: Address = address!("presSVxnf9UU8jMxhgSMqaRwNiT36qeBdNeTRKjTdbj");
pub const PRESALE_AUTHORITY: Address = address!("4Xgt6XKZiowAGNdPWngVAwpYbSwAmbBnRBPtCFXhrypc");
pub const MEMO_PROGRAM_ID: Address = address!("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

const PRESALE_DISCRIMINATOR: [u8; 8] = [38, 215, 222, 14, 115, 220, 52, 168];
const ESCROW_DISCRIMINATOR: [u8; 8] = [31, 213, 123, 187, 186, 22, 218, 155];
const PRESALE_LEN: usize = 1272;
const ESCROW_LEN: usize = 80;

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
    pub quote_mint: Address,
    pub base_mint: Address,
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
    let mut bytes = [0u8; 8];
    bytes.copy_from_slice(&data[offset..offset + 8]);
    u64::from_le_bytes(bytes)
}

fn read_address(data: &[u8], offset: usize) -> Address {
    let mut bytes = [0u8; 32];
    bytes.copy_from_slice(&data[offset..offset + 32]);
    Address::new_from_array(bytes)
}

impl PresaleView {
    pub fn load(account: &AccountView) -> Result<Self, ProgramError> {
        require(account.owned_by(&PRESALE_PROGRAM_ID), OverflowError::NotAPresale)?;
        let d = account.try_borrow()?;
        require(
            d.len() >= PRESALE_LEN && d[..8] == PRESALE_DISCRIMINATOR,
            OverflowError::NotAPresale,
        )?;
        Ok(Self {
            quote_mint: read_address(&d, 40),
            base_mint: read_address(&d, 72),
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
            deposit_fee_bps: u16::from_le_bytes([d[536], d[537]]),
        })
    }

    /// Only presales whose refund behaviour we understand may enter a route.
    pub fn assert_supported(&self, quote_mint: &Address) -> Result<(), ProgramError> {
        require(&self.quote_mint == quote_mint, OverflowError::QuoteMintMismatch)?;
        require(self.mode == MODE_PRORATA, OverflowError::NotProRata)?;
        require(self.whitelist_mode == WHITELIST_PERMISSIONLESS, OverflowError::NotPermissionless)?;
        require(
            self.quote_token_program_flag == SPL_TOKEN_FLAG
                && self.base_token_program_flag == SPL_TOKEN_FLAG,
            OverflowError::UnsupportedTokenProgram,
        )?;
        require(self.deposit_fee_bps == 0, OverflowError::DepositFeeUnsupported)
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

/// Checks that `escrow` is `owner`'s escrow in `presale`: the address Meteora's
/// `create_permissionless_escrow` gives it (seeds "escrow", presale, owner and
/// registry 0).
///
/// Meteora's `deposit` credits whatever escrow it is handed, and creating an
/// escrow is permissionless, so without this check a cranker could pass an
/// escrow of their own to `enter_leg` and buy with the route's money.
pub fn require_escrow_of(escrow: &AccountView, presale: &Address, owner: &Address) -> ProgramResult {
    let (expected, _) = Address::find_program_address(
        &[b"escrow", presale.as_ref(), owner.as_ref(), &[0]],
        &PRESALE_PROGRAM_ID,
    );
    require(escrow.address() == &expected, OverflowError::NotAnEscrow)
}

/// `Escrow.total_deposit`, after checking the account really belongs to `owner`.
pub fn escrow_deposit(
    escrow: &AccountView,
    presale: &Address,
    owner: &Address,
) -> Result<u64, ProgramError> {
    require(escrow.owned_by(&PRESALE_PROGRAM_ID), OverflowError::NotAnEscrow)?;
    let d = escrow.try_borrow()?;
    require(d.len() >= ESCROW_LEN && d[..8] == ESCROW_DISCRIMINATOR, OverflowError::NotAnEscrow)?;
    require(&read_address(&d, 8) == presale, OverflowError::NotAnEscrow)?;
    require(&read_address(&d, 40) == owner, OverflowError::NotAnEscrow)?;
    Ok(read_u64(&d, 72))
}

/// Instruction data with an 8-byte discriminator, an optional u64 amount and
/// the empty transfer-hook list.
fn data(discriminator: [u8; 8], amount: Option<u64>) -> ([u8; 20], usize) {
    let mut bytes = [0u8; 20];
    bytes[..8].copy_from_slice(&discriminator);
    let mut len = 8;
    if let Some(amount) = amount {
        bytes[8..16].copy_from_slice(&amount.to_le_bytes());
        len = 16;
    }
    bytes[len..len + 4].copy_from_slice(&NO_REMAINING_ACCOUNTS);
    (bytes, len + 4)
}

/// Creates the route's escrow in a presale. `payer` signs the transaction.
pub fn create_escrow(
    program: &AccountView,
    presale: &AccountView,
    escrow: &AccountView,
    owner: &AccountView,
    payer: &AccountView,
    system_program: &AccountView,
    event_authority: &AccountView,
) -> ProgramResult {
    let accounts = [
        InstructionAccount::writable(presale.address()),
        InstructionAccount::writable(escrow.address()),
        InstructionAccount::readonly(owner.address()),
        InstructionAccount::writable_signer(payer.address()),
        InstructionAccount::readonly(system_program.address()),
        InstructionAccount::readonly(event_authority.address()),
        InstructionAccount::readonly(program.address()),
    ];
    let ix = InstructionView {
        program_id: &PRESALE_PROGRAM_ID,
        data: &IX_CREATE_ESCROW,
        accounts: &accounts,
    };
    invoke_signed(
        &ix,
        &[presale, escrow, owner, payer, system_program, event_authority, program],
        &[],
    )
}

/// Deposits `amount` from `payer_token`, which `payer` (the route) owns.
#[allow(clippy::too_many_arguments)]
pub fn deposit(
    program: &AccountView,
    presale: &AccountView,
    quote_vault: &AccountView,
    quote_mint: &AccountView,
    escrow: &AccountView,
    payer_token: &AccountView,
    payer: &AccountView,
    token_program: &AccountView,
    event_authority: &AccountView,
    amount: u64,
    signers: &[Signer],
) -> ProgramResult {
    let (bytes, len) = data(IX_DEPOSIT, Some(amount));
    let accounts = [
        InstructionAccount::writable(presale.address()),
        InstructionAccount::writable(quote_vault.address()),
        InstructionAccount::readonly(quote_mint.address()),
        InstructionAccount::writable(escrow.address()),
        InstructionAccount::writable(payer_token.address()),
        InstructionAccount::readonly_signer(payer.address()),
        InstructionAccount::readonly(token_program.address()),
        InstructionAccount::readonly(event_authority.address()),
        InstructionAccount::readonly(program.address()),
    ];
    let ix = InstructionView { program_id: &PRESALE_PROGRAM_ID, data: &bytes[..len], accounts: &accounts };
    invoke_signed(
        &ix,
        &[
            presale,
            quote_vault,
            quote_mint,
            escrow,
            payer_token,
            payer,
            token_program,
            event_authority,
            program,
        ],
        signers,
    )
}

/// Shared account list of `withdraw`, `withdraw_remaining_quote` and `claim`.
pub struct Payout<'a> {
    pub program: &'a AccountView,
    pub presale: &'a AccountView,
    pub vault: &'a AccountView,
    pub mint: &'a AccountView,
    pub presale_authority: &'a AccountView,
    pub escrow: &'a AccountView,
    pub destination: &'a AccountView,
    pub owner: &'a AccountView,
    pub token_program: &'a AccountView,
    pub memo_program: &'a AccountView,
    pub event_authority: &'a AccountView,
}

impl Payout<'_> {
    fn invoke(&self, data: &[u8], signers: &[Signer]) -> ProgramResult {
        let accounts = [
            InstructionAccount::writable(self.presale.address()),
            InstructionAccount::writable(self.vault.address()),
            InstructionAccount::readonly(self.mint.address()),
            InstructionAccount::readonly(self.presale_authority.address()),
            InstructionAccount::writable(self.escrow.address()),
            InstructionAccount::writable(self.destination.address()),
            InstructionAccount::readonly_signer(self.owner.address()),
            InstructionAccount::readonly(self.token_program.address()),
            InstructionAccount::readonly(self.memo_program.address()),
            InstructionAccount::readonly(self.event_authority.address()),
            InstructionAccount::readonly(self.program.address()),
        ];
        let ix = InstructionView { program_id: &PRESALE_PROGRAM_ID, data, accounts: &accounts };
        invoke_signed(
            &ix,
            &[
                self.presale,
                self.vault,
                self.mint,
                self.presale_authority,
                self.escrow,
                self.destination,
                self.owner,
                self.token_program,
                self.memo_program,
                self.event_authority,
                self.program,
            ],
            signers,
        )
    }

    /// Pull a live pro rata deposit back out before the presale ends.
    pub fn withdraw(&self, amount: u64, signers: &[Signer]) -> ProgramResult {
        let (bytes, len) = data(IX_WITHDRAW, Some(amount));
        self.invoke(&bytes[..len], signers)
    }

    /// Collect the oversubscription refund, or everything if the presale failed.
    pub fn withdraw_remaining(&self, signers: &[Signer]) -> ProgramResult {
        let (bytes, len) = data(IX_WITHDRAW_REMAINING, None);
        self.invoke(&bytes[..len], signers)
    }

    /// Collect the tokens that were bought.
    pub fn claim(&self, signers: &[Signer]) -> ProgramResult {
        let (bytes, len) = data(IX_CLAIM, None);
        self.invoke(&bytes[..len], signers)
    }
}
