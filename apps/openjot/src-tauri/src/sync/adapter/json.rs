//! The relay's reader (`docs/sync-adapter.md`, "The JSON reader"). A relay body is read here: the size limit and the UTF-8
//! check are the client's own, and the text is then read under the one JSON reading rule of ADR 0011, which lives in
//! `core/json_read.rs`. Every refusal is `relay-bad-reply`, a fixed code that carries no part of the body.

use crate::sync::core::json_read::read_json;
use crate::sync::core::jcs::JsonValue;

/// The most bytes a relay body may hold, 8 MiB. A client limit, outside the reading rule (ADR 0011, decision 1).
pub const MAX_BODY_BYTES: usize = 8 * 1024 * 1024;
/// The fixed code a body that cannot be read gives. It carries no part of the body.
const BAD_BODY: &str = "relay-bad-reply";

/// Reads one relay body. A body over [`MAX_BODY_BYTES`], invalid UTF-8, and any text the reading rule refuses are all
/// refused with `relay-bad-reply`.
pub fn read_relay_json(bytes: &[u8]) -> Result<JsonValue, &'static str> {
    if bytes.len() > MAX_BODY_BYTES {
        return Err(BAD_BODY);
    }
    let text = std::str::from_utf8(bytes).map_err(|_| BAD_BODY)?;
    read_json(text).map_err(|_| BAD_BODY)
}

#[cfg(test)]
mod tests {
    use super::*;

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
    fn invalid_utf8_is_refused() {
        assert_eq!(read_relay_json(&[b'"', 0xff, b'"']), Err("relay-bad-reply"));
    }

    #[test]
    fn a_body_the_reading_rule_refuses_is_relay_bad_reply() {
        let nested_65 = format!("{}{}", "[".repeat(65), "]".repeat(65));
        assert_eq!(read_relay_json(nested_65.as_bytes()), Err("relay-bad-reply"));
        assert_eq!(
            read_relay_json(br#"{"a":"\ud800"}"#),
            Err("relay-bad-reply")
        );
        assert_eq!(read_relay_json(b"1 2"), Err("relay-bad-reply"));
    }

    #[test]
    fn a_repeated_key_in_a_body_keeps_its_last_value() {
        assert_eq!(
            read_relay_json(br#"{"a":1,"a":2}"#).unwrap(),
            JsonValue::Object(vec![("a".to_string(), JsonValue::Int(2))])
        );
    }
}
