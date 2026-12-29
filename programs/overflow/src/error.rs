//! Error numbers. Clients see the same numbers the Anchor version returned.

use pinocchio::error::ProgramError;

/// Overflow's own errors, numbered from 6000 in this order.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum OverflowError {
    /// Account is not a Meteora presale.
    NotAPresale = 6000,
    /// Account is not this route's presale escrow.
    NotAnEscrow,
    /// Every raise in a route must use the same quote token.
    QuoteMintMismatch,
    /// Only pro rata presales can be routed.
    NotProRata,
    /// Only permissionless presales can be routed.
    NotPermissionless,
    /// Only SPL Token mints are supported.
    UnsupportedTokenProgram,
    /// Presales with a deposit fee are not supported yet.
    DepositFeeUnsupported,
    /// A route needs between 1 and 3 raises.
    BadLegCount,
    /// Each raise must end after the one ranked before it.
    LegsNotStaggered,
    /// That raise has already ended.
    PresaleEnded,
    /// That raise is not open for deposits.
    PresaleNotOpen,
    /// That raise has not ended yet.
    PresaleStillOpen,
    /// Amount must be greater than zero.
    ZeroAmount,
    /// Presale account does not match the route's current raise.
    WrongPresale,
    /// The current raise is not in the right state for this action.
    WrongLegStatus,
    /// This route has been stopped by its owner.
    RouteStopped,
    /// This route still has raises to go through.
    RouteNotFinished,
    /// This raise can still be entered, so it cannot be skipped.
    LegStillEnterable,
    /// The raise has ended: roll the refund first, then stop.
    RollFirst,
    /// Balance is outside this raise's per-buyer limits.
    OutsideBuyerLimits,
    /// The same account was passed twice, and one of the two is written to.
    /// New in this version: the Anchor version did not check for this.
    DuplicateAccount,
}

impl From<OverflowError> for ProgramError {
    fn from(e: OverflowError) -> Self {
        ProgramError::Custom(e as u32)
    }
}

/// Failed account and instruction checks. Anchor ran these for the old
/// version; they keep Anchor 0.31's numbers so clients read the same codes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum CheckError {
    InstructionFallbackNotFound = 101,
    InstructionDidNotDeserialize = 102,
    EventInstructionStub = 1500,
    ConstraintMut = 2000,
    ConstraintHasOne = 2001,
    ConstraintRaw = 2003,
    ConstraintRentExempt = 2005,
    ConstraintSeeds = 2006,
    ConstraintAssociated = 2009,
    ConstraintAddress = 2012,
    ConstraintTokenMint = 2014,
    ConstraintTokenOwner = 2015,
    ConstraintAssociatedTokenTokenProgram = 2023,
    AccountDiscriminatorNotFound = 3001,
    AccountDiscriminatorMismatch = 3002,
    AccountDidNotDeserialize = 3003,
    AccountNotEnoughKeys = 3005,
    AccountOwnedByWrongProgram = 3007,
    InvalidProgramId = 3008,
    InvalidProgramExecutable = 3009,
    AccountNotSigner = 3010,
    AccountNotInitialized = 3012,
    AccountNotAssociatedTokenAccount = 3014,
    DeclaredProgramIdMismatch = 4100,
    TryingToInitPayerAsProgramAccount = 4101,
}

impl From<CheckError> for ProgramError {
    fn from(e: CheckError) -> Self {
        ProgramError::Custom(e as u32)
    }
}

/// `Err(error)` unless `condition` holds.
#[inline(always)]
pub fn require(condition: bool, error: impl Into<ProgramError>) -> Result<(), ProgramError> {
    if condition {
        Ok(())
    } else {
        Err(error.into())
    }
}
