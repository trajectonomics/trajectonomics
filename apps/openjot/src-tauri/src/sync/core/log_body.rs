//! The body of a membership entry (ported from `packages/sync-core/src/log-body.ts`; ADR 0004, decision
//! 2). Each kind's body holds exactly the fields it names, each well formed, and the owner is never
//! granted by `role`.

use super::jcs::{JsText, JsonObject, JsonValue, text_of};
use super::log_entry::hex_of_length;
use super::log_rules::{Kind, Role};
use super::log_state::PublicKeys;

/// The fields each kind's body holds, and nothing else.
fn body_keys(kind: Kind) -> &'static [&'static str] {
    match kind {
        Kind::Genesis => &["account_id", "public_keys"],
        Kind::Add => &["account_id", "history", "public_keys", "role"],
        Kind::SetRole => &["account_id", "role"],
        Kind::Remove => &["account_id"],
        Kind::Leave => &[],
        Kind::Rotate => &[],
        Kind::KeyChange => &["account_id", "public_keys"],
        Kind::Transfer => &["account_id"],
    }
}

/// True when a body holds exactly the fields its kind names, each well formed. The owner is never
/// granted by `role`.
pub fn body_is_valid(kind: Kind, body: &JsonObject) -> bool {
    let keys = body_keys(kind);
    has_exact_keys(body, keys) && keys.iter().all(|key| check_member(key, member(body, key)))
}

/// Whether a member is exactly the field names given, with no other member.
pub fn has_exact_keys(members: &[(String, JsonValue)], keys: &[&str]) -> bool {
    members.len() == keys.len()
        && keys
            .iter()
            .all(|key| members.iter().any(|(name, _)| name == key))
}

/// The value of a named member of an object's members. A repeated key reads as its last value.
pub fn member<'a>(body: &'a JsonObject, key: &str) -> Option<&'a JsonValue> {
    body.iter()
        .rev()
        .find(|(name, _)| name == key)
        .map(|(_, value)| value)
}

/// The check each body field must pass. A field with no check is never valid.
fn check_member(key: &str, value: Option<&JsonValue>) -> bool {
    let Some(value) = value else {
        return false;
    };
    match key {
        "account_id" => text_of(value).is_some_and(|text| text.utf16_len() > 0),
        "history" => matches!(value, JsonValue::Str(text) if text == "all" || text == "from-now"),
        "public_keys" => is_public_keys(value),
        "role" => {
            matches!(value, JsonValue::Str(text) if Role::parse(text).is_some_and(|role| role != Role::Owner))
        }
        _ => false,
    }
}

/// True when a value holds exactly `ed25519` and `x25519`, each lowercase hex of 32 bytes.
fn is_public_keys(value: &JsonValue) -> bool {
    let JsonValue::Object(members) = value else {
        return false;
    };
    has_exact_keys(members, &["ed25519", "x25519"])
        && hex_of_length(member(members, "ed25519"), 32).is_some()
        && hex_of_length(member(members, "x25519"), 32).is_some()
}

/// The `account_id` of a validated body, or `""` when a body holds none (which validation prevents).
pub fn body_text<'a>(body: &'a JsonObject, key: &str) -> &'a str {
    member(body, key)
        .and_then(text_of)
        .and_then(JsText::as_str)
        .unwrap_or("")
}

/// The public keys of a validated body, or `None` when they are missing or malformed.
pub fn body_keys_of(body: &JsonObject) -> Option<PublicKeys> {
    let JsonValue::Object(keys) = member(body, "public_keys")? else {
        return None;
    };
    let text = |name: &str| {
        member(keys, name)
            .and_then(text_of)
            .and_then(JsText::as_str)
    };
    Some(PublicKeys {
        x25519: text("x25519")?.to_string(),
        ed25519: text("ed25519")?.to_string(),
    })
}

