//! The shared wire checks (ported from `packages/sync-core/src/wire-fields.ts`; ADR 0002, decision 5).
//! A validator returns the decoded message, or the first problem it found and the field that caused
//! it. Each check reads the JSON value the way TypeScript reads a parsed body: a number is a JavaScript
//! number (`1.0` and `-0` are integers, and an integer above 2^53 - 1 is not a safe integer), and a
//! string's length is its UTF-16 length.

use super::bytes::length_prefixed;
use super::change::Cause;
use super::jcs::{JsText, JsonObject, JsonValue, safe_natural, text_of};

/// Every reason a wire message is refused. The codes are stable and the shared vectors pin them.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WireCode {
    NotAnObject,
    MissingField,
    UnknownField,
    BadField,
    BadEncoding,
    BadLength,
    BadInteger,
    BadCause,
    TooManyChanges,
    TooManyEnvelopes,
    CiphertextTooLarge,
    CiphertextTooShort,
    PushTooLarge,
    OutOfOrder,
    BadLimit,
    BadEntry,
    BadEnvelope,
    DuplicateEnvelope,
    EnvelopesMismatch,
    TooManyInvites,
}

impl WireCode {
    /// The code the shared vectors and the TypeScript port use.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::NotAnObject => "not-an-object",
            Self::MissingField => "missing-field",
            Self::UnknownField => "unknown-field",
            Self::BadField => "bad-field",
            Self::BadEncoding => "bad-encoding",
            Self::BadLength => "bad-length",
            Self::BadInteger => "bad-integer",
            Self::BadCause => "bad-cause",
            Self::TooManyChanges => "too-many-changes",
            Self::TooManyEnvelopes => "too-many-envelopes",
            Self::CiphertextTooLarge => "ciphertext-too-large",
            Self::CiphertextTooShort => "ciphertext-too-short",
            Self::PushTooLarge => "push-too-large",
            Self::OutOfOrder => "out-of-order",
            Self::BadLimit => "bad-limit",
            Self::BadEntry => "bad-entry",
            Self::BadEnvelope => "bad-envelope",
            Self::DuplicateEnvelope => "duplicate-envelope",
            Self::EnvelopesMismatch => "envelopes-mismatch",
            Self::TooManyInvites => "too-many-invites",
        }
    }
}

/// A refused wire message: the code, and the field that caused it. A field name is fixed text in the message.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WireFailure {
    pub code: WireCode,
    pub field: &'static str,
}

/// A validator's answer: the decoded message, or the first problem found.
pub type WireResult<T> = Result<T, WireFailure>;

/// The failure for `code` at `field`.
pub fn fail(code: WireCode, field: &'static str) -> WireFailure {
    WireFailure { code, field }
}

/// The member named `key` of a parsed object, or `None` when it is absent. A repeated key reads as
/// its last value, as `JSON.parse` reads it.
pub fn member<'a>(record: &'a JsonObject, key: &str) -> Option<&'a JsonValue> {
    record
        .iter()
        .rev()
        .find(|(name, _)| name == key)
        .map(|(_, value)| value)
}

/// A JSON object with every required field and no field outside the required and optional lists. A
/// value that is absent or not an object is `not-an-object`.
pub fn record_with<'a>(
    value: Option<&'a JsonValue>,
    required: &[&str],
    optional: &[&str],
    field: &'static str,
) -> WireResult<&'a JsonObject> {
    let Some(JsonValue::Object(record)) = value else {
        return Err(fail(WireCode::NotAnObject, field));
    };
    if !required.iter().all(|key| member(record, key).is_some()) {
        return Err(fail(WireCode::MissingField, field));
    }
    let listed = |key: &str| required.contains(&key) || optional.contains(&key);
    if record.iter().any(|(key, _)| !listed(key.as_str())) {
        return Err(fail(WireCode::UnknownField, field));
    }
    Ok(record)
}

/// A safe, non-negative integer: a JSON number that `Number.isSafeInteger` accepts and that is at least 0.
pub fn integer_of(value: Option<&JsonValue>, field: &'static str) -> WireResult<i64> {
    value
        .and_then(safe_natural)
        .ok_or(fail(WireCode::BadInteger, field))
}

/// A key epoch: an integer that fits a u32 (ADR 0003, decision 3).
pub fn epoch_of(value: Option<&JsonValue>, field: &'static str) -> WireResult<i64> {
    let epoch = integer_of(value, field)?;
    if epoch <= i64::from(u32::MAX) {
        Ok(epoch)
    } else {
        Err(fail(WireCode::BadInteger, field))
    }
}

/// A change's cause: absent, `restore`, or a log entry number that fits a u32 (ADR 0002, decision 5).
pub fn cause_of(value: Option<&JsonValue>) -> WireResult<Option<Cause>> {
    match value {
        None => Ok(None),
        Some(JsonValue::Str(word)) if word == "restore" => Ok(Some(Cause::Restore)),
        Some(value) => safe_natural(value)
            .filter(|entry| *entry <= i64::from(u32::MAX))
            .map(|entry| Some(Cause::Entry(entry)))
            .ok_or(fail(WireCode::BadCause, "cause")),
    }
}

/// Whether a text has a UTF-8 form short enough for a u16 length prefix (ADR 0003, decision 3). A lone
/// surrogate has no UTF-8 form, so it is not prefixable.
pub fn length_prefixable(text: JsText<'_>) -> bool {
    text.as_str()
        .is_some_and(|text| length_prefixed(text).is_ok())
}

