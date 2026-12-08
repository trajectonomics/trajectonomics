//! The limits of ADR 0002, decision 5 (ported from `packages/sync-core/src/wire-limits.ts`). A push's
//! size is the sum of its changes' decoded ciphertext lengths, and a pull page is at least one change.
//! A ciphertext is at least 41 bytes (suite, nonce and tag), and a log append carries at most 2048
//! envelopes (ADR 0004, decision 2).

/// The wire limits, in bytes or in counts.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WireLimits {
    pub ciphertext_min_bytes: usize,
    pub ciphertext_bytes: usize,
    pub push_changes: usize,
    pub push_bytes: usize,
    pub pull_page: usize,
    pub envelopes_per_append: usize,
}

/// The wire limits the relay and the devices enforce.
pub const WIRE_LIMITS: WireLimits = WireLimits {
    ciphertext_min_bytes: 41,
    ciphertext_bytes: 64 * 1024,
    push_changes: 500,
    push_bytes: 4 * 1024 * 1024,
    pull_page: 1000,
    envelopes_per_append: 2048,
};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_limits_are_the_adr_values() {
        assert_eq!(WIRE_LIMITS.ciphertext_min_bytes, 41);
        assert_eq!(WIRE_LIMITS.ciphertext_bytes, 65_536);
        assert_eq!(WIRE_LIMITS.push_changes, 500);
        assert_eq!(WIRE_LIMITS.push_bytes, 4_194_304);
        assert_eq!(WIRE_LIMITS.pull_page, 1000);
        assert_eq!(WIRE_LIMITS.envelopes_per_append, 2048);
    }
}
