//! A membership entry, its signature and its hash (ported from `packages/sync-core/src/log-entry.ts`;
//! ADR 0004, decision 2). Every byte in an entry is lowercase hex, and an optional field is absent
//! when unset: an entry with `key_commit: null` is a different entry from one without it, and the
//! hash tells them apart, so the JSON form keeps that distinction.

use std::ops::Deref;

use super::bytes::{concat, from_hex, to_hex, utf8};
use super::ed25519::{sign, verify};
use super::errors::SyncError;
use super::jcs::{JsText, JsonObject, JsonValue, canonicalize, object, text_of};
use super::labels::LOG;
use super::log_rules::Kind;
use super::suite::sha256;

/// The `prev_hash` of genesis: 32 zero bytes.
pub const GENESIS_PREV_HASH: &str =
    "0000000000000000000000000000000000000000000000000000000000000000";

/// A membership entry before its signature.
#[derive(Clone, Debug, PartialEq)]
pub struct UnsignedEntry {
    pub space_id: String,
    pub n: i64,
    pub prev_hash: String,
    pub author: String,
    pub kind: Kind,
    pub body: JsonObject,
    pub epoch: i64,
    pub key_commit: Option<String>,
    pub envelopes_hash: Option<String>,
}

/// A signed membership entry: its fields, and the lowercase hex of the author's signature.
#[derive(Clone, Debug, PartialEq)]
pub struct LogEntry {
    pub unsigned: UnsignedEntry,
    pub signature: String,
}

impl Deref for LogEntry {
    type Target = UnsignedEntry;

    fn deref(&self) -> &UnsignedEntry {
        &self.unsigned
    }
}

/// The entry's fields without its signature. Optional fields appear only when set.
pub fn unsigned_json(entry: &UnsignedEntry) -> JsonValue {
    let mut members: Vec<(&str, JsonValue)> = vec![
        ("space_id", JsonValue::Str(entry.space_id.clone())),
        ("n", JsonValue::Int(entry.n)),
        ("prev_hash", JsonValue::Str(entry.prev_hash.clone())),
        ("author", JsonValue::Str(entry.author.clone())),
        ("kind", JsonValue::Str(entry.kind.as_str().to_string())),
        ("body", JsonValue::Object(entry.body.clone())),
        ("epoch", JsonValue::Int(entry.epoch)),
    ];
    if let Some(key_commit) = &entry.key_commit {
        members.push(("key_commit", JsonValue::Str(key_commit.clone())));
    }
    if let Some(envelopes_hash) = &entry.envelopes_hash {
        members.push(("envelopes_hash", JsonValue::Str(envelopes_hash.clone())));
    }
    object(members)
}

/// The bytes a membership signature covers: the log label, then the JCS of the entry without its
/// signature.
pub fn entry_message(entry: &UnsignedEntry) -> Result<Vec<u8>, SyncError> {
    let canonical = canonicalize(&unsigned_json(entry))?;
    Ok(concat(&[&utf8(LOG), &utf8(&canonical)]))
}

/// Signs an entry with its author's Ed25519 identity seed.
pub fn sign_entry(entry: UnsignedEntry, ed25519_seed: &[u8]) -> Result<LogEntry, SyncError> {
    let signature = sign(ed25519_seed, &entry_message(&entry)?)?;
    Ok(LogEntry {
        unsigned: entry,
        signature: to_hex(&signature),
    })
}

/// Strict Ed25519 verification of an entry under a public key. A malformed entry or key gives
/// `false`, never a failure.
pub fn verify_entry(entry: &LogEntry, public_key: &[u8]) -> bool {
    // Lowercase hex of 64 bytes only, as `verifyEntry`'s `hexOfLength` reads it.
    let Some(signature) = hex_text_of_length(JsText::Text(&entry.signature), 64) else {
        return false;
    };
    let Ok(message) = entry_message(&entry.unsigned) else {
        return false;
    };
    verify(public_key, &message, &signature)
}

/// The entry's hash, which the next entry names as its `prev_hash`: SHA-256 of the JCS bytes followed
/// by the signature bytes.
pub fn entry_hash(entry: &LogEntry) -> Result<Vec<u8>, SyncError> {
    let canonical = canonicalize(&unsigned_json(&entry.unsigned))?;
    let signature = from_hex(&entry.signature)?;
    Ok(sha256(&concat(&[canonical.as_bytes(), &signature])))
}

