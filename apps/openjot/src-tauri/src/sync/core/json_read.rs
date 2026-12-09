//! The one JSON reading rule (ADR 0011, decision 1), which every relay body and every record plaintext is read under.
//! `readJson` in `packages/sync-core/src/json-read.ts` implements the same rule, and the `json-read` vectors in
//! `packages/sync-core/vectors/json.json` replay it on both sides.
//!
//! A text that breaks a rule is refused as a whole with `InvalidInput`:
//! - a repeated member name keeps its last value, at the place of its first occurrence, as `JSON.parse` does;
//! - a number reads as the nearest double, so `-0` reads as `0`; a whole number within ±(2^53 − 1) is an integer and
//!   any other number a `Float`, which the core refuses later; a number too large for a double is refused;
//! - arrays and objects nest at most [`MAX_JSON_DEPTH`] levels, the outermost being level 1, and a container past that
//!   is refused even when it is empty;
//! - a string or a member name with a lone surrogate is refused, because serde_json refuses the escape;
//! - no member name is reserved: `$serde_json::private::RawValue` is an ordinary one, because this reader never builds
//!   a `serde_json::Value`.

use std::collections::HashMap;
use std::fmt;

use serde::Deserializer;
use serde::de::{self, DeserializeSeed, MapAccess, SeqAccess, Visitor};

use super::errors::{SyncError, SyncErrorCode};
use super::jcs::{JsonValue, MAX_JSON_DEPTH, number};

/// Reads one JSON text under the reading rule. Every refusal is `InvalidInput`, and the message never repeats the text.
pub fn read_json(text: &str) -> Result<JsonValue, SyncError> {
    let refused = || {
        SyncError::new(
            SyncErrorCode::InvalidInput,
            "the text is not JSON the reading rule accepts",
        )
    };
    let mut de = serde_json::Deserializer::from_str(text);
    let value = Seed { depth: 0 }
        .deserialize(&mut de)
        .map_err(|_| refused())?;
    de.end().map_err(|_| refused())?;
    Ok(value)
}

/// Reads one value nested `depth` containers deep, so the top of a text is depth 0.
struct Seed {
    depth: usize,
}

impl<'de> DeserializeSeed<'de> for Seed {
    type Value = JsonValue;

    fn deserialize<D: Deserializer<'de>>(self, deserializer: D) -> Result<JsonValue, D::Error> {
        deserializer.deserialize_any(Node { depth: self.depth })
    }
}

struct Node {
    depth: usize,
}

impl<'de> Visitor<'de> for Node {
    type Value = JsonValue;

    fn expecting(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        formatter.write_str("a JSON value")
    }

    fn visit_unit<E: de::Error>(self) -> Result<JsonValue, E> {
        Ok(JsonValue::Null)
    }

    fn visit_none<E: de::Error>(self) -> Result<JsonValue, E> {
        Ok(JsonValue::Null)
    }

    fn visit_bool<E: de::Error>(self, value: bool) -> Result<JsonValue, E> {
        Ok(JsonValue::Bool(value))
    }

    // serde_json reads an integer as an i64 or a u64, and the cast to f64 rounds it the way JavaScript rounds the same
    // text. A `-0` reads as an integer zero, so its sign is already gone.
    fn visit_i64<E: de::Error>(self, value: i64) -> Result<JsonValue, E> {
        Ok(number(value as f64))
    }

    fn visit_u64<E: de::Error>(self, value: u64) -> Result<JsonValue, E> {
        Ok(number(value as f64))
    }

    fn visit_f64<E: de::Error>(self, value: f64) -> Result<JsonValue, E> {
        if !value.is_finite() {
            return Err(E::custom("a number too large for a double"));
        }
        Ok(number(value))
    }

