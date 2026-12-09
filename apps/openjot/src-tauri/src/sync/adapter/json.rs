//! The one reader for JSON from a relay (`docs/sync-adapter.md`, "The JSON reader"). Every relay body is read here,
//! into the core's [`JsonValue`], as JavaScript's `JSON.parse` reads the same bytes: a number is an `f64`, a whole
//! number within ±(2^53 − 1) is an `Int`, any other number is a `Float` that the core refuses later, and a repeated key
//! keeps the last value. The reader never builds a `serde_json::Value`, so no key it reads can steer one.

use std::collections::HashMap;
use std::fmt;

use serde::Deserializer;
use serde::de::{self, DeserializeSeed, MapAccess, SeqAccess, Visitor};

use crate::sync::core::jcs::{JsonValue, MAX_SAFE_INTEGER};

/// The most bytes a relay body may hold, 8 MiB.
pub const MAX_BODY_BYTES: usize = 8 * 1024 * 1024;
/// The deepest a body may nest arrays and objects: the engine's `MAX_VALUE_DEPTH`. A container at depth 65 is refused,
/// even an empty one.
pub const MAX_DEPTH: usize = 64;
/// The key serde_json's `raw_value` feature uses for a raw JSON value. A relay body never has a reason to carry it.
const RAW_VALUE_KEY: &str = "$serde_json::private::RawValue";
/// The fixed code a body that cannot be read gives. It carries no part of the body.
const BAD_BODY: &str = "relay-bad-reply";

/// Reads one relay body. Invalid UTF-8, a lone surrogate (serde_json cannot read one), a trailing character, a body
/// over [`MAX_BODY_BYTES`] and a nesting deeper than [`MAX_DEPTH`] are all refused with `relay-bad-reply`.
pub fn read_relay_json(bytes: &[u8]) -> Result<JsonValue, &'static str> {
    if bytes.len() > MAX_BODY_BYTES {
        return Err(BAD_BODY);
    }
    let text = std::str::from_utf8(bytes).map_err(|_| BAD_BODY)?;
    let mut de = serde_json::Deserializer::from_str(text);
    let value = Seed { depth: 0 }
        .deserialize(&mut de)
        .map_err(|_| BAD_BODY)?;
    de.end().map_err(|_| BAD_BODY)?;
    Ok(value)
}

/// A number as JavaScript keeps it. A whole number within ±(2^53 − 1) is an integer; anything else is a float.
fn number(value: f64) -> JsonValue {
    if value.is_finite() && value.fract() == 0.0 && value.abs() <= MAX_SAFE_INTEGER as f64 {
        JsonValue::Int(value as i64)
    } else {
        JsonValue::Float(value)
    }
}

