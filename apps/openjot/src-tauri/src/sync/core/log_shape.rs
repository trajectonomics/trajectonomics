//! The shape of a membership entry (ported from `packages/sync-core/src/log-shape.ts`; ADR 0004,
//! decision 2). An entry the relay sent is parsed JSON, and this check turns it into a typed entry only
//! when it has exactly the fields of decision 2, each of the right type and length, and a canonical
//! JSON form. It never fails: a hostile entry is one more rejection.

use super::jcs::{JsText, JsonValue, canonicalize, safe_natural, text_of};
use super::log_entry::{LogEntry, UnsignedEntry, hex_of_length};
use super::log_rules::Kind;

const REQUIRED: [&str; 8] = [
    "space_id",
    "n",
    "prev_hash",
    "author",
    "kind",
    "body",
    "epoch",
    "signature",
];
const OPTIONAL: [&str; 2] = ["key_commit", "envelopes_hash"];
const MAX_EPOCH: i64 = 0xffff_ffff;

/// The entry a value holds, when it is a membership entry of the right shape. A value that is not one
/// gives `None`.
pub fn entry_shape(value: &JsonValue) -> Option<LogEntry> {
    let JsonValue::Object(members) = value else {
        return None;
    };
    let known = members
        .iter()
        .all(|(key, _)| REQUIRED.contains(&key.as_str()) || OPTIONAL.contains(&key.as_str()));
    if !known
        || !REQUIRED
            .iter()
            .all(|key| members.iter().any(|(name, _)| name == key))
    {
        return None;
    }
    let get = |key: &str| {
        members
            .iter()
            .rev()
            .find(|(name, _)| name == key)
            .map(|(_, v)| v)
    };
    let space_id = hex_text(get("space_id"), 16)?;
    let n = safe_natural(get("n")?)?;
    let prev_hash = hex_text(get("prev_hash"), 32)?;
    let author = match get("author").and_then(text_of)?.as_str() {
        Some(author) if !author.is_empty() => author.to_string(),
        _ => return None,
    };
    let kind = match get("kind") {
        Some(JsonValue::Str(text)) => Kind::parse(text)?,
        _ => return None,
    };
    let body = match get("body")? {
        JsonValue::Object(body) => body.clone(),
        _ => return None,
    };
    let epoch = safe_natural(get("epoch")?).filter(|epoch| *epoch <= MAX_EPOCH)?;
    let key_commit = optional_hex(get("key_commit"))?;
    let envelopes_hash = optional_hex(get("envelopes_hash"))?;
    let signature = hex_text(get("signature"), 64)?;
    let unsigned_members: Vec<(String, JsonValue)> = members
        .iter()
        .filter(|(key, _)| key != "signature")
        .cloned()
        .collect();
    canonicalize(&JsonValue::Object(unsigned_members)).ok()?;
    Some(LogEntry {
        unsigned: UnsignedEntry {
            space_id,
            n,
            prev_hash,
            author,
            kind,
            body,
            epoch,
            key_commit,
            envelopes_hash,
        },
        signature,
    })
}

/// A member that must be lowercase hex of `length` bytes, returned as its text.
fn hex_text(value: Option<&JsonValue>, length: usize) -> Option<String> {
    hex_of_length(value, length)?;
    match value.and_then(text_of)? {
        JsText::Text(text) => Some(text.to_string()),
        JsText::IllFormed(_) => None,
    }
}

/// An optional member: absent gives `None`, and a present one must be hex of 32 bytes (a `null` is
/// present, so it is refused).
fn optional_hex(value: Option<&JsonValue>) -> Option<Option<String>> {
    match value {
        None => Some(None),
        Some(_) => hex_text(value, 32).map(Some),
    }
}

#[cfg(test)]
mod tests {
    use super::super::log_entry::GENESIS_PREV_HASH;
    use super::*;

    fn hex(byte: &str, bytes: usize) -> String {
        byte.repeat(bytes)
    }

    fn entry_json(overrides: Vec<(&str, JsonValue)>) -> JsonValue {
        let mut members: Vec<(String, JsonValue)> = vec![
            ("space_id".to_string(), JsonValue::Str(hex("d2", 16))),
            ("n".to_string(), JsonValue::Int(0)),
            (
                "prev_hash".to_string(),
                JsonValue::Str(GENESIS_PREV_HASH.to_string()),
            ),
            ("author".to_string(), JsonValue::Str("acc-ana".to_string())),
            ("kind".to_string(), JsonValue::Str("genesis".to_string())),
            (
                "body".to_string(),
                JsonValue::Object(vec![(
                    "account_id".to_string(),
                    JsonValue::Str("acc-ana".to_string()),
                )]),
            ),
            ("epoch".to_string(), JsonValue::Int(1)),
            ("signature".to_string(), JsonValue::Str(hex("ab", 64))),
        ];
        for (key, value) in overrides {
            members.retain(|(name, _)| name != key);
            members.push((key.to_string(), value));
        }
        JsonValue::Object(members)
    }

