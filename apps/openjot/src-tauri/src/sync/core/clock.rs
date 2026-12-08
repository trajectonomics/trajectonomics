//! The hybrid logical clock (ported from `packages/sync-core/src/clock.ts`; ADR 0006, decision 5).
//! The clock's storage and the SQL its triggers run live in `sync::clock` (#583), and this module is
//! the pure layer over them: the TypeScript names, the `invalid-clock` and `invalid-input` codes, and
//! the same order of checks, so a refusal is the one TypeScript gives.
//!
//! A time is a JavaScript number (`now_ms: f64`), checked as `Number.isSafeInteger` checks it, so a
//! value a vector gives as `1.5` or `-1` is refused as `invalid-input`.

use std::cmp::Ordering;

use super::errors::{SyncError, SyncErrorCode};
use super::jcs::is_safe_integer;
use crate::sync::clock::{self as storage, ClockError};

/// A hybrid logical clock as stored: 12 hex digits of milliseconds, 4 of a counter, 16 of a device id.
pub type Clock = String;

/// The three parts of a clock, as `parse_clock` reads them.
pub type ParsedClock = storage::Parts;

/// A change whose clock is more than this many milliseconds ahead of the device is refused (ADR 0006,
/// decision 5).
pub const MAX_AHEAD_MS: u64 = storage::MAX_AHEAD_MS;

/// The largest millisecond count a clock holds: 2^48 − 1.
const MAX_MS: u64 = (1 << 48) - 1;

/// Why [`receive`] refused a clock. It leaves the device's clock unchanged.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RefusalReason {
    /// The remote clock is more than 24 hours ahead of the device.
    ClockAhead,
}

impl RefusalReason {
    /// The reason's TypeScript spelling.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::ClockAhead => "clock-ahead",
        }
    }
}

/// The outcome of [`receive`]: the device's new clock, or a refusal (`clock.ts`'s `Receive`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Receive {
    /// The device moved to the greater of its clock and the remote one, keeping its own device id.
    Accepted { local: Clock },
    /// The remote clock was refused, and the device's clock did not move.
    Refused { reason: RefusalReason },
}

/// True for text in the clock format. Any other text is false.
pub fn is_clock(text: &str) -> bool {
    storage::parse_clock(text).is_ok()
}

/// Reads a clock into its milliseconds, counter and device id. Text that is not a clock is
/// `invalid-clock`.
pub fn parse_clock(text: &str) -> Result<ParsedClock, SyncError> {
    storage::parse_clock(text).map_err(|_| invalid_clock("a clock is 32 lowercase hex characters"))
}

/// Writes a clock from its parts. A part out of its range is `invalid-clock`.
pub fn format_clock(parts: &ParsedClock) -> Result<Clock, SyncError> {
    storage::format_clock(parts)
        .map_err(|_| invalid_clock("a clock's parts must fit the clock format"))
}

/// Orders two clocks. A plain string comparison, so every device picks the same winner. Both
/// clocks are in the clock format when a caller compares them, where the byte order is the code
/// unit order.
pub fn compare_clocks(a: &str, b: &str) -> Ordering {
    a.as_bytes().cmp(b.as_bytes())
}

/// The clock a device writes for a local edit at `now_ms`: greater than `local`, at least `now_ms`,
/// and keeping the device id `local` carries. A counter at its maximum carries into the milliseconds.
pub fn tick(local: &str, now_ms: f64) -> Result<Clock, SyncError> {
    let now = millis_of(now_ms)?;
    storage::tick(local, now).map_err(|_| invalid_clock("a clock is 32 lowercase hex characters"))
}

/// Accepts a clock another device wrote. A clock more than 24 hours ahead of `now_ms` is refused and
/// `local` does not move. Otherwise the device moves to the greater clock, by milliseconds and then
/// counter, and keeps its own device id, so its later ticks never repeat another device's clock.
pub fn receive(local: &str, remote: &str, now_ms: f64) -> Result<Receive, SyncError> {
    let now = millis_of(now_ms)?;
    match storage::receive(local, remote, now) {
        Ok(local) => Ok(Receive::Accepted { local }),
        Err(ClockError::ClockAhead) => Ok(Receive::Refused {
            reason: RefusalReason::ClockAhead,
        }),
        Err(ClockError::Invalid) => Err(invalid_clock("a clock is 32 lowercase hex characters")),
    }
}

/// The time as whole milliseconds, or `invalid-input` for any other number.
fn millis_of(now_ms: f64) -> Result<u64, SyncError> {
    if !is_safe_integer(now_ms) || now_ms < 0.0 || now_ms > MAX_MS as f64 {
        return Err(SyncError::new(
            SyncErrorCode::InvalidInput,
            "the current time must be whole milliseconds",
        ));
    }
    Ok(now_ms as u64)
}

fn invalid_clock(message: &str) -> SyncError {
    SyncError::new(SyncErrorCode::InvalidClock, message)
}

#[cfg(test)]
mod tests {
    use super::*;

