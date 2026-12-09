//! The plaintext of a record, and its parsing (ported from
//! `packages/sync-core/src/record-plaintext.ts`; ADR 0003, decision 4). Decryption accepts exactly
//! what encryption writes: the bytes must be UTF-8, the JSON must have the five members of a
//! record, and canonicalising it again must give back the same bytes. That last check refuses a
//! float, a number outside the safe integers, a lone-surrogate escape, extra whitespace, duplicate
//! or unsorted keys, and `-0`.

use serde_json::Value;

use super::errors::{SyncError, SyncErrorCode};
use super::jcs::{JsonObject, JsonValue, MAX_SAFE_INTEGER, canonicalize, number, object};
use super::json_read::read_json;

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

/// Parses a decrypted record, refusing anything `encryptRecord` could not have written (ADR 0003, decision 4).
///
/// The text is read under the one JSON reading rule (ADR 0011, decision 1). A text that rule refuses, such as one
/// nested past 64 levels, is `invalid-plaintext` here too (decision 3). Canonicalising the record must then give back
/// the same bytes, which refuses a float, a number outside the safe integers, `-0`, a repeated member name, extra
/// whitespace and unsorted keys.
pub fn parse_record(bytes: &[u8]) -> Result<RecordPlaintext, SyncError> {
    let text = std::str::from_utf8(bytes)
        .map_err(|_| invalid_plaintext("the record plaintext is not UTF-8"))?;
    let value = read_json(text).map_err(|_| {
        invalid_plaintext("the record plaintext is not JSON the reading rule accepts")
    })?;
    let record = record_shape(&value)?;
    match canonicalize(&record.to_json()) {
        Ok(canonical) if canonical == text => Ok(record),
        _ => Err(invalid_plaintext(
            "the record plaintext is not canonical JSON of integers",
        )),
    }
}

fn record_shape(value: &JsonValue) -> Result<RecordPlaintext, SyncError> {
    const SHAPE: &str = "the record plaintext does not have the record's five members";
    let JsonValue::Object(members) = value else {
        return Err(invalid_plaintext(SHAPE));
    };
    if members.len() != MEMBERS.len() || !MEMBERS.iter().all(|name| value.get(name).is_some()) {
        return Err(invalid_plaintext(SHAPE));
    }
    if value.get("v") != Some(&JsonValue::Int(1)) {
        return Err(invalid_plaintext(SHAPE));
    }
    let text_member = |name: &str| match value.get(name) {
        Some(JsonValue::Str(text)) => Ok(text.clone()),
        _ => Err(invalid_plaintext(SHAPE)),
    };
    let fields = match value.get("fields") {
        Some(JsonValue::Object(fields)) => fields.clone(),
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
    fn refuses_a_document_nested_past_the_reading_limit_as_invalid_plaintext() {
        let depth = 200;
        let nested = format!("{}{}", "[".repeat(depth), "]".repeat(depth));
        let text = canonical(&format!(r#"{{"deep":{nested}}}"#));
        assert_eq!(
            parse_record(text.as_bytes()).unwrap_err().code,
            SyncErrorCode::InvalidPlaintext
        );
    }

    #[test]
    fn accepts_a_field_value_nested_61_levels_and_the_raw_value_member_name() {
        let nested = format!("{}{}", "[".repeat(61), "]".repeat(61));
        let deep = canonical(&format!(r#"{{"deep":[{nested},1]}}"#));
        assert!(parse_record(deep.as_bytes()).is_ok());
        let raw = canonical(r#"{"note":[{"$serde_json::private::RawValue":"x"},1]}"#);
        assert!(parse_record(raw.as_bytes()).is_ok());
    }

    #[test]
    fn refuses_a_field_value_nested_62_levels_as_invalid_plaintext() {
        let nested = format!("{}{}", "[".repeat(62), "]".repeat(62));
        let deep = canonical(&format!(r#"{{"deep":[{nested},1]}}"#));
        assert_eq!(
            parse_record(deep.as_bytes()).unwrap_err().code,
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