    fn visit_str<E: de::Error>(self, value: &str) -> Result<JsonValue, E> {
        Ok(JsonValue::Str(value.to_string()))
    }

    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<JsonValue, A::Error> {
        if self.depth >= MAX_JSON_DEPTH {
            return Err(de::Error::custom("nested too deep"));
        }
        let mut items = Vec::new();
        while let Some(item) = seq.next_element_seed(Seed {
            depth: self.depth + 1,
        })? {
            items.push(item);
        }
        Ok(JsonValue::Array(items))
    }

    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<JsonValue, A::Error> {
        if self.depth >= MAX_JSON_DEPTH {
            return Err(de::Error::custom("nested too deep"));
        }
        // A key keeps the place of its first occurrence and the value of its last, as a JavaScript object does.
        let mut members: Vec<(String, JsonValue)> = Vec::new();
        let mut at: HashMap<String, usize> = HashMap::new();
        while let Some(key) = map.next_key::<String>()? {
            let value = map.next_value_seed(Seed {
                depth: self.depth + 1,
            })?;
            match at.get(&key) {
                Some(&index) => members[index].1 = value,
                None => {
                    at.insert(key.clone(), members.len());
                    members.push((key, value));
                }
            }
        }
        Ok(JsonValue::Object(members))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn nested(depth: usize) -> String {
        format!("{}{}", "[".repeat(depth), "]".repeat(depth))
    }

    fn refused(text: &str) -> SyncErrorCode {
        read_json(text).unwrap_err().code
    }

    #[test]
    fn depth_64_is_read_and_65_is_refused_even_when_empty() {
        assert!(read_json(&nested(64)).is_ok());
        assert_eq!(refused(&nested(65)), SyncErrorCode::InvalidInput);
        let object_at_65 = format!("{}{}{}", "[".repeat(64), "{}", "]".repeat(64));
        assert_eq!(refused(&object_at_65), SyncErrorCode::InvalidInput);
    }

    #[test]
    fn sixty_four_levels_of_objects_and_arrays_together_are_read() {
        let mut text = String::new();
        let mut close = String::new();
        for level in 1..=64 {
            if level % 2 == 1 {
                text.push('[');
                close.insert(0, ']');
            } else {
                text.push_str(r#"{"a":"#);
                close.insert(0, '}');
            }
        }
        text.push('1');
        text.push_str(&close);
        assert!(read_json(&text).is_ok());
        text.insert_str(0, "[");
        text.push(']');
        assert_eq!(refused(&text), SyncErrorCode::InvalidInput);
    }

    #[test]
    fn the_raw_value_key_is_an_ordinary_name() {
        let body = r#"{"$serde_json::private::RawValue":"1"}"#;
        assert_eq!(
            read_json(body).unwrap(),
            JsonValue::Object(vec![(
                "$serde_json::private::RawValue".to_string(),
                JsonValue::Str("1".to_string()),
            )])
        );
        assert!(read_json(r#"{"a":{"$serde_json::private::RawValue":"1"}}"#).is_ok());
    }

    #[test]
    fn with_repeated_keys_the_last_one_wins_at_the_first_place() {
        let value = read_json(r#"{"a":1,"b":2,"a":3}"#).unwrap();
        assert_eq!(
            value,
            JsonValue::Object(vec![
                ("a".to_string(), JsonValue::Int(3)),
                ("b".to_string(), JsonValue::Int(2)),
            ])
        );
    }

    #[test]
    fn numbers_read_as_javascript_reads_them() {
        assert_eq!(
            read_json("9007199254740993").unwrap(),
            JsonValue::Float(9007199254740992.0),
            "one past the safe range rounds to 2^53 and is not an integer"
        );
        assert_eq!(read_json("1.5").unwrap(), JsonValue::Float(1.5));
        assert_eq!(
            read_json("9007199254740991").unwrap(),
            JsonValue::Int(9007199254740991)
        );
        assert_eq!(read_json("-7").unwrap(), JsonValue::Int(-7));
        assert_eq!(read_json("2e3").unwrap(), JsonValue::Int(2000));
        assert_eq!(read_json("1e2").unwrap(), JsonValue::Int(100));
    }

    #[test]
    fn negative_zero_reads_as_zero_in_every_spelling() {
        assert_eq!(read_json("-0").unwrap(), JsonValue::Int(0));
        assert_eq!(read_json("-0.0").unwrap(), JsonValue::Int(0));
        assert_eq!(
            read_json("[-0,-0.0,-0e5]").unwrap(),
            JsonValue::Array(vec![JsonValue::Int(0); 3])
        );
    }

    #[test]
    fn a_number_too_large_for_a_double_is_refused() {
        assert_eq!(refused("1e400"), SyncErrorCode::InvalidInput);
        assert_eq!(refused("-1e400"), SyncErrorCode::InvalidInput);
        assert_eq!(
            refused(&format!("1{}", "0".repeat(399))),
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn a_lone_surrogate_refuses_the_whole_text() {
        assert_eq!(refused(r#"{"a":"\ud800"}"#), SyncErrorCode::InvalidInput);
        assert_eq!(refused(r#"{"\udc00":1}"#), SyncErrorCode::InvalidInput);
    }

    #[test]
    fn a_surrogate_pair_reads_as_one_character() {
        assert_eq!(
            read_json(r#""😀""#).unwrap(),
            JsonValue::Str("\u{1f600}".to_string())
        );
    }

    #[test]
    fn trailing_text_and_empty_text_are_refused() {
        assert_eq!(refused("1 2"), SyncErrorCode::InvalidInput);
        assert_eq!(refused(""), SyncErrorCode::InvalidInput);
        assert_eq!(refused("\u{feff}1"), SyncErrorCode::InvalidInput);
    }

    #[test]
    fn null_bool_and_nested_values_read_as_the_core_holds_them() {
        assert_eq!(
            read_json(r#"{"ok":true,"none":null,"list":[1,"x"]}"#).unwrap(),
            JsonValue::Object(vec![
                ("ok".to_string(), JsonValue::Bool(true)),
                ("none".to_string(), JsonValue::Null),
                (
                    "list".to_string(),
                    JsonValue::Array(vec![JsonValue::Int(1), JsonValue::Str("x".to_string())]),
                ),
            ])
        );
    }

    #[test]
    fn a_non_string_key_and_other_non_json_are_refused() {
        let texts: [&str; 6] = ["{1:2}", "[1,]", r#"{"a":1,}"#, "NaN", "01", "{'a':1}"];
        for text in texts {
            assert_eq!(refused(text), SyncErrorCode::InvalidInput, "{text}");
        }
    }
}
