//! The plaintext of a record, and its parsing (ported from
//! `packages/sync-core/src/record-plaintext.ts`; ADR 0003, decision 4). Decryption accepts exactly
//! what encryption writes: the bytes must be UTF-8, the JSON must have the five members of a
//! record, and canonicalising it again must give back the same bytes. That last check refuses a
//! float, a number outside the safe integers, a lone-surrogate escape, extra whitespace, duplicate
//! or unsorted keys, and `-0`.

use serde_json::Value;

use super::errors::{SyncError, SyncErrorCode};
use super::jcs::{JsonObject, JsonValue, MAX_SAFE_INTEGER, canonicalize, number, object};

/// The members of a record's plaintext, in the order JCS sorts them.
const MEMBERS: [&str; 5] = ["device", "fields", "id", "type", "v"];

/// The plaintext of a record after decryption: `{v: 1, type, id, fields, device}`. `fields` maps
/// each field name to its `[value, clock]` pair (ADR 0006); the core does not read inside it.
#[derive(Clone, Debug, PartialEq)]
pub struct RecordPlaintext {
    pub r#type: String,
    pub id: String,
    pub fields: JsonObject,
    pub device: String,
}

impl RecordPlaintext {
    /// The record as its JSON value, with `v` set to 1.
    pub fn to_json(&self) -> JsonValue {
        object(vec![
            ("v", JsonValue::Int(1)),
            ("type", JsonValue::Str(self.r#type.clone())),
            ("id", JsonValue::Str(self.id.clone())),
            ("fields", JsonValue::Object(self.fields.clone())),
            ("device", JsonValue::Str(self.device.clone())),
        ])
    }
}

/// Parses a decrypted record, refusing anything `encryptRecord` could not have written.
///
/// Nesting: serde_json refuses a document nested deeper than 128 levels, where the TypeScript
/// parser accepts about 15,000. A record that deep is refused here as `invalid-plaintext`; the
/// difference is tracked as #1419. The build enables serde_json's `raw_value` feature, so an object
/// key `$serde_json::private::RawValue` is read specially and such a record is refused here too,
/// where TypeScript accepts it. Both differences only ever refuse, and #1419 tracks this one too.
pub fn parse_record(bytes: &[u8]) -> Result<RecordPlaintext, SyncError> {
    let text = std::str::from_utf8(bytes)
        .map_err(|_| invalid_plaintext("the record plaintext is not UTF-8"))?;
    let value: Value = serde_json::from_str(text)
        .map_err(|_| invalid_plaintext("the record plaintext is not JSON"))?;
    let record = record_shape(&value)?;
    match canonicalize(&record.to_json()) {
        Ok(canonical) if canonical == text => Ok(record),
        _ => Err(invalid_plaintext(
            "the record plaintext is not canonical JSON of integers",
        )),
    }
}

fn record_shape(value: &Value) -> Result<RecordPlaintext, SyncError> {
    const SHAPE: &str = "the record plaintext does not have the record's five members";
    let Value::Object(map) = value else {
        return Err(invalid_plaintext(SHAPE));
    };
    if map.len() != MEMBERS.len() || !MEMBERS.iter().all(|name| map.contains_key(*name)) {
        return Err(invalid_plaintext(SHAPE));
    }
    if map.get("v").and_then(Value::as_i64) != Some(1) {
        return Err(invalid_plaintext(SHAPE));
    }
    let text_member = |name: &str| match map.get(name) {
        Some(Value::String(text)) => Ok(text.clone()),
        _ => Err(invalid_plaintext(SHAPE)),
    };
    let fields = match map.get("fields") {
        Some(Value::Object(fields)) => fields
            .iter()
            .map(|(name, value)| (name.clone(), from_serde(value)))
            .collect(),
        _ => return Err(invalid_plaintext(SHAPE)),
    };
    Ok(RecordPlaintext {
        r#type: text_member("type")?,
        id: text_member("id")?,
        fields,
        device: text_member("device")?,
    })
}

/// A parsed JSON value as the canonical form reads it. A number becomes an integer when it is one
/// within the safe range, and a `Float` otherwise, which canonicalisation refuses.
pub(crate) fn from_serde(value: &Value) -> JsonValue {
    match value {
        Value::Null => JsonValue::Null,
        Value::Bool(flag) => JsonValue::Bool(*flag),
        Value::Number(parsed) => match parsed.as_i64() {
            Some(integer) if integer.unsigned_abs() <= MAX_SAFE_INTEGER.unsigned_abs() => {
                JsonValue::Int(integer)
            }
            Some(integer) => JsonValue::Float(integer as f64),
            None => parsed.as_f64().map_or(JsonValue::Float(f64::NAN), number),
        },
        Value::String(text) => JsonValue::Str(text.clone()),
        Value::Array(items) => JsonValue::Array(items.iter().map(from_serde).collect()),
        Value::Object(members) => JsonValue::Object(
            members
                .iter()
                .map(|(name, value)| (name.clone(), from_serde(value)))
                .collect(),
        ),
    }
}

fn invalid_plaintext(message: &str) -> SyncError {
    SyncError::new(SyncErrorCode::InvalidPlaintext, message)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn canonical(fields: &str) -> String {
        format!(r#"{{"device":"dev-1","fields":{fields},"id":"acct-cash","type":"account","v":1}}"#)
    }

    #[test]
    fn accepts_the_canonical_record_json() {
        let text = canonical(r#"{"balance":["1050.00",4],"count":3}"#);
        let record = parse_record(text.as_bytes()).unwrap();
        assert_eq!(record.r#type, "account");
        assert_eq!(record.id, "acct-cash");
        assert_eq!(record.device, "dev-1");
        assert_eq!(record.fields.len(), 2);
        assert_eq!(canonicalize(&record.to_json()).unwrap(), text);
    }

    #[test]
    fn refuses_a_record_missing_a_member_having_an_extra_one_or_the_wrong_types() {
        let missing = r#"{"device":"d","fields":{},"id":"i","type":"t"}"#;
        let extra = r#"{"device":"d","extra":1,"fields":{},"id":"i","type":"t","v":1}"#;
        let wrong_version = r#"{"device":"d","fields":{},"id":"i","type":"t","v":2}"#;
        let number_id = r#"{"device":"d","fields":{},"id":7,"type":"t","v":1}"#;
        let array_fields = r#"{"device":"d","fields":[],"id":"i","type":"t","v":1}"#;
        let not_object = r#"["device"]"#;
        for text in [
            missing,
            extra,
            wrong_version,
            number_id,
            array_fields,
            not_object,
        ] {
            assert_eq!(
                parse_record(text.as_bytes()).unwrap_err().code,
                SyncErrorCode::InvalidPlaintext,
                "{text}"
            );
        }
    }

    #[test]
    fn refuses_a_float_in_any_spelling_anywhere_in_the_record() {
        for spelling in [
            "1.0",
            "1e2",
            "1.5",
            "-0",
            "9007199254740993",
            "18446744073709551615",
        ] {
            let text = canonical(&format!(r#"{{"n":{spelling}}}"#));
            assert_eq!(
                parse_record(text.as_bytes()).unwrap_err().code,
                SyncErrorCode::InvalidPlaintext,
                "{spelling}"
            );
        }
        let nested = canonical(r#"{"x":[1,{"y":2.5}]}"#);
        assert_eq!(
            parse_record(nested.as_bytes()).unwrap_err().code,
            SyncErrorCode::InvalidPlaintext
        );
    }

    #[test]
    fn refuses_text_that_is_valid_json_but_not_the_canonical_form() {
        let unsorted = r#"{"id":"i","device":"d","fields":{},"type":"t","v":1}"#;
        let whitespace = r#"{"device": "d","fields":{},"id":"i","type":"t","v":1}"#;
        let escaped =
            "{\"device\":\"\x5cu0064\",\"fields\":{},\"id\":\"i\",\"type\":\"t\",\"v\":1}";
        let slashed = r#"{"device":"d\/e","fields":{},"id":"i","type":"t","v":1}"#;
        let duplicate = r#"{"device":"d","device":"d","fields":{},"id":"i","type":"t","v":1}"#;
        for text in [unsorted, whitespace, escaped, slashed, duplicate] {
            assert_eq!(
                parse_record(text.as_bytes()).unwrap_err().code,
                SyncErrorCode::InvalidPlaintext,
                "{text}"
            );
        }
    }

    #[test]
    fn refuses_text_that_is_not_json_and_bytes_that_are_not_utf8() {
        assert_eq!(
            parse_record(b"{not json").unwrap_err().code,
            SyncErrorCode::InvalidPlaintext
        );
        assert_eq!(
            parse_record(&[0xff, 0xfe, 0x7b]).unwrap_err().code,
            SyncErrorCode::InvalidPlaintext
        );
        assert_eq!(
            parse_record(&[0xed, 0xa0, 0x80]).unwrap_err().code,
            SyncErrorCode::InvalidPlaintext
        );
    }

    #[test]
    fn refuses_a_document_nested_past_serde_json_s_limit_as_invalid_plaintext() {
        let depth = 200;
        let nested = format!("{}{}", "[".repeat(depth), "]".repeat(depth));
        let text = canonical(&format!(r#"{{"deep":{nested}}}"#));
        assert_eq!(
            parse_record(text.as_bytes()).unwrap_err().code,
            SyncErrorCode::InvalidPlaintext
        );
    }

    #[test]
    fn a_string_with_a_character_above_u_ffff_round_trips() {
        let text = canonical(r#"{"name":"😀"}"#.replace("\\ud83d\\ude00", "😀").as_str());
        let record = parse_record(text.as_bytes()).unwrap();
        assert_eq!(canonicalize(&record.to_json()).unwrap(), text);
    }
}