/// The bytes of a lowercase hex text of exactly `length` bytes, or `None` for anything else.
pub fn hex_of_length(value: Option<&JsonValue>, length: usize) -> Option<Vec<u8>> {
    value
        .and_then(text_of)
        .and_then(|text| hex_text_of_length(text, length))
}

/// [`hex_of_length`] for a string that was already read.
pub fn hex_text_of_length(text: JsText<'_>, length: usize) -> Option<Vec<u8>> {
    let text = text.as_str()?;
    let lowercase = text
        .bytes()
        .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte));
    if text.len() != length * 2 || !lowercase {
        return None;
    }
    from_hex(text).ok()
}

/// The entry without its signature (`unsignedOf`).
pub fn unsigned_of(entry: &LogEntry) -> UnsignedEntry {
    entry.unsigned.clone()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> UnsignedEntry {
        UnsignedEntry {
            space_id: "d217bfb964594d4ba7ec4c4332e6e8ee".to_string(),
            n: 0,
            prev_hash: GENESIS_PREV_HASH.to_string(),
            author: "acc-ana".to_string(),
            kind: Kind::Genesis,
            body: vec![(
                "account_id".to_string(),
                JsonValue::Str("acc-ana".to_string()),
            )],
            epoch: 1,
            key_commit: None,
            envelopes_hash: None,
        }
    }

    #[test]
    fn genesis_prev_hash_is_thirty_two_zero_bytes() {
        assert_eq!(GENESIS_PREV_HASH.len(), 64);
        assert!(GENESIS_PREV_HASH.bytes().all(|byte| byte == b'0'));
    }

    #[test]
    fn an_unset_optional_field_is_absent_and_a_set_one_appears() {
        let plain = unsigned_json(&sample());
        assert!(plain.get("key_commit").is_none());
        assert!(plain.get("envelopes_hash").is_none());
        let mut with = sample();
        with.key_commit = Some("00".repeat(32));
        let json = unsigned_json(&with);
        assert_eq!(
            json.get("key_commit"),
            Some(&JsonValue::Str("00".repeat(32)))
        );
    }

    #[test]
    fn an_entry_signs_and_verifies_with_its_key_and_not_another() {
        let seed = [7u8; 32];
        let public = super::super::ed25519::ed25519_public_key(&seed).unwrap();
        let entry = sign_entry(sample(), &seed).unwrap();
        assert!(verify_entry(&entry, &public));
        let other = super::super::ed25519::ed25519_public_key(&[9u8; 32]).unwrap();
        assert!(!verify_entry(&entry, &other));
        let mut tampered = entry.clone();
        tampered.unsigned.n = entry.n + 1;
        assert!(!verify_entry(&tampered, &public));
        let mut bad_signature = entry.clone();
        bad_signature.signature = "zz".to_string();
        assert!(!verify_entry(&bad_signature, &public));
        // TypeScript reads the signature as lowercase hex only, so an uppercase copy is refused.
        let mut uppercase = entry.clone();
        uppercase.signature = entry.signature.to_uppercase();
        assert!(!verify_entry(&uppercase, &public));
    }

    #[test]
    fn the_hash_covers_the_signature_and_changes_with_it() {
        let seed = [7u8; 32];
        let entry = sign_entry(sample(), &seed).unwrap();
        let hash = entry_hash(&entry).unwrap();
        assert_eq!(hash.len(), 32);
        let mut other = entry.clone();
        other.signature = "00".repeat(64);
        assert_ne!(entry_hash(&other).unwrap(), hash);
    }

    #[test]
    fn hex_of_length_accepts_lowercase_of_the_exact_length_only() {
        let text = |value: &str| JsonValue::Str(value.to_string());
        assert_eq!(
            hex_of_length(Some(&text("0aff")), 2),
            Some(vec![0x0a, 0xff])
        );
        assert_eq!(hex_of_length(Some(&text("0AFF")), 2), None);
        assert_eq!(hex_of_length(Some(&text("0af")), 2), None);
        assert_eq!(hex_of_length(Some(&text("0ag1")), 2), None);
        assert_eq!(hex_of_length(Some(&JsonValue::Int(1)), 1), None);
        assert_eq!(hex_of_length(None, 1), None);
        assert_eq!(
            hex_of_length(Some(&JsonValue::IllFormed(vec![0xd800, 0xd800])), 1),
            None
        );
        assert_eq!(hex_of_length(Some(&text("é")), 1), None);
    }
}