/// The `role` of a validated body, or `None` when it holds none.
pub fn body_role(body: &JsonObject) -> Option<Role> {
    match member(body, "role") {
        Some(JsonValue::Str(text)) => Role::parse(text),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex(byte: char) -> String {
        std::iter::repeat_n(byte, 64).collect()
    }

    fn keys() -> JsonValue {
        JsonValue::Object(vec![
            ("ed25519".to_string(), JsonValue::Str(hex('a'))),
            ("x25519".to_string(), JsonValue::Str(hex('b'))),
        ])
    }

    fn text(value: &str) -> JsonValue {
        JsonValue::Str(value.to_string())
    }

    fn body(members: Vec<(&str, JsonValue)>) -> JsonObject {
        members
            .into_iter()
            .map(|(name, value)| (name.to_string(), value))
            .collect()
    }

    #[test]
    fn a_genesis_body_holds_an_account_and_its_keys_only() {
        let good = body(vec![
            ("account_id", text("acc-ana")),
            ("public_keys", keys()),
        ]);
        assert!(body_is_valid(Kind::Genesis, &good));
        let extra = body(vec![
            ("account_id", text("acc-ana")),
            ("public_keys", keys()),
            ("role", text("writer")),
        ]);
        assert!(!body_is_valid(Kind::Genesis, &extra));
        let missing = body(vec![("account_id", text("acc-ana"))]);
        assert!(!body_is_valid(Kind::Genesis, &missing));
    }

    #[test]
    fn an_add_grants_a_role_other_than_owner_and_a_history() {
        let add = |role: &str, history: &str| {
            body(vec![
                ("account_id", text("acc-bo")),
                ("history", text(history)),
                ("public_keys", keys()),
                ("role", text(role)),
            ])
        };
        assert!(body_is_valid(Kind::Add, &add("writer", "all")));
        assert!(body_is_valid(Kind::Add, &add("emergency", "from-now")));
        assert!(!body_is_valid(Kind::Add, &add("owner", "all")));
        assert!(!body_is_valid(Kind::Add, &add("writer", "some")));
        assert!(!body_is_valid(Kind::Add, &add("guest", "all")));
    }

    #[test]
    fn an_empty_or_non_text_account_id_is_refused() {
        let empty = body(vec![("account_id", text("")), ("public_keys", keys())]);
        assert!(!body_is_valid(Kind::Genesis, &empty));
        let number = body(vec![
            ("account_id", JsonValue::Int(1)),
            ("public_keys", keys()),
        ]);
        assert!(!body_is_valid(Kind::Genesis, &number));
        // An ill-formed account id is a string with a length, as TypeScript reads it.
        let ill = body(vec![
            ("account_id", JsonValue::IllFormed(vec![0xd800])),
            ("public_keys", keys()),
        ]);
        assert!(body_is_valid(Kind::Genesis, &ill));
    }

    #[test]
    fn public_keys_are_two_lowercase_hex_keys_of_32_bytes() {
        let short = JsonValue::Object(vec![
            ("ed25519".to_string(), text(&hex('a')[..62])),
            ("x25519".to_string(), text(&hex('b'))),
        ]);
        let mut bad = body(vec![
            ("account_id", text("acc-ana")),
            ("public_keys", short),
        ]);
        assert!(!body_is_valid(Kind::Genesis, &bad));
        bad = body(vec![
            ("account_id", text("acc-ana")),
            ("public_keys", JsonValue::Array(vec![])),
        ]);
        assert!(!body_is_valid(Kind::Genesis, &bad));
        let upper = JsonValue::Object(vec![
            ("ed25519".to_string(), text(&hex('A'))),
            ("x25519".to_string(), text(&hex('b'))),
        ]);
        assert!(!is_public_keys(&upper));
    }

    #[test]
    fn a_body_of_a_kind_with_no_fields_is_empty() {
        assert!(body_is_valid(Kind::Leave, &vec![]));
        assert!(body_is_valid(Kind::Rotate, &vec![]));
        assert!(!body_is_valid(
            Kind::Leave,
            &body(vec![("account_id", text("a"))])
        ));
    }

    #[test]
    fn the_typed_readers_return_the_validated_members() {
        let full = body(vec![
            ("account_id", text("acc-ana")),
            ("role", text("admin")),
            ("public_keys", keys()),
        ]);
        assert_eq!(body_text(&full, "account_id"), "acc-ana");
        assert_eq!(body_role(&full), Some(Role::Admin));
        let keys = body_keys_of(&full).unwrap();
        assert_eq!(keys.ed25519, hex('a'));
        assert_eq!(body_text(&full, "missing"), "");
        assert_eq!(body_role(&body(vec![])), None);
        assert!(body_keys_of(&body(vec![])).is_none());
    }
}
