//! The log append body (ported from `packages/sync-core/src/wire-log.ts`): `POST /v1/spaces/{id}/log`
//! carries one membership entry and the envelopes that travel with it (ADR 0004, decision 2).

use super::bytes::to_hex;
use super::jcs::JsonValue;
use super::log_entry::LogEntry;
use super::log_envelopes::{Envelope, SEALED_BYTES, envelopes_hash, envelopes_valid};
use super::log_shape::entry_shape;
use super::wire_bytes::bytes_of;
use super::wire_fields::{WireCode, WireResult, account_text, epoch_of, fail, member, record_with};
use super::wire_limits::WIRE_LIMITS;

/// A log append: one membership entry, and the envelopes that travel with it.
#[derive(Debug)]
pub struct LogAppendRequest {
    pub entry: LogEntry,
    pub envelopes: Vec<Envelope>,
}

/// Checks a log append, `{entry, envelopes}`. The entry must have the shape of ADR 0004, decision 2. Its
/// envelopes must be well formed and distinct and hash to its `envelopes_hash`, and an entry with no
/// `envelopes_hash` must come with none.
pub fn validate_log_append(input: &JsonValue) -> WireResult<LogAppendRequest> {
    let body = record_with(Some(input), &["entry", "envelopes"], &[], "log")?;
    let entry = member(body, "entry")
        .and_then(entry_shape)
        .ok_or(fail(WireCode::BadEntry, "entry"))?;
    let envelopes = envelopes_of(member(body, "envelopes"))?;
    if !envelopes_valid(&envelopes) {
        return Err(fail(WireCode::DuplicateEnvelope, "envelopes"));
    }
    let matches = match &entry.envelopes_hash {
        None => envelopes.is_empty(),
        Some(expected) => envelopes_hash(&envelopes).is_ok_and(|hash| to_hex(&hash) == *expected),
    };
    if matches {
        Ok(LogAppendRequest { entry, envelopes })
    } else {
        Err(fail(WireCode::EnvelopesMismatch, "envelopes"))
    }
}

fn envelopes_of(value: Option<&JsonValue>) -> WireResult<Vec<Envelope>> {
    let Some(JsonValue::Array(list)) = value else {
        return Err(fail(WireCode::BadField, "envelopes"));
    };
    if list.len() > WIRE_LIMITS.envelopes_per_append {
        return Err(fail(WireCode::TooManyEnvelopes, "envelopes"));
    }
    list.iter().map(envelope_of).collect()
}

fn envelope_of(item: &JsonValue) -> WireResult<Envelope> {
    let record = record_with(
        Some(item),
        &["recipient", "epoch", "sealed"],
        &[],
        "envelope",
    )?;
    let recipient = account_text(member(record, "recipient"))
        .ok_or(fail(WireCode::BadEnvelope, "recipient"))?;
    let epoch = epoch_of(member(record, "epoch"), "epoch")
        .map_err(|_| fail(WireCode::BadEnvelope, "epoch"))?;
    let sealed = bytes_of(member(record, "sealed"), SEALED_BYTES, "sealed")?;
    Ok(Envelope {
        recipient,
        epoch,
        sealed,
    })
}

#[cfg(test)]
mod tests {
    use super::super::base64url::to_base64url;
    use super::super::jcs::object;
    use super::*;

    fn envelope(recipient: JsonValue, epoch: JsonValue, sealed: JsonValue) -> JsonValue {
        object(vec![
            ("recipient", recipient),
            ("epoch", epoch),
            ("sealed", sealed),
        ])
    }

    fn sealed_text(length: usize) -> JsonValue {
        JsonValue::Str(to_base64url(&vec![5; length]))
    }

    #[test]
    fn an_envelope_has_a_recipient_an_epoch_and_113_sealed_bytes() {
        assert!(
            envelope_of(&envelope(
                JsonValue::Str("amy".to_string()),
                JsonValue::Int(1),
                sealed_text(113),
            ))
            .is_ok()
        );
        assert_eq!(
            envelope_of(&envelope(
                JsonValue::Str(String::new()),
                JsonValue::Int(1),
                sealed_text(113),
            ))
            .err(),
            Some(fail(WireCode::BadEnvelope, "recipient"))
        );
        assert_eq!(
            envelope_of(&envelope(
                JsonValue::Str("amy".to_string()),
                JsonValue::Float(4_294_967_296.0),
                sealed_text(113),
            ))
            .err(),
            Some(fail(WireCode::BadEnvelope, "epoch"))
        );
        assert_eq!(
            envelope_of(&envelope(
                JsonValue::Str("amy".to_string()),
                JsonValue::Int(1),
                sealed_text(112),
            ))
            .err(),
            Some(fail(WireCode::BadLength, "sealed"))
        );
    }

    #[test]
    fn a_log_append_holds_at_most_2048_envelopes_and_its_envelopes_are_an_array() {
        let too_many = JsonValue::Array(vec![JsonValue::Null; 2049]);
        assert_eq!(
            envelopes_of(Some(&too_many)).err(),
            Some(fail(WireCode::TooManyEnvelopes, "envelopes"))
        );
        assert_eq!(
            envelopes_of(Some(&JsonValue::Null)).err(),
            Some(fail(WireCode::BadField, "envelopes"))
        );
    }

    #[test]
    fn a_log_append_needs_its_entry_and_envelopes_and_an_entry_of_the_right_shape() {
        assert_eq!(
            validate_log_append(&object(vec![("entry", JsonValue::Null)])).err(),
            Some(fail(WireCode::MissingField, "log"))
        );
        let not_an_entry = object(vec![
            ("entry", JsonValue::Int(1)),
            ("envelopes", JsonValue::Array(vec![])),
        ]);
        assert_eq!(
            validate_log_append(&not_an_entry).err(),
            Some(fail(WireCode::BadEntry, "entry"))
        );
    }
}
