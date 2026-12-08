//! The push body (ported from `packages/sync-core/src/wire-push.ts`; ADR 0002, decision 5): `POST
//! /v1/spaces/{id}/push` carries changes whose binary fields are unpadded base64url. The validator
//! does not verify signatures; the relay and the devices do.

use super::change::{Cause, LOG_HEAD_BYTES};
use super::jcs::JsonValue;
use super::record::BLIND_ID_BYTES;
use super::suite::ED25519_SIGNATURE_BYTES;
use super::wire_bytes::{bytes_of, ciphertext_of};
use super::wire_fields::{
    WireCode, WireResult, cause_of, epoch_of, fail, integer_of, member, record_with,
};
use super::wire_limits::WIRE_LIMITS;

const CHANGE_FIELDS: [&str; 6] = [
    "blind_id",
    "base_seq",
    "epoch",
    "log_head",
    "ciphertext",
    "signature",
];

/// One change in a push, as the device holds it (ADR 0002, decision 5).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PushChange {
    pub blind_id: Vec<u8>,
    pub base_seq: i64,
    pub epoch: i64,
    pub log_head: Vec<u8>,
    pub ciphertext: Vec<u8>,
    pub signature: Vec<u8>,
    pub cause: Option<Cause>,
}

/// A push request: its changes, in order.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PushRequest {
    pub changes: Vec<PushChange>,
}

/// A push the relay accepted: one `seq` for each change, in order.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PushAccepted {
    pub seqs: Vec<i64>,
}

/// A push the relay refused with `409`: the blind ids whose `base_seq` is stale.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PushStale {
    pub stale: Vec<String>,
}

/// Checks a push body, `{changes}`: at most `push_changes` changes, whose ciphertexts add up to at most
/// `push_bytes`. It returns the first problem found.
pub fn validate_push(input: &JsonValue) -> WireResult<PushRequest> {
    let body = record_with(Some(input), &["changes"], &[], "push")?;
    let Some(JsonValue::Array(list)) = member(body, "changes") else {
        return Err(fail(WireCode::BadField, "changes"));
    };
    if list.len() > WIRE_LIMITS.push_changes {
        return Err(fail(WireCode::TooManyChanges, "changes"));
    }
    let mut changes = Vec::with_capacity(list.len());
    let mut total = 0usize;
    for item in list {
        let change = change_of(item)?;
        total = total.saturating_add(change.ciphertext.len());
        if total > WIRE_LIMITS.push_bytes {
            return Err(fail(WireCode::PushTooLarge, "changes"));
        }
        changes.push(change);
    }
    Ok(PushRequest { changes })
}

fn change_of(item: &JsonValue) -> WireResult<PushChange> {
    let record = record_with(Some(item), &CHANGE_FIELDS, &["cause"], "change")?;
    let blind_id = bytes_of(member(record, "blind_id"), BLIND_ID_BYTES, "blind_id")?;
    let base_seq = integer_of(member(record, "base_seq"), "base_seq")?;
    let epoch = epoch_of(member(record, "epoch"), "epoch")?;
    let log_head = bytes_of(member(record, "log_head"), LOG_HEAD_BYTES, "log_head")?;
    let ciphertext = ciphertext_of(member(record, "ciphertext"), "ciphertext")?;
    let signature = bytes_of(
        member(record, "signature"),
        ED25519_SIGNATURE_BYTES,
        "signature",
    )?;
    let cause = cause_of(member(record, "cause"))?;
    Ok(PushChange {
        blind_id,
        base_seq,
        epoch,
        log_head,
        ciphertext,
        signature,
        cause,
    })
}

#[cfg(test)]
mod tests {
    use super::super::base64url::to_base64url;
    use super::super::jcs::object;
    use super::*;

    /// A valid change's members, each a text of the right length.
    fn valid_members() -> Vec<(String, JsonValue)> {
        vec![
            (
                "blind_id".to_string(),
                JsonValue::Str(to_base64url(&[1; 16])),
            ),
            ("base_seq".to_string(), JsonValue::Int(0)),
            ("epoch".to_string(), JsonValue::Int(0)),
            (
                "log_head".to_string(),
                JsonValue::Str(to_base64url(&[2; 32])),
            ),
            (
                "ciphertext".to_string(),
                JsonValue::Str(to_base64url(&[3; 41])),
            ),
            (
                "signature".to_string(),
                JsonValue::Str(to_base64url(&[4; 64])),
            ),
        ]
    }

    /// A valid change with the named members replaced, or removed when given `None`.
    fn change_with(replace: Vec<(&str, Option<JsonValue>)>) -> JsonValue {
        let mut members = valid_members();
        for (name, value) in replace {
            members.retain(|(key, _)| key != name);
            if let Some(value) = value {
                members.push((name.to_string(), value));
            }
        }
        JsonValue::Object(members)
    }