    #[test]
    fn a_well_formed_entry_is_read_into_its_fields() {
        let entry = entry_shape(&entry_json(vec![])).unwrap();
        assert_eq!(entry.space_id, hex("d2", 16));
        assert_eq!(entry.n, 0);
        assert_eq!(entry.kind, Kind::Genesis);
        assert_eq!(entry.epoch, 1);
        assert_eq!(entry.key_commit, None);
        assert_eq!(entry.signature, hex("ab", 64));
    }

    #[test]
    fn a_non_object_or_an_unknown_or_missing_field_is_no_entry() {
        assert!(entry_shape(&JsonValue::Null).is_none());
        assert!(entry_shape(&JsonValue::Array(vec![])).is_none());
        assert!(entry_shape(&entry_json(vec![("extra", JsonValue::Null)])).is_none());
        let missing = match entry_json(vec![]) {
            JsonValue::Object(members) => {
                JsonValue::Object(members.into_iter().filter(|(k, _)| k != "epoch").collect())
            }
            other => other,
        };
        assert!(entry_shape(&missing).is_none());
    }

    #[test]
    fn a_number_that_is_not_a_natural_safe_integer_is_refused() {
        // -0 is the integer 0; 1.5, -1, a float and an unsafe integer are not naturals.
        assert!(entry_shape(&entry_json(vec![("n", JsonValue::Int(0))])).is_some());
        assert!(entry_shape(&entry_json(vec![("n", JsonValue::Float(1.5))])).is_none());
        assert!(entry_shape(&entry_json(vec![("n", JsonValue::Int(-1))])).is_none());
        assert!(entry_shape(&entry_json(vec![("n", JsonValue::Float(1e16))])).is_none());
        assert!(entry_shape(&entry_json(vec![("n", JsonValue::Str("1".to_string()))])).is_none());
    }

    #[test]
    fn an_epoch_above_a_u32_is_refused() {
        assert!(entry_shape(&entry_json(vec![("epoch", JsonValue::Int(0xffff_ffff))])).is_some());
        assert!(entry_shape(&entry_json(vec![("epoch", JsonValue::Int(0x1_0000_0000))])).is_none());
    }

    #[test]
    fn an_optional_hex_field_is_absent_or_hex_and_never_null() {
        let with = entry_json(vec![("key_commit", JsonValue::Str(hex("cd", 32)))]);
        assert_eq!(entry_shape(&with).unwrap().key_commit, Some(hex("cd", 32)));
        assert!(entry_shape(&entry_json(vec![("key_commit", JsonValue::Null)])).is_none());
        assert!(entry_shape(&entry_json(vec![("envelopes_hash", JsonValue::Null)])).is_none());
        assert!(
            entry_shape(&entry_json(vec![(
                "envelopes_hash",
                JsonValue::Str("cd".to_string())
            )]))
            .is_none()
        );
    }

    #[test]
    fn the_author_must_be_non_empty_text_and_the_kind_must_be_a_kind() {
        assert!(
            entry_shape(&entry_json(vec![("author", JsonValue::Str(String::new()))])).is_none()
        );
        assert!(
            entry_shape(&entry_json(vec![(
                "author",
                JsonValue::IllFormed(vec![0xd800])
            )]))
            .is_none()
        );
        assert!(
            entry_shape(&entry_json(vec![(
                "kind",
                JsonValue::Str("merge".to_string())
            )]))
            .is_none()
        );
        assert!(entry_shape(&entry_json(vec![("body", JsonValue::Array(vec![]))])).is_none());
    }

    #[test]
    fn a_float_inside_the_body_is_not_canonical_so_the_entry_is_refused() {
        let body = JsonValue::Object(vec![("x".to_string(), JsonValue::Float(0.5))]);
        assert!(entry_shape(&entry_json(vec![("body", body)])).is_none());
    }

    #[test]
    fn a_hex_space_id_or_prev_hash_or_signature_of_the_wrong_length_is_refused() {
        assert!(
            entry_shape(&entry_json(vec![(
                "space_id",
                JsonValue::Str(hex("d2", 15))
            )]))
            .is_none()
        );
        assert!(
            entry_shape(&entry_json(vec![(
                "prev_hash",
                JsonValue::Str(hex("00", 31))
            )]))
            .is_none()
        );
        assert!(
            entry_shape(&entry_json(vec![(
                "signature",
                JsonValue::Str(hex("ab", 63))
            )]))
            .is_none()
        );
    }
}
