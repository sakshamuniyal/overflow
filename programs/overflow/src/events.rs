//! Events, logged as `Program data:` lines byte for byte as Anchor's `emit!`
//! logged them: one slice holding the 8-byte discriminator, then the fields in
//! Borsh order.

use pinocchio::Address;

const ROUTE_OPENED: [u8; 8] = [115, 197, 85, 232, 19, 33, 206, 157];
const LEG_ENTERED: [u8; 8] = [65, 227, 74, 176, 98, 169, 48, 153];
const LEG_ROLLED: [u8; 8] = [117, 26, 42, 158, 105, 134, 225, 95];
const LEG_SKIPPED: [u8; 8] = [205, 118, 165, 197, 115, 69, 4, 208];
const SWEPT: [u8; 8] = [254, 138, 9, 198, 192, 61, 165, 135];

/// Fixed-size buffer for one event. The largest, LegRolled, is 82 bytes.
struct Event {
    bytes: [u8; 96],
    len: usize,
}

impl Event {
    fn new(discriminator: [u8; 8]) -> Self {
        let mut event = Self { bytes: [0; 96], len: 0 };
        event.push(&discriminator);
        event
    }

    fn push(&mut self, bytes: &[u8]) -> &mut Self {
        self.bytes[self.len..self.len + bytes.len()].copy_from_slice(bytes);
        self.len += bytes.len();
        self
    }

    fn address(&mut self, address: &Address) -> &mut Self {
        self.push(address.as_ref())
    }

    fn u64(&mut self, value: u64) -> &mut Self {
        self.push(&value.to_le_bytes())
    }

    fn u8(&mut self, value: u8) -> &mut Self {
        self.push(&[value])
    }

    fn log(&self) {
        let slices: [&[u8]; 1] = [&self.bytes[..self.len]];
        #[cfg(target_os = "solana")]
        // SAFETY: `sol_log_data` reads `slices.len()` (pointer, length) pairs
        // from the array, which is laid out exactly as `&[&[u8]]` is.
        unsafe {
            pinocchio::syscalls::sol_log_data(slices.as_ptr() as *const u8, slices.len() as u64);
        }
        #[cfg(not(target_os = "solana"))]
        let _ = slices;
    }
}

pub fn route_opened(route: &Address, owner: &Address, amount: u64, leg_count: u8) {
    Event::new(ROUTE_OPENED).address(route).address(owner).u64(amount).u8(leg_count).log();
}

pub fn leg_entered(route: &Address, leg: u8, presale: &Address, deposited: u64) {
    Event::new(LEG_ENTERED).address(route).u8(leg).address(presale).u64(deposited).log();
}

pub fn leg_rolled(route: &Address, leg: u8, presale: &Address, refunded: u64, failed: bool) {
    Event::new(LEG_ROLLED)
        .address(route)
        .u8(leg)
        .address(presale)
        .u64(refunded)
        .u8(failed as u8)
        .log();
}

pub fn leg_skipped(route: &Address, leg: u8, presale: &Address) {
    Event::new(LEG_SKIPPED).address(route).u8(leg).address(presale).log();
}

pub fn swept(route: &Address, amount: u64) {
    Event::new(SWEPT).address(route).u64(amount).log();
}
