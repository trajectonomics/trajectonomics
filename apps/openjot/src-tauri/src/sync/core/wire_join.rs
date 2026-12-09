//! A join request as the wire carries it (ported from `packages/sync-core/src/wire-join.ts`; ADR 0010,
//! decision 3): the invitee's account, public keys, MAC and sealed card, each in its wire form. A
//! validator returns the request or the first field it refuses, and it never panics on a hostile body.

use super::base64url::from_base64url;
use super::jcs::{JsonObject, JsonValue, text_of};
use super::log_state::PublicKeys;
use super::suite::SUITE_1;
use super::wire_bytes::{base64url_chars, bytes_of};
use super::wire_fields::{WireCode, WireResult, fail, member, record_with};
use super::wire_invite_fields::{INVITE_CARD_BYTES, account_field, hex_field};
use super::wire_limits::WIRE_LIMITS;

/// A join request: the invitee's account, its public keys, the MAC over the binding and the sealed card.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct JoinRequest {
    pub account_id: String,
    pub public_keys: PublicKeys,
    pub mac: String,
    pub card: String,
}

/// A join request as a listing shows it, with the time the relay received it (`PendingRequest`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PendingRequest {
    pub request: JoinRequest,
    pub received_at: i64,
}

/// The four fields of a join request (`JOIN_REQUEST_KEYS`).
pub const JOIN_REQUEST_KEYS: [&str; 4] = ["account_id", "public_keys", "mac", "card"];

/// The four fields of a join request and the time it was received, as a listing carries them.
pub const PENDING_REQUEST_KEYS: [&str; 5] =
    ["account_id", "public_keys", "mac", "card", "received_at"];

/// Checks a join request: exactly `account_id`, `public_keys`, `mac` and `card`, each in its wire form
/// (`validateJoinRequest`).
pub fn validate_join_request(body: Option<&JsonValue>) -> WireResult<JoinRequest> {
    let record = record_with(body, &JOIN_REQUEST_KEYS, &[], "request")?;
    request_of(record)
}

/// The four fields of a join request, each checked. Extra fields are the caller's to refuse (`requestOf`).
pub fn request_of(record: &JsonObject) -> WireResult<JoinRequest> {
    let account_id = account_field(member(record, "account_id"), "account_id")?;
    let public_keys = public_keys_field(member(record, "public_keys"))?;
    let mac = fixed_base64url_field(member(record, "mac"), 32, "mac")?;
    let card = card_field(member(record, "card"))?;
    Ok(JoinRequest {
        account_id,
        public_keys,
        mac,
        card,
    })
}

fn public_keys_field(value: Option<&JsonValue>) -> WireResult<PublicKeys> {
    let record = record_with(value, &["x25519", "ed25519"], &[], "public_keys")?;
    let x25519 = hex_field(member(record, "x25519"), 32, "x25519")?;
    let ed25519 = hex_field(member(record, "ed25519"), 32, "ed25519")?;
    Ok(PublicKeys { x25519, ed25519 })
}

/// The sealed card: unpadded base64url of 41 to 384 bytes whose first byte is the suite byte (ADR 0010,
/// decision 3). The text's length is checked before it is decoded.
fn card_field(value: Option<&JsonValue>) -> WireResult<String> {
    let text = value
        .and_then(text_of)
        .ok_or(fail(WireCode::BadField, "card"))?;
    let chars = text.utf16_len();
    let minimum = base64url_chars(WIRE_LIMITS.ciphertext_min_bytes);
    let maximum = base64url_chars(INVITE_CARD_BYTES);
    if chars < minimum || chars > maximum {
        return Err(fail(WireCode::BadLength, "card"));
    }
    let bytes = text
        .as_str()
        .and_then(from_base64url)
        .ok_or(fail(WireCode::BadEncoding, "card"))?;
    match (bytes.first(), text.as_str()) {
        (Some(&SUITE_1), Some(card)) => Ok(card.to_string()),
        _ => Err(fail(WireCode::BadField, "card")),
    }
}

/// A base64url field of exactly `bytes` bytes, kept as its text once its length and encoding are checked
/// (`fixedBase64urlField`).
fn fixed_base64url_field(
    value: Option<&JsonValue>,
    bytes: usize,
    field: &'static str,
) -> WireResult<String> {
    bytes_of(value, bytes, field)?;
    match value {
        Some(JsonValue::Str(text)) => Ok(text.clone()),
        _ => Err(fail(WireCode::BadField, field)),
    }
}

#[cfg(test)]
mod tests {
    use super::super::jcs::object;
    use super::*;

    fn valid_request() -> JsonValue {
        object(vec![
            ("account_id", JsonValue::Str("acc-bo".to_string())),
            (
                "public_keys",
                object(vec![
                    ("x25519", JsonValue::Str("28".repeat(32))),
                    ("ed25519", JsonValue::Str("c2".repeat(32))),
                ]),
            ),
            (
                "mac",
                JsonValue::Str("rSriC9fzyagfLZm2aOZeH71ktvFE0qim6HI2BJRfe0g".to_string()),
            ),
            (
                "card",
                JsonValue::Str(
                    "AZKpy90xwn62vA6Ys3posYthwGvZNHHU1iuas1xaCXPzRIEDJKE34vMuMgpcFnm7lXzeS9J_EUTZWIldoMmBOQLQbw1YlDyLQg"
                        .to_string(),
                ),
            ),
        ])
    }

    #[test]
    fn a_valid_request_is_read_with_each_field() {
        let request = validate_join_request(Some(&valid_request())).unwrap();
        assert_eq!(request.account_id, "acc-bo");
        assert_eq!(request.public_keys.x25519, "28".repeat(32));
        assert_eq!(request.mac.len(), 43);
    }

    #[test]
    fn a_request_with_an_extra_field_or_a_missing_one_is_refused() {
        let mut members = match valid_request() {
            JsonValue::Object(members) => members,
            _ => unreachable!("a valid request is an object"),
        };
        members.push(("extra".to_string(), JsonValue::Int(1)));
        assert_eq!(
            validate_join_request(Some(&JsonValue::Object(members.clone()))),
            Err(fail(WireCode::UnknownField, "request"))
        );
        members.retain(|(key, _)| key != "card");
        members.retain(|(key, _)| key != "extra");
        assert_eq!(
            validate_join_request(Some(&JsonValue::Object(members))),
            Err(fail(WireCode::MissingField, "request"))
        );
    }

    #[test]
    fn a_card_that_is_not_suite_one_is_a_bad_field_and_a_lone_surrogate_is_bad_encoding() {
        // 55 characters that decode to 41 bytes whose first byte is not the suite byte.
        let wrong_suite = format!("A{}", "A".repeat(54));
        assert_eq!(
            card_field(Some(&JsonValue::Str(wrong_suite))),
            Err(fail(WireCode::BadField, "card"))
        );
        let units = JsonValue::IllFormed(vec![0xd800; 55]);
        assert_eq!(
            card_field(Some(&units)),
            Err(fail(WireCode::BadEncoding, "card"))
        );
        assert_eq!(
            card_field(Some(&JsonValue::Str("A".repeat(54)))),
            Err(fail(WireCode::BadLength, "card"))
        );
    }

    #[test]
    fn a_public_key_must_be_lowercase_hex_of_32_bytes() {
        let upper = JsonValue::Str("AB".repeat(32));
        assert_eq!(
            public_keys_field(Some(&object(vec![
                ("x25519", upper),
                ("ed25519", JsonValue::Str("c2".repeat(32))),
            ]))),
            Err(fail(WireCode::BadEncoding, "x25519"))
        );
    }
}