    fn push(changes: Vec<JsonValue>) -> JsonValue {
        object(vec![("changes", JsonValue::Array(changes))])
    }

    #[test]
    fn a_valid_push_is_accepted_in_order_with_its_causes() {
        let request = validate_push(&push(vec![
            change_with(vec![]),
            change_with(vec![("cause", Some(JsonValue::Str("restore".to_string())))]),
        ]))
        .unwrap();
        assert_eq!(request.changes.len(), 2);
        assert_eq!(request.changes[0].cause, None);
        assert_eq!(request.changes[1].cause, Some(Cause::Restore));
        assert_eq!(request.changes[0].ciphertext.len(), 41);
        assert_eq!(request.changes[0].signature.len(), 64);
    }

    #[test]
    fn json_numbers_are_read_the_way_javascript_reads_them() {
        // `1.0` and `1e2` are integers, and a `-0` cause is entry 0, as JSON.parse gives them.
        let accepted = validate_push(&push(vec![change_with(vec![
            ("base_seq", Some(JsonValue::Float(1.0))),
            ("epoch", Some(JsonValue::Float(1e2))),
        ])]))
        .unwrap();
        assert_eq!(accepted.changes[0].base_seq, 1);
        assert_eq!(accepted.changes[0].epoch, 100);
        let zero_cause = validate_push(&push(vec![change_with(vec![(
            "cause",
            Some(JsonValue::Float(-0.0)),
        )])]))
        .unwrap();
        assert_eq!(zero_cause.changes[0].cause, Some(Cause::Entry(0)));
        // Above 2^53 - 1 a number is not a safe integer, so a `base_seq` or an `epoch` is refused.
        assert_eq!(
            validate_push(&push(vec![change_with(vec![(
                "base_seq",
                Some(JsonValue::Int(9_007_199_254_740_992)),
            )])]))
            .err(),
            Some(fail(WireCode::BadInteger, "base_seq"))
        );
        assert_eq!(
            validate_push(&push(vec![change_with(vec![(
                "epoch",
                Some(JsonValue::Float(4_294_967_296.0)),
            )])]))
            .err(),
            Some(fail(WireCode::BadInteger, "epoch"))
        );
        assert_eq!(
            validate_push(&push(vec![change_with(vec![(
                "epoch",
                Some(JsonValue::Int(9_007_199_254_740_992)),
            )])]))
            .err(),
            Some(fail(WireCode::BadInteger, "epoch"))
        );
    }

    #[test]
    fn a_push_holds_at_most_500_changes_and_checks_the_count_first() {
        assert_eq!(
            validate_push(&push(vec![JsonValue::Null; 501])).err(),
            Some(fail(WireCode::TooManyChanges, "changes"))
        );
        let not_a_list = object(vec![("changes", JsonValue::Str("x".to_string()))]);
        assert_eq!(
            validate_push(&not_a_list).err(),
            Some(fail(WireCode::BadField, "changes"))
        );
    }

    #[test]
    fn a_push_is_at_most_four_mebibytes_of_ciphertext() {
        let full = change_with(vec![(
            "ciphertext",
            Some(JsonValue::Str(to_base64url(&vec![0; 65_536]))),
        )]);
        assert!(validate_push(&push(vec![full.clone(); 64])).is_ok());
        let mut over = vec![full; 64];
        over.push(change_with(vec![]));
        assert_eq!(
            validate_push(&push(over)).err(),
            Some(fail(WireCode::PushTooLarge, "changes"))
        );
    }

    #[test]
    fn a_ciphertext_outside_41_to_65536_bytes_is_refused_by_its_length() {
        let short = change_with(vec![("ciphertext", Some(JsonValue::Str("A".repeat(54))))]);
        assert_eq!(
            validate_push(&push(vec![short])).err(),
            Some(fail(WireCode::CiphertextTooShort, "ciphertext"))
        );
        let long = change_with(vec![(
            "ciphertext",
            Some(JsonValue::Str("A".repeat(87_383))),
        )]);
        assert_eq!(
            validate_push(&push(vec![long])).err(),
            Some(fail(WireCode::CiphertextTooLarge, "ciphertext"))
        );
    }

    #[test]
    fn a_change_has_exactly_its_fields_and_a_cause_must_be_valid() {
        assert_eq!(
            validate_push(&push(vec![change_with(vec![("epoch", None)])])).err(),
            Some(fail(WireCode::MissingField, "change"))
        );
        assert_eq!(
            validate_push(&push(vec![change_with(vec![(
                "extra",
                Some(JsonValue::Null),
            )])]))
            .err(),
            Some(fail(WireCode::UnknownField, "change"))
        );
        assert_eq!(
            validate_push(&push(vec![change_with(vec![(
                "cause",
                Some(JsonValue::Null),
            )])]))
            .err(),
            Some(fail(WireCode::BadCause, "cause"))
        );
    }
}
