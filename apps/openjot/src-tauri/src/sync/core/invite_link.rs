//! The invite link (ported from `packages/sync-core/src/invite-link.ts`; ADR 0010, decision 2):
//! `https://trajectonomics.com/join#s=<space>&g=<genesis>&a=<inviter>&k=<secret>`, with `&r=<relay>` only
//! when the relay is not the default. The fragment never reaches a server, and a parser refuses every
//! link a device would not write, so a hostile link is one more `invalid-input`.

use std::fmt;

use zeroize::Zeroizing;

use super::base64url::{from_base64url, to_base64url};
use super::bytes::expect_length;
use super::errors::{SyncError, SyncErrorCode};
use super::jcs::JsText;
use super::log_entry::hex_text_of_length;
use super::relay_origin::is_relay_origin;
use super::wire_fields::is_account_id;

/// The relay a link implies when it names none, and the only relay a link may not write out (ADR 0010,
/// decision 2).
pub const DEFAULT_RELAY: &str = "https://sync.trajectonomics.com";

/// The page an invite link opens.
const JOIN_PAGE: &str = "https://trajectonomics.com/join";

/// The keys a link may hold: `s`, `g`, `a` and `k` once each, and `r` at most once.
const LINK_KEYS: [&str; 5] = ["s", "g", "a", "k", "r"];

/// An invite link as a device reads it: the space, its genesis hash, the inviter, the secret and the relay,
/// when the link names one.
/// The secret is wiped when the value is dropped, and `Debug` never prints it.
#[derive(Clone, PartialEq, Eq)]
pub struct InviteLink {
    pub space_id: String,
    pub genesis_hash: Vec<u8>,
    pub inviter: String,
    pub secret: Zeroizing<Vec<u8>>,
    pub relay: Option<String>,
}

impl fmt::Debug for InviteLink {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("InviteLink")
            .field("space_id", &self.space_id)
            .field("genesis_hash", &self.genesis_hash)
            .field("inviter", &self.inviter)
            .field("relay", &self.relay)
            .finish_non_exhaustive()
    }
}

/// Writes an invite link (`formatInviteLink`, ADR 0010, decision 2): `s`, `g`, `a` and `k` in that order,
/// then `r` only when the relay is not the default. Its inputs must be exactly what [`parse_invite_link`]
/// accepts, or the call is `invalid-input`, so a link never goes out that a device would refuse.
pub fn format_invite_link(
    space_id: &str,
    genesis_hash: &[u8],
    inviter: &str,
    secret: &[u8],
    relay: Option<&str>,
) -> Result<String, SyncError> {
    if hex_text_of_length(JsText::Text(space_id), 16).is_none() {
        return Err(refuse("a space id is 32 lowercase hex characters"));
    }
    expect_length("genesis hash", genesis_hash, 32)?;
    expect_length("invite secret", secret, 32)?;
    if !is_account_id(inviter) {
        return Err(refuse("an inviter is an account id"));
    }
    let relay = relay.filter(|relay| *relay != DEFAULT_RELAY);
    if relay.is_some_and(|relay| !is_relay_origin(relay)) {
        return Err(refuse("a relay is a canonical origin"));
    }
    let mut parts = vec![
        format!("s={space_id}"),
        format!("g={}", to_base64url(genesis_hash)),
        format!("a={}", encode_uri_component(inviter)),
        format!("k={}", to_base64url(secret)),
    ];
    if let Some(relay) = relay {
        parts.push(format!("r={}", encode_uri_component(relay)));
    }
    Ok(format!("{JOIN_PAGE}#{}", parts.join("&")))
}

/// Reads an invite link, or only its fragment (`parseInviteLink`, ADR 0010, decision 2). Anything before the
/// `#` is ignored. Each of `s`, `g`, `a` and `k` must appear once, `r` at most once, and no other key may
/// appear, in any order. `a` and `r` are percent-decoded once. Every refusal is `invalid-input`.
pub fn parse_invite_link(text: &str) -> Result<InviteLink, SyncError> {
    let fragment = match text.find('#') {
        Some(hash) => &text[hash + 1..],
        None => text,
    };
    if fragment.contains('#') {
        return Err(refuse("a link has one fragment"));
    }
    let fields = fields_of(fragment)?;
    let space_id = required(&fields, "s")?;
    if hex_text_of_length(JsText::Text(space_id), 16).is_none() {
        return Err(refuse("s is 32 lowercase hex characters"));
    }
    let genesis_hash = key_of(required(&fields, "g")?, "g")?;
    let inviter = decode_once(required(&fields, "a")?, "a")?;
    if !is_account_id(&inviter) {
        return Err(refuse("a is an account id"));
    }
    let secret = Zeroizing::new(key_of(required(&fields, "k")?, "k")?);
    let relay = match value_of(&fields, "r") {
        None => None,
        Some(named) => {
            let relay = decode_once(named, "r")?;
            if relay == DEFAULT_RELAY || !is_relay_origin(&relay) {
                return Err(refuse(
                    "r is a canonical relay origin other than the default",
                ));
            }
            Some(relay)
        }
    };
    Ok(InviteLink {
        space_id: space_id.to_string(),
        genesis_hash,
        inviter,
        secret,
        relay,
    })
}

