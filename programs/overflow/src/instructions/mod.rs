//! One file per instruction. Each checks its accounts in the order Anchor did
//! (typed loading, then constraints, then the handler), so a bad call fails
//! with the same error it did before.

pub mod claim;
pub mod enter_leg;
pub mod open_route;
pub mod roll;
pub mod skip_leg;
pub mod stop;
pub mod sweep;
