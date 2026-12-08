//! The deletion body (ported from `packages/sync-core/src/wire-deletion.ts`): `DELETE /v1/spaces/{id}`
//! carries `{notice}`, whose three fields are lowercase hex of their lengths.

use super::change::LOG_HEAD_BYTES;
use super::deletion::DeletionNotice;
use super::jcs::{JsonValue, text_of};
use super::log_entry::hex_text_of_length;
use super::record::SPACE_ID_BYTES;
use super::suite::ED25519_SIGNATURE_BYTES;
use super::wire_fields::{WireCode, WireResult, fail, member, record_with};

/// Checks a `DELETE /v1/spaces/{id}` body: `{notice}`, with the notice's three fields as lowercase hex
/// of their lengths. It returns the notice.
pub fn validate_deletion(input: &JsonValue) -> WireResult<DeletionNotice> {
    let body = record_with(Some(input), &["notice"], &[], "deletion")?;
    notice_of(member(body, "notice"))
}

fn notice_of(value: Option<&JsonValue>) -> WireResult<DeletionNotice> {
    let record = record_with(value, &["space_id", "log_head", "signature"], &[], "notice")?;
    Ok(DeletionNotice {
        space_id: hex_field(member(record, "space_id"), SPACE_ID_BYTES, "space_id")?,
        log_head: hex_field(member(record, "log_head"), LOG_HEAD_BYTES, "log_head")?,
        signature: hex_field(
            member(record, "signature"),
            ED25519_SIGNATURE_BYTES,
            "signature",
        )?,
    })
}

/// Text of exactly twice `length` characters that decodes as lowercase hex of `length` bytes.
fn hex_field(value: Option<&JsonValue>, length: usize, field: &'static str) -> WireResult<String> {
    let text = value
        .and_then(text_of)
        .ok_or(fail(WireCode::BadField, field))?;
    if text.utf16_len() != length * 2 {
        return Err(fail(WireCode::BadLength, field));
    }
    match text.as_str() {
        Some(hex) if hex_text_of_length(text, length).is_some() => Ok(hex.to_owned()),
        _ => Err(fail(WireCode::BadEncoding, field)),
    }
}

#[cfg(test)]
mod tests {
    use super::super::jcs::object;
    use super::*;

    fn notice(space_id: JsonValue, log_head: JsonValue, signature: JsonValue) -> JsonValue {
        object(vec![
            ("space_id", space_id),
            ("log_head", log_head),
            ("signature", signature),
        ])
    }

    fn valid_notice() -> JsonValue {
        notice(
            JsonValue::Str("11".repeat(16)),
            JsonValue::Str("22".repeat(32)),
            JsonValue::Str("33".repeat(64)),
        )
    }

    fn body(notice: JsonValue) -> JsonValue {
        object(vec![("notice", notice)])
    }

    #[test]
    fn a_notice_of_lowercase_hex_of_the_right_lengths_is_accepted() {
        let accepted = validate_deletion(&body(valid_notice())).unwrap();
        assert_eq!(accepted.space_id, "11".repeat(16));
        assert_eq!(accepted.log_head, "22".repeat(32));
        assert_eq!(accepted.signature, "33".repeat(64));
    }

    #[test]
    fn each_field_is_refused_by_its_own_code() {
        let upper = notice(
            JsonValue::Str("AA".repeat(16)),
            JsonValue::Str("22".repeat(32)),
            JsonValue::Str("33".repeat(64)),
        );
        assert_eq!(
            validate_deletion(&body(upper)).err(),
            Some(fail(WireCode::BadEncoding, "space_id"))
        );
        let short = notice(
            JsonValue::Str("11".repeat(16)),
            JsonValue::Str("22".repeat(31)),
            JsonValue::Str("33".repeat(64)),
        );
        assert_eq!(
            validate_deletion(&body(short)).err(),
            Some(fail(WireCode::BadLength, "log_head"))
        );
        let number = notice(
            JsonValue::Str("11".repeat(16)),
            JsonValue::Str("22".repeat(32)),
            JsonValue::Int(1),
        );
        assert_eq!(
            validate_deletion(&body(number)).err(),
            Some(fail(WireCode::BadField, "signature"))
        );
    }

    #[test]
    fn the_body_and_the_notice_have_exactly_their_fields() {
        let extra = object(vec![("notice", valid_notice()), ("extra", JsonValue::Null)]);
        assert_eq!(
            validate_deletion(&extra).err(),
            Some(fail(WireCode::UnknownField, "deletion"))
        );
        assert_eq!(
            validate_deletion(&body(JsonValue::Str("x".to_string()))).err(),
            Some(fail(WireCode::NotAnObject, "notice"))
        );
        let missing_signature = body(object(vec![
            ("space_id", JsonValue::Str("11".repeat(16))),
            ("log_head", JsonValue::Str("22".repeat(32))),
        ]));
        assert_eq!(
            validate_deletion(&missing_signature).err(),
            Some(fail(WireCode::MissingField, "notice"))
        );
    }
}
