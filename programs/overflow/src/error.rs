use anchor_lang::prelude::*;

#[error_code]
pub enum OverflowError {
    #[msg("Account is not a Meteora presale")]
    NotAPresale,
    #[msg("Account is not this route's presale escrow")]
    NotAnEscrow,
    #[msg("Every raise in a route must use the same quote token")]
    QuoteMintMismatch,
    #[msg("Only pro rata presales can be routed")]
    NotProRata,
    #[msg("Only permissionless presales can be routed")]
    NotPermissionless,
    #[msg("Only SPL Token mints are supported")]
    UnsupportedTokenProgram,
    #[msg("Presales with a deposit fee are not supported yet")]
    DepositFeeUnsupported,
    #[msg("A route needs between 1 and 3 raises")]
    BadLegCount,
    #[msg("Each raise must end after the one ranked before it")]
    LegsNotStaggered,
    #[msg("That raise has already ended")]
    PresaleEnded,
    #[msg("That raise is not open for deposits")]
    PresaleNotOpen,
    #[msg("That raise has not ended yet")]
    PresaleStillOpen,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Presale account does not match the route's current raise")]
    WrongPresale,
    #[msg("The current raise is not in the right state for this action")]
    WrongLegStatus,
    #[msg("This route has been stopped by its owner")]
    RouteStopped,
    #[msg("This route still has raises to go through")]
    RouteNotFinished,
    #[msg("This raise can still be entered, so it cannot be skipped")]
    LegStillEnterable,
    #[msg("The raise has ended: roll the refund first, then stop")]
    RollFirst,
    #[msg("Balance is outside this raise's per-buyer limits")]
    OutsideBuyerLimits,
}
