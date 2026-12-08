//! The key envelopes an epoch carries (ported from `packages/sync-core/src/log-envelopes.ts`; ADR 0004,
//! decision 2). An entry that starts an epoch or changes a role names their hash, and the hash covers
//! every envelope, so none can be swapped in or out.

use std::collections::HashSet;

use super::bytes::{concat, length_prefixed, u32be};
use super::errors::{SyncError, SyncErrorCode};
use super::order::compare_utf8;
use super::suite::sha256;

/// The exact length of a sealed envelope: suite ‖ HPKE enc ‖ sealed space and index keys ‖ tag (ADR
/// 0003, decision 3).
pub const SEALED_BYTES: usize = 113;

/// One sealed key envelope for a recipient in an epoch (ADR 0003, decision 3).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Envelope {
    pub recipient: String,
    pub epoch: i64,
    pub sealed: Vec<u8>,
}

/// True when every envelope is `SEALED_BYTES` long and no (recipient, epoch) appears twice.
pub fn envelopes_valid(envelopes: &[Envelope]) -> bool {
    let mut seen: HashSet<(&str, i64)> = HashSet::new();
    for envelope in envelopes {
        if envelope.sealed.len() != SEALED_BYTES {
            return false;
        }
        if !seen.insert((envelope.recipient.as_str(), envelope.epoch)) {
            return false;
        }
    }
    true
}

/// SHA-256 of the envelopes sorted by recipient in UTF-8 order, then by epoch. Each contributes its
/// u16-prefixed recipient, its u32 epoch and its sealed bytes. Envelopes that break
/// [`envelopes_valid`] are `invalid-input`, since two could then hash like one.
pub fn envelopes_hash(envelopes: &[Envelope]) -> Result<Vec<u8>, SyncError> {
    if !envelopes_valid(envelopes) {
        return Err(SyncError::new(
            SyncErrorCode::InvalidInput,
            "envelopes must be 113-byte sealed values, each (recipient, epoch) once",
        ));
    }
    let mut sorted: Vec<&Envelope> = envelopes.iter().collect();
    sorted.sort_by(|a, b| {
        compare_utf8(&a.recipient, &b.recipient).then_with(|| a.epoch.cmp(&b.epoch))
    });
    let mut parts: Vec<Vec<u8>> = Vec::with_capacity(sorted.len() * 3);
    for envelope in sorted {
        parts.push(length_prefixed(&envelope.recipient)?);
        parts.push(u32be(envelope.epoch)?);
        parts.push(envelope.sealed.clone());
    }
    let slices: Vec<&[u8]> = parts.iter().map(Vec::as_slice).collect();
    Ok(sha256(&concat(&slices)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn envelope(recipient: &str, epoch: i64, byte: u8) -> Envelope {
        Envelope {
            recipient: recipient.to_string(),
            epoch,
            sealed: vec![byte; SEALED_BYTES],
        }
    }

    #[test]
    fn envelopes_must_be_sealed_size_and_distinct_by_recipient_and_epoch() {
        assert!(envelopes_valid(&[]));
        assert!(envelopes_valid(&[envelope("a", 1, 0), envelope("a", 2, 0)]));
        assert!(!envelopes_valid(&[
            envelope("a", 1, 0),
            envelope("a", 1, 9)
        ]));
        let short = Envelope {
            recipient: "a".to_string(),
            epoch: 1,
            sealed: vec![0; SEALED_BYTES - 1],
        };
        assert!(!envelopes_valid(&[short]));
    }

    #[test]
    fn the_hash_does_not_depend_on_the_order_given() {
        let a = [envelope("acc-ana", 1, 1), envelope("acc-bo", 1, 2)];
        let b = [envelope("acc-bo", 1, 2), envelope("acc-ana", 1, 1)];
        assert_eq!(envelopes_hash(&a).unwrap(), envelopes_hash(&b).unwrap());
    }

    #[test]
    fn the_hash_covers_every_envelope() {
        let one = [envelope("acc-ana", 1, 1)];
        let two = [envelope("acc-ana", 1, 1), envelope("acc-bo", 1, 2)];
        assert_ne!(envelopes_hash(&one).unwrap(), envelopes_hash(&two).unwrap());
    }

    #[test]
    fn an_invalid_set_of_envelopes_is_invalid_input() {
        let duplicate = [envelope("a", 1, 0), envelope("a", 1, 0)];
        assert_eq!(
            envelopes_hash(&duplicate).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn a_recipient_over_u16_bytes_is_an_error_not_a_panic() {
        let long = Envelope {
            recipient: "x".repeat(0x1_0000),
            epoch: 1,
            sealed: vec![0; SEALED_BYTES],
        };
        assert_eq!(
            envelopes_hash(&[long]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn an_empty_list_hashes_to_the_sha256_of_nothing() {
        assert_eq!(envelopes_hash(&[]).unwrap(), sha256(&[]));
    }
}