/// Reads one value nested `depth` containers deep, so the top of a body is depth 0.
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

    // serde_json reads an integer as an i64 or u64 and rounds it to an f64 the way JavaScript rounds the same text.
    // A negative zero reads as zero: serde_json does not keep its sign.
    fn visit_i64<E: de::Error>(self, value: i64) -> Result<JsonValue, E> {
        Ok(number(value as f64))
    }

    fn visit_u64<E: de::Error>(self, value: u64) -> Result<JsonValue, E> {
        Ok(number(value as f64))
    }

    fn visit_f64<E: de::Error>(self, value: f64) -> Result<JsonValue, E> {
        Ok(number(value))
    }

    fn visit_str<E: de::Error>(self, value: &str) -> Result<JsonValue, E> {
        Ok(JsonValue::Str(value.to_string()))
    }

    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<JsonValue, A::Error> {
        if self.depth >= MAX_DEPTH {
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
        if self.depth >= MAX_DEPTH {
            return Err(de::Error::custom("nested too deep"));
        }
        // A key keeps the place of its first occurrence and the value of its last, as a JavaScript object does.
        let mut members: Vec<(String, JsonValue)> = Vec::new();
        let mut at: HashMap<String, usize> = HashMap::new();
        while let Some(key) = map.next_key::<String>()? {
            if key == RAW_VALUE_KEY {
                return Err(de::Error::custom("a reserved key"));
            }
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

    fn nested(depth: usize) -> Vec<u8> {
        let mut text = "[".repeat(depth);
        text.push_str(&"]".repeat(depth));
        text.into_bytes()
    }

    #[test]
    fn depth_64_is_read_and_65_is_refused() {
        assert!(read_relay_json(&nested(64)).is_ok());
        assert_eq!(read_relay_json(&nested(65)), Err("relay-bad-reply"));
        // An empty container at depth 65 is refused too, as the engine's depth rule has it.
        let mut object_at_65 = "[".repeat(64);
        object_at_65.push_str("{}");
        object_at_65.push_str(&"]".repeat(64));
        assert_eq!(
            read_relay_json(object_at_65.as_bytes()),
            Err("relay-bad-reply")
        );
    }

    #[test]
    fn the_raw_value_key_is_refused() {
        let body = br#"{"$serde_json::private::RawValue":"1"}"#;
        assert_eq!(read_relay_json(body), Err("relay-bad-reply"));
        let nested_key = br#"{"a":{"$serde_json::private::RawValue":"1"}}"#;
        assert_eq!(read_relay_json(nested_key), Err("relay-bad-reply"));
    }

    #[test]
    fn with_repeated_keys_the_last_one_wins() {
        let value = read_relay_json(br#"{"a":1,"b":2,"a":3}"#).unwrap();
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
            read_relay_json(b"9007199254740993").unwrap(),
            JsonValue::Float(9007199254740992.0),
            "one past the safe range rounds to 2^53 and is not an integer"
        );
        assert_eq!(read_relay_json(b"1.5").unwrap(), JsonValue::Float(1.5));
        assert_eq!(
            read_relay_json(b"9007199254740991").unwrap(),
            JsonValue::Int(9007199254740991)
        );
        assert_eq!(read_relay_json(b"-7").unwrap(), JsonValue::Int(-7));
        assert_eq!(read_relay_json(b"2e3").unwrap(), JsonValue::Int(2000));
    }

    #[test]
    fn a_body_of_8_mib_is_read_and_8_mib_plus_1_byte_is_refused() {
        let mut body = b"\"".to_vec();
        body.extend(std::iter::repeat_n(b'a', MAX_BODY_BYTES - 2));
        body.push(b'"');
        assert_eq!(body.len(), MAX_BODY_BYTES);
        assert_eq!(
            read_relay_json(&body),
            Ok(JsonValue::Str("a".repeat(MAX_BODY_BYTES - 2)))
        );
        body.insert(body.len() - 1, b'a');
        assert_eq!(body.len(), MAX_BODY_BYTES + 1);
        assert_eq!(read_relay_json(&body), Err("relay-bad-reply"));
    }

    #[test]
    fn a_lone_surrogate_refuses_the_whole_body() {
        assert_eq!(
            read_relay_json(br#"{"a":"\ud800"}"#),
            Err("relay-bad-reply")
        );
    }

    #[test]
    fn invalid_utf8_and_trailing_text_are_refused() {
        assert_eq!(read_relay_json(&[b'"', 0xff, b'"']), Err("relay-bad-reply"));
        assert_eq!(read_relay_json(b"1 2"), Err("relay-bad-reply"));
        assert_eq!(read_relay_json(b""), Err("relay-bad-reply"));
    }

    #[test]
    fn null_bool_and_nested_values_read_as_the_core_holds_them() {
        assert_eq!(
            read_relay_json(br#"{"ok":true,"none":null,"list":[1,"x"]}"#).unwrap(),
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
    fn number_edges_read_as_javascript_reads_them() {
        // Negative zero is zero, and the safe range's ends are integers.
        assert_eq!(read_relay_json(b"-0").unwrap(), JsonValue::Int(0));
        assert_eq!(
            read_relay_json(b"-9007199254740991").unwrap(),
            JsonValue::Int(-9007199254740991)
        );
        // 2^53 is past the safe range, and so is an unsigned integer past it: both are floats.
        assert_eq!(
            read_relay_json(b"9007199254740992").unwrap(),
            JsonValue::Float(9007199254740992.0)
        );
        assert_eq!(
            read_relay_json(b"18446744073709551615").unwrap(),
            JsonValue::Float(18446744073709551616.0)
        );
    }

    #[test]
    fn a_non_string_key_and_other_non_json_are_refused() {
        let bodies: [&[u8]; 6] = [b"{1:2}", b"[1,]", b"{\"a\":1,}", b"NaN", b"01", b"{'a':1}"];
        for body in bodies {
            assert_eq!(
                read_relay_json(body),
                Err("relay-bad-reply"),
                "{}",
                String::from_utf8_lossy(body)
            );
        }
    }
}
