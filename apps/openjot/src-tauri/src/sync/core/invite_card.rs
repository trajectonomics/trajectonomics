//! The name a join request's card holds (ported from `packages/sync-core/src/invite-card.ts`; ADR 0010,
//! decision 3). A card opens under the secret's card key with the request's binding as AAD, and its
//! plaintext must be exactly the JCS of `{"name": <name>, "v": 1}`, so a card has one spelling.

use super::invite_binding::{card_aad, card_key_of};
use super::jcs::{JsonValue, canonicalize, object};
use super::share_name::is_share_name;
use super::suite::open;

/// The name a card holds, or `None` when it does not open, or is not exactly the JCS of
/// `{"name", "v": 1}` with a valid name (`nameInCard`). A hostile card is one more `None`, never a panic.
pub fn name_in_card(secret: &[u8], binding: &[u8], sealed: &[u8]) -> Option<String> {
    let key = card_key_of(secret).ok()?;
    let plaintext = open(&key, sealed, &card_aad(binding)).ok()?;
    name_of(&plaintext)
}

/// The name of a decrypted card plaintext, refusing anything that is not the card's own JCS (`nameOf`).
fn name_of(plaintext: &[u8]) -> Option<String> {
    let text = std::str::from_utf8(plaintext).ok()?;
    let value: serde_json::Value = serde_json::from_str(text).ok()?;
    let record = value.as_object()?;
    if record.len() != 2 || !record.contains_key("name") || !record.contains_key("v") {
        return None;
    }
    if record.get("v")?.as_f64()? != 1.0 {
        return None;
    }
    let name = record.get("name")?.as_str()?;
    if !is_share_name(name) {
        return None;
    }
    let canonical = canonicalize(&object(vec![
        ("name", JsonValue::Str(name.to_string())),
        ("v", JsonValue::Int(1)),
    ]))
    .ok()?;
    (canonical == text).then(|| name.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_canonical_card_plaintext_gives_a_name() {
        assert_eq!(name_of(br#"{"name":"Ana","v":1}"#), Some("Ana".to_string()));
        // Whitespace, a reordered key and a second version are not the card's own JCS.
        assert_eq!(name_of(br#"{"name": "Ana","v":1}"#), None);
        assert_eq!(name_of(br#"{"v":1,"name":"Ana"}"#), None);
        assert_eq!(name_of(br#"{"name":"Ana","v":2}"#), None);
        assert_eq!(name_of(br#"{"name":"Ana","v":1,"x":1}"#), None);
        assert_eq!(name_of(br#"{"name":"Ana","v":"1"}"#), None);
    }

    #[test]
    fn a_plaintext_that_is_not_json_or_not_utf8_gives_no_name() {
        assert_eq!(name_of(b"not json"), None);
        assert_eq!(name_of(&[0xff, 0xfe]), None);
        assert_eq!(name_of(br#"{"name":"\ud800","v":1}"#), None);
    }

    #[test]
    fn a_name_must_pass_the_name_rule() {
        assert_eq!(name_of(br#"{"name":" Ana","v":1}"#), None);
        assert_eq!(
            name_of("{\"name\":\"Ana\u{202e}\",\"v\":1}".as_bytes()),
            None
        );
    }

    #[test]
    fn a_card_that_does_not_open_gives_no_name() {
        let secret = [7u8; 32];
        let binding = [1u8; 40];
        assert_eq!(name_in_card(&secret, &binding, &[0x01; 60]), None);
        assert_eq!(name_in_card(&secret, &binding, &[]), None);
    }
}