/// The refusal `invalid-input` with a message (`refuse` in invite-link.ts).
pub(super) fn refuse(message: &str) -> SyncError {
    SyncError::new(SyncErrorCode::InvalidInput, message)
}

/// The fields of a fragment, each key once and only a known key, or a refusal (`fieldsOf`).
fn fields_of(fragment: &str) -> Result<Vec<(&str, &str)>, SyncError> {
    let mut fields: Vec<(&str, &str)> = Vec::new();
    for part in fragment.split('&') {
        let Some((key, value)) = part.split_once('=') else {
            return Err(refuse(
                "a link holds s, g, a and k once each, r at most once, and no other key",
            ));
        };
        if !LINK_KEYS.contains(&key) || fields.iter().any(|(name, _)| *name == key) {
            return Err(refuse(
                "a link holds s, g, a and k once each, r at most once, and no other key",
            ));
        }
        fields.push((key, value));
    }
    Ok(fields)
}

/// The value of a key a fragment holds, or `None` when it holds none.
fn value_of<'a>(fields: &[(&str, &'a str)], key: &str) -> Option<&'a str> {
    fields
        .iter()
        .find(|(name, _)| *name == key)
        .map(|(_, value)| *value)
}

/// The value of a key a link must hold (`required`).
fn required<'a>(fields: &[(&str, &'a str)], key: &str) -> Result<&'a str, SyncError> {
    value_of(fields, key).ok_or_else(|| refuse(&format!("a link is missing {key}")))
}

/// The bytes of a base64url key of exactly 32 bytes, in its one canonical spelling (`keyOf`).
pub(super) fn key_of(text: &str, key: &str) -> Result<Vec<u8>, SyncError> {
    from_base64url(text)
        .filter(|bytes| bytes.len() == 32)
        .ok_or_else(|| refuse(&format!("{key} is 32 bytes of base64url")))
}

/// A percent-decoded value, decoded once, in the one spelling `encodeURIComponent` writes, or a refusal
/// (`decodeOnce`).
pub(super) fn decode_once(text: &str, key: &str) -> Result<String, SyncError> {
    let decoded = decode_uri_component(text).ok_or_else(|| {
        refuse(&format!(
            "{key} has a malformed percent escape or a lone surrogate"
        ))
    })?;
    if encode_uri_component(&decoded) != text {
        return Err(refuse(&format!(
            "{key} is not encoded as encodeURIComponent encodes it"
        )));
    }
    Ok(decoded)
}

