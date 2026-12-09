//! The field checks of the invite messages (ported from `packages/sync-core/src/wire-invite-fields.ts`;
//! ADR 0010, decisions 3 and 4). The roles an invite can grant, the limits on a sealed card and on the
//! open invites of a space, and the checks a field of an invite or a join request needs.

use super::jcs::{JsText, JsonValue, text_of};
use super::log_entry::hex_text_of_length;
use super::wire_fields::{WireCode, WireResult, account_text, fail, integer_of};

/// The roles an invite can grant. `emergency` is a trusted contact behind a waiting period (ADR 0005,
/// ADR 0012, decision 1).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum InviteRole {
    Admin,
    Writer,
    Reader,
    Emergency,
}

/// Every role an invite can grant, in the order `INVITE_ROLES` lists them.
pub const INVITE_ROLES: [InviteRole; 4] = [
    InviteRole::Admin,
    InviteRole::Writer,
    InviteRole::Reader,
    InviteRole::Emergency,
];

impl InviteRole {
    /// The role's TypeScript spelling.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Admin => "admin",
            Self::Writer => "writer",
            Self::Reader => "reader",
            Self::Emergency => "emergency",
        }
    }

    /// The role a spelling names, or `None` for a spelling an invite cannot grant.
    pub fn parse(text: &str) -> Option<Self> {
        INVITE_ROLES.into_iter().find(|role| role.as_str() == text)
    }
}

/// The most bytes a sealed card may take (ADR 0010, decision 3).
pub const INVITE_CARD_BYTES: usize = 384;

/// The most open invites a space holds at once (ADR 0010, decision 4).
pub const INVITES_PER_SPACE: usize = 20;

/// Lowercase hexadecimal of exactly `bytes` bytes, kept as its text (`hexField`). The length is the text's
/// UTF-16 length, as JavaScript counts it, and a text with a lone surrogate is refused as bad encoding.
pub fn hex_field(
    value: Option<&JsonValue>,
    bytes: usize,
    field: &'static str,
) -> WireResult<String> {
    let text = value
        .and_then(text_of)
        .ok_or(fail(WireCode::BadField, field))?;
    if text.utf16_len() != bytes * 2 {
        return Err(fail(WireCode::BadLength, field));
    }
    match text.as_str() {
        Some(hex) if hex_text_of_length(text, bytes).is_some() => Ok(hex.to_string()),
        _ => Err(fail(WireCode::BadEncoding, field)),
    }
}

/// An invite's role, one of the three roles an invite can grant (`roleField`).
pub fn role_field(value: Option<&JsonValue>) -> WireResult<InviteRole> {
    value
        .and_then(text_of)
        .and_then(JsText::as_str)
        .and_then(InviteRole::parse)
        .ok_or(fail(WireCode::BadField, "role"))
}

/// A positive safe integer: a time in milliseconds, which is never zero (`positiveField`, ADR 0010,
/// decision 6).
pub fn positive_field(value: Option<&JsonValue>, field: &'static str) -> WireResult<i64> {
    let number = integer_of(value, field)?;
    if number > 0 {
        Ok(number)
    } else {
        Err(fail(WireCode::BadInteger, field))
    }
}

/// An account id, as a field of an invite or a request (`accountField`).
pub fn account_field(value: Option<&JsonValue>, field: &'static str) -> WireResult<String> {
    account_text(value).ok_or(fail(WireCode::BadField, field))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_role_is_one_of_the_three_an_invite_can_grant() {
        assert_eq!(InviteRole::parse("writer"), Some(InviteRole::Writer));
        assert_eq!(InviteRole::parse("emergency"), Some(InviteRole::Emergency));
        assert_eq!(InviteRole::parse("owner"), None);
        assert_eq!(InviteRole::Reader.as_str(), "reader");
    }

    #[test]
    fn hex_is_lowercase_of_the_right_length_and_refused_otherwise() {
        let text = JsonValue::Str("ab".repeat(16));
        assert_eq!(hex_field(Some(&text), 16, "id"), Ok("ab".repeat(16)));
        let upper = JsonValue::Str("AB".repeat(16));
        assert_eq!(
            hex_field(Some(&upper), 16, "id"),
            Err(fail(WireCode::BadEncoding, "id"))
        );
        let short = JsonValue::Str("ab".repeat(15));
        assert_eq!(
            hex_field(Some(&short), 16, "id"),
            Err(fail(WireCode::BadLength, "id"))
        );
        let number = JsonValue::Int(1);
        assert_eq!(
            hex_field(Some(&number), 16, "id"),
            Err(fail(WireCode::BadField, "id"))
        );
    }

    #[test]
    fn a_lone_surrogate_of_the_right_length_is_bad_encoding() {
        let units = JsonValue::IllFormed(vec![0xd800; 32]);
        assert_eq!(
            hex_field(Some(&units), 16, "id"),
            Err(fail(WireCode::BadEncoding, "id"))
        );
    }

    #[test]
    fn a_positive_field_is_a_safe_integer_above_zero() {
        assert_eq!(
            positive_field(Some(&JsonValue::Int(5)), "expires_at"),
            Ok(5)
        );
        assert_eq!(
            positive_field(Some(&JsonValue::Int(0)), "expires_at"),
            Err(fail(WireCode::BadInteger, "expires_at"))
        );
        assert_eq!(
            positive_field(Some(&JsonValue::Int(-1)), "expires_at"),
            Err(fail(WireCode::BadInteger, "expires_at"))
        );
    }
}