    const LOCAL: &str = "0000000003e800030123456789abcdef";

    #[test]
    fn a_clock_is_read_and_written_by_its_parts() {
        let parts = parse_clock("000000001234abcd0123456789abcdef").unwrap();
        assert_eq!(parts.ms, 0x1234);
        assert_eq!(parts.counter, 0xabcd);
        assert_eq!(parts.device, "0123456789abcdef");
        assert_eq!(
            format_clock(&parts).unwrap(),
            "000000001234abcd0123456789abcdef"
        );
        assert!(is_clock("000000001234abcd0123456789abcdef"));
        assert!(!is_clock("000000001234ABCD0123456789abcdef"));
        assert!(!is_clock(""));
    }

    #[test]
    fn text_that_is_not_a_clock_is_invalid_clock() {
        for text in [
            "",
            "0000",
            "000000001234abcd0123456789abcdeg",
            "0000000012345abcd0123456789abcdef",
        ] {
            let error = parse_clock(text).unwrap_err();
            assert_eq!(error.code, SyncErrorCode::InvalidClock, "{text}");
        }
    }

    #[test]
    fn a_part_out_of_range_is_invalid_clock() {
        let too_big = ParsedClock {
            ms: MAX_MS + 1,
            counter: 0,
            device: "0123456789abcdef".to_string(),
        };
        assert_eq!(
            format_clock(&too_big).unwrap_err().code,
            SyncErrorCode::InvalidClock
        );
        let bad_device = ParsedClock {
            ms: 0,
            counter: 0,
            device: "XYZ".to_string(),
        };
        assert_eq!(
            format_clock(&bad_device).unwrap_err().code,
            SyncErrorCode::InvalidClock
        );
    }

    #[test]
    fn compare_orders_clocks_by_their_text() {
        assert_eq!(compare_clocks("0000", "0001"), Ordering::Less);
        assert_eq!(compare_clocks("0001", "0001"), Ordering::Equal);
        assert_eq!(compare_clocks("0002", "0001"), Ordering::Greater);
    }

    #[test]
    fn tick_moves_forward_and_keeps_the_device() {
        assert_eq!(
            tick(LOCAL, 5000.0).unwrap(),
            "00000000138800000123456789abcdef"
        );
        assert_eq!(
            tick(LOCAL, 1000.0).unwrap(),
            "0000000003e800040123456789abcdef"
        );
    }

    #[test]
    fn a_time_must_be_whole_milliseconds_and_is_checked_first() {
        for bad in [
            1.5,
            -1.0,
            f64::NAN,
            f64::INFINITY,
            9_007_199_254_740_992.0,
            281_474_976_710_656.0,
        ] {
            let error = tick(LOCAL, bad).unwrap_err();
            assert_eq!(error.code, SyncErrorCode::InvalidInput, "{bad}");
            assert_eq!(
                receive(LOCAL, "not a clock", bad).unwrap_err().code,
                SyncErrorCode::InvalidInput,
                "{bad}"
            );
        }
        // The check on the time comes before the check on the local clock.
        assert_eq!(
            tick("bad", -1.0).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            tick("bad", 1.0).unwrap_err().code,
            SyncErrorCode::InvalidClock
        );
        // -0 is the integer 0, so it is a time.
        assert!(tick(LOCAL, -0.0).is_ok());
        // 1e2 is the integer 100.
        assert!(tick(LOCAL, 1e2).is_ok());
        // 2^48 − 1 is the largest time, and a tick to it is a valid clock.
        assert!(tick(LOCAL, MAX_MS as f64).is_ok());
        // One past it is not a time.
        assert_eq!(
            tick(LOCAL, (MAX_MS + 1) as f64).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn receive_accepts_the_greater_clock_and_refuses_one_a_day_ahead() {
        let accepted = receive(LOCAL, "0000000003e800050fedcba987654321", 1000.0).unwrap();
        assert_eq!(
            accepted,
            Receive::Accepted {
                local: "0000000003e800050123456789abcdef".to_string()
            }
        );
        let limit = receive(LOCAL, "000005265fe80000fedcba9876543210", 1000.0).unwrap();
        assert!(matches!(limit, Receive::Accepted { .. }));
        // One millisecond past the limit (86_401_000 ms against a device at 1000 ms).
        let ahead = receive(LOCAL, "000005265fe90000fedcba9876543210", 1000.0).unwrap();
        assert_eq!(
            ahead,
            Receive::Refused {
                reason: RefusalReason::ClockAhead
            }
        );
        assert_eq!(RefusalReason::ClockAhead.as_str(), "clock-ahead");
    }

    #[test]
    fn receive_refuses_a_bad_clock_on_either_side() {
        assert_eq!(
            receive(LOCAL, "nope", 1000.0).unwrap_err().code,
            SyncErrorCode::InvalidClock
        );
        assert_eq!(
            receive("nope", LOCAL, 1000.0).unwrap_err().code,
            SyncErrorCode::InvalidClock
        );
    }
}