/// `encodeURIComponent`: every byte outside `A-Z a-z 0-9 - _ . ! ~ * ' ( )` as `%XX` in uppercase hex, the
/// text's UTF-8 bytes.
pub(super) fn encode_uri_component(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&byte) {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

/// `decodeURIComponent`: each `%XX` escape decoded, the result read as UTF-8. A `%` not followed by two hex
/// digits, or bytes that are not UTF-8 (an overlong form, a surrogate), is `None`, as JavaScript throws.
fn decode_uri_component(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' {
            let high = hex_value(*bytes.get(index + 1)?)?;
            let low = hex_value(*bytes.get(index + 2)?)?;
            out.push((high << 4) | low);
            index += 3;
        } else {
            out.push(bytes[index]);
            index += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// The value of one hexadecimal digit, in either case.
fn hex_value(digit: u8) -> Option<u8> {
    match digit {
        b'0'..=b'9' => Some(digit - b'0'),
        b'a'..=b'f' => Some(digit - b'a' + 10),
        b'A'..=b'F' => Some(digit - b'A' + 10),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SPACE: &str = "d217bfb964594d4ba7ec4c4332e6e8ee";
    const GENESIS: &str = "59b37e0b0ffed031ec8f5ed655107075de21f60711de820ed01a3010cf29416b";
    const SECRET: &str = "c67097c215087584c26984b0ec99e79a3c177fc01c84b664a29a87e91864e849";
    const LINK: &str = "https://trajectonomics.com/join#s=d217bfb964594d4ba7ec4c4332e6e8ee&g=WbN-Cw_-0DHsj17WVRBwdd4h9gcR3oIO0BowEM8pQWs&a=acc-ana&k=xnCXwhUIdYTCaYSw7JnnmjwXf8AchLZkopqH6Rhk6Ek";

    fn bytes(hex: &str) -> Vec<u8> {
        super::super::bytes::from_hex(hex).unwrap()
    }

    #[test]
    fn the_default_relay_is_left_out_of_the_link() {
        let link = format_invite_link(
            SPACE,
            &bytes(GENESIS),
            "acc-ana",
            &bytes(SECRET),
            Some(DEFAULT_RELAY),
        )
        .unwrap();
        assert_eq!(link, LINK);
    }

    #[test]
    fn a_link_parses_back_to_its_fields() {
        let parsed = parse_invite_link(LINK).unwrap();
        assert_eq!(parsed.space_id, SPACE);
        assert_eq!(parsed.genesis_hash, bytes(GENESIS));
        assert_eq!(parsed.inviter, "acc-ana");
        assert_eq!(*parsed.secret, bytes(SECRET));
        assert_eq!(parsed.relay, None);
        let fragment_only = parse_invite_link(&LINK[LINK.find('#').unwrap() + 1..]).unwrap();
        assert_eq!(fragment_only, parsed);
    }

    #[test]
    fn a_named_relay_is_written_and_read_back_percent_encoded() {
        let relay = "http://127.0.0.1:8787";
        let link = format_invite_link(
            SPACE,
            &bytes(GENESIS),
            "acc ana",
            &bytes(SECRET),
            Some(relay),
        )
        .unwrap();
        assert!(link.ends_with("&r=http%3A%2F%2F127.0.0.1%3A8787"), "{link}");
        assert!(link.contains("&a=acc%20ana&"), "{link}");
        let parsed = parse_invite_link(&link).unwrap();
        assert_eq!(parsed.relay.as_deref(), Some(relay));
        assert_eq!(parsed.inviter, "acc ana");
    }

    #[test]
    fn a_link_with_a_duplicate_key_is_refused() {
        let twice = format!("{LINK}&s={SPACE}");
        assert_eq!(
            parse_invite_link(&twice).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn a_link_with_an_unknown_key_or_a_missing_one_is_refused() {
        let extra = format!("{LINK}&x=1");
        assert_eq!(
            parse_invite_link(&extra).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        let missing = LINK.replace("&k=xnCXwhUIdYTCaYSw7JnnmjwXf8AchLZkopqH6Rhk6Ek", "");
        assert_eq!(
            parse_invite_link(&missing).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn uppercase_hex_in_the_space_id_is_refused() {
        let upper = LINK.replace(SPACE, &SPACE.to_uppercase());
        assert_eq!(
            parse_invite_link(&upper).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn a_relay_with_a_path_is_refused() {
        let with_path = format!("{LINK}&r=https%3A%2F%2Fexample.org%2Fpath");
        assert_eq!(
            parse_invite_link(&with_path).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn the_default_relay_written_out_is_refused_and_a_malformed_escape_too() {
        let default = format!("{LINK}&r=https%3A%2F%2Fsync.trajectonomics.com");
        assert_eq!(
            parse_invite_link(&default).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        let bad_escape = LINK.replace("acc-ana", "acc%zz");
        assert_eq!(
            parse_invite_link(&bad_escape).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn decoding_refuses_a_lone_percent_and_bytes_that_are_not_utf8() {
        assert_eq!(decode_uri_component("100%"), None);
        assert_eq!(decode_uri_component("%C3"), None);
        assert_eq!(decode_uri_component("%ED%A0%80"), None);
        assert_eq!(decode_uri_component("%C3%A9"), Some("\u{e9}".to_string()));
        assert_eq!(decode_uri_component("%2f"), Some("/".to_string()));
    }

    #[test]
    fn encoding_keeps_the_unreserved_set_and_escapes_the_rest() {
        assert_eq!(
            encode_uri_component("a-b_c.d!e~f*g'h(i)"),
            "a-b_c.d!e~f*g'h(i)"
        );
        assert_eq!(encode_uri_component("a/b:c"), "a%2Fb%3Ac");
        assert_eq!(encode_uri_component("\u{e9}"), "%C3%A9");
    }

    #[test]
    fn a_link_must_be_written_only_from_inputs_it_would_accept() {
        assert_eq!(
            format_invite_link("D217", &bytes(GENESIS), "acc-ana", &bytes(SECRET), None)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            format_invite_link(
                SPACE,
                &bytes(GENESIS),
                "acc-ana",
                &bytes(SECRET),
                Some("https://example.org/"),
            )
            .unwrap_err()
            .code,
            SyncErrorCode::InvalidInput
        );
    }
}