/// An account id held as text, which a caller has already read (`isAccountId` for a string): a non-empty
/// text with a length-prefixed form. The format is otherwise open (ADR 0003, decision 3).
pub fn is_account_id(text: &str) -> bool {
    !text.is_empty() && length_prefixed(text).is_ok()
}

/// The name of an account (an author or an envelope's recipient): a non-empty text with a prefixable
/// UTF-8 form, or `None` for anything else.
pub fn account_text(value: Option<&JsonValue>) -> Option<String> {
    let text = value.and_then(text_of)?;
    match text.as_str() {
        Some(account) if !account.is_empty() && length_prefixable(text) => Some(account.to_owned()),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::super::jcs::object;
    use super::*;

    #[test]
    fn a_safe_natural_is_read_the_way_javascript_reads_it() {
        let accepted = |value: JsonValue| integer_of(Some(&value), "seq");
        assert_eq!(accepted(JsonValue::Int(0)), Ok(0));
        // JSON `-0` reads as 0, and `1.0` and `1e2` are integers.
        assert_eq!(accepted(JsonValue::Float(-0.0)), Ok(0));
        assert_eq!(accepted(JsonValue::Float(1.0)), Ok(1));
        assert_eq!(accepted(JsonValue::Float(1e2)), Ok(100));
        assert_eq!(
            accepted(JsonValue::Int(9_007_199_254_740_991)),
            Ok(9_007_199_254_740_991)
        );
        for refused in [
            JsonValue::Int(9_007_199_254_740_992),
            JsonValue::Float(9_007_199_254_740_993.0),
            JsonValue::Float(1.5),
            JsonValue::Int(-1),
            JsonValue::Str("1".to_string()),
            JsonValue::Null,
        ] {
            assert_eq!(
                accepted(refused.clone()),
                Err(fail(WireCode::BadInteger, "seq")),
                "{refused:?}"
            );
        }
        assert_eq!(
            integer_of(None, "seq"),
            Err(fail(WireCode::BadInteger, "seq"))
        );
    }

    #[test]
    fn an_epoch_must_fit_a_u32() {
        assert_eq!(
            epoch_of(Some(&JsonValue::Int(4_294_967_295)), "epoch"),
            Ok(4_294_967_295)
        );
        assert_eq!(
            epoch_of(Some(&JsonValue::Int(4_294_967_296)), "epoch"),
            Err(fail(WireCode::BadInteger, "epoch"))
        );
    }

    #[test]
    fn a_cause_is_absent_restore_or_a_u32_entry_number() {
        assert_eq!(cause_of(None), Ok(None));
        assert_eq!(
            cause_of(Some(&JsonValue::Str("restore".to_string()))),
            Ok(Some(Cause::Restore))
        );
        assert_eq!(
            cause_of(Some(&JsonValue::Float(7.0))),
            Ok(Some(Cause::Entry(7)))
        );
        assert_eq!(
            cause_of(Some(&JsonValue::Int(4_294_967_295))),
            Ok(Some(Cause::Entry(4_294_967_295)))
        );
        for refused in [
            JsonValue::Null,
            JsonValue::Int(4_294_967_296),
            JsonValue::Str("Restore".to_string()),
            JsonValue::Str("7".to_string()),
            JsonValue::Int(-1),
            JsonValue::Float(1.5),
        ] {
            assert_eq!(
                cause_of(Some(&refused)),
                Err(fail(WireCode::BadCause, "cause")),
                "{refused:?}"
            );
        }
    }

    #[test]
    fn a_record_has_every_required_field_and_no_other() {
        let record = object(vec![("a", JsonValue::Int(1)), ("b", JsonValue::Int(2))]);
        assert!(record_with(Some(&record), &["a", "b"], &[], "body").is_ok());
        assert!(record_with(Some(&record), &["a", "b"], &["c"], "body").is_ok());
        assert_eq!(
            record_with(Some(&record), &["a"], &[], "body").err(),
            Some(fail(WireCode::UnknownField, "body"))
        );
        assert_eq!(
            record_with(Some(&record), &["a", "b", "c"], &[], "body").err(),
            Some(fail(WireCode::MissingField, "body"))
        );
        for not_a_record in [JsonValue::Array(vec![]), JsonValue::Null, JsonValue::Int(1)] {
            assert_eq!(
                record_with(Some(&not_a_record), &[], &[], "body").err(),
                Some(fail(WireCode::NotAnObject, "body"))
            );
        }
        assert_eq!(
            record_with(None, &[], &[], "body").err(),
            Some(fail(WireCode::NotAnObject, "body"))
        );
    }

    #[test]
    fn an_account_is_a_non_empty_text_with_a_prefixable_form() {
        assert_eq!(
            account_text(Some(&JsonValue::Str("amy".to_string()))),
            Some("amy".to_string())
        );
        assert_eq!(
            account_text(Some(&JsonValue::Str("a".repeat(65_535)))),
            Some("a".repeat(65_535))
        );
        assert_eq!(account_text(Some(&JsonValue::Str(String::new()))), None);
        assert_eq!(
            account_text(Some(&JsonValue::Str("a".repeat(65_536)))),
            None
        );
        assert_eq!(
            account_text(Some(&JsonValue::IllFormed(vec![0xd800]))),
            None
        );
        assert_eq!(account_text(Some(&JsonValue::Int(1))), None);
    }

    #[test]
    fn a_lone_surrogate_is_not_length_prefixable() {
        assert!(!length_prefixable(JsText::IllFormed(&[0xd800])));
        assert!(length_prefixable(JsText::Text("amy")));
    }
}
