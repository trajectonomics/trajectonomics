//! The SHA-256 of the canonical JSON of a space's records that are not `sync.*` (ported from
//! `packages/sync-core/src/state-hash.ts`; ADR 0008, decision 6). Devices of one account compare these
//! hashes to find out whether they hold the same state.

use std::cmp::Ordering;

use super::errors::{SyncError, SyncErrorCode};
use super::jcs::{JsonValue, canonicalize};
use super::merge::{RecordState, checked_fields, record_json};
use super::order::compare_utf8;
use super::suite::sha256;

/// The SHA-256 of the state. Each record that is not `sync.*` contributes `{type, id, fields}` with
/// its fields as stored, sorted by type then id in UTF-8 order. Two records with one type and id, and
/// a record whose fields are not valid pairs, are `invalid-input`. A value that has no canonical
/// form is `invalid-json-value`.
pub fn state_hash(records: &[RecordState]) -> Result<Vec<u8>, SyncError> {
    let mut kept: Vec<&RecordState> = records
        .iter()
        .filter(|record| !record.record_type.starts_with("sync."))
        .collect();
    for record in &kept {
        checked_fields(record)?;
    }
    kept.sort_by(|a, b| record_order(a, b));
    for pair in kept.windows(2) {
        if let [before, after] = pair {
            if before.record_type == after.record_type && before.id == after.id {
                return Err(SyncError::new(
                    SyncErrorCode::InvalidInput,
                    "two records share one type and id",
                ));
            }
        }
    }
    let array = JsonValue::Array(kept.iter().map(|record| record_json(record)).collect());
    Ok(sha256(canonicalize(&array)?.as_bytes()))
}

/// The order two records sort in: by type, then by id.
pub fn record_order(a: &RecordState, b: &RecordState) -> Ordering {
    compare_utf8(&a.record_type, &b.record_type).then_with(|| compare_utf8(&a.id, &b.id))
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::super::bytes::to_hex;
    use super::*;

    fn record(record_type: &str, id: &str, amount: &str) -> RecordState {
        let mut fields = BTreeMap::new();
        fields.insert(
            "amount".to_string(),
            (
                JsonValue::Str(amount.to_string()),
                "00000000000100000123456789abcdef".to_string(),
            ),
        );
        RecordState {
            record_type: record_type.to_string(),
            id: id.to_string(),
            fields,
        }
    }

    #[test]
    fn the_empty_state_hashes_to_the_sha256_of_the_empty_list() {
        assert_eq!(
            to_hex(&state_hash(&[]).unwrap()),
            "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"
        );
    }

    #[test]
    fn the_order_of_the_records_does_not_change_the_hash() {
        let a = record("ledger.transaction", "t-1", "1.00");
        let b = record("ledger.account", "a-1", "2.00");
        assert_eq!(
            state_hash(&[a.clone(), b.clone()]).unwrap(),
            state_hash(&[b, a]).unwrap()
        );
    }

    #[test]
    fn a_sync_record_is_left_out_of_the_hash() {
        let a = record("ledger.transaction", "t-1", "1.00");
        let sync = record("sync.device", "d-1", "9.99");
        assert_eq!(
            state_hash(&[a.clone(), sync]).unwrap(),
            state_hash(&[a]).unwrap()
        );
    }

    #[test]
    fn two_records_with_one_type_and_id_are_invalid_input() {
        let a = record("ledger.transaction", "t-1", "1.00");
        assert_eq!(
            state_hash(&[a.clone(), a]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn a_field_that_is_not_a_clock_pair_is_invalid_input() {
        let mut bad = record("ledger.transaction", "t-1", "1.00");
        bad.fields.insert(
            "amount".to_string(),
            (JsonValue::Str("1.00".to_string()), "nope".to_string()),
        );
        assert_eq!(
            state_hash(&[bad]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn a_value_that_has_no_canonical_form_is_invalid_json_value() {
        let mut bad = record("ledger.transaction", "t-1", "1.00");
        bad.fields.insert(
            "amount".to_string(),
            (
                JsonValue::Float(0.5),
                "00000000000100000123456789abcdef".to_string(),
            ),
        );
        assert_eq!(
            state_hash(&[bad]).unwrap_err().code,
            SyncErrorCode::InvalidJsonValue
        );
    }

    #[test]
    fn record_order_sorts_by_type_then_id() {
        let a = record("a", "2", "");
        let b = record("a", "10", "");
        let c = record("b", "1", "");
        assert_eq!(record_order(&a, &b), Ordering::Greater);
        assert_eq!(record_order(&b, &c), Ordering::Less);
        assert_eq!(record_order(&a, &a.clone()), Ordering::Equal);
    }
}
