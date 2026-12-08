//! Binary wire fields (ported from `packages/sync-core/src/wire-bytes.ts`). A field's text length is
//! checked before the text is decoded, so a huge field costs nothing.

use super::base64url::{from_base64url, to_base64url};
use super::jcs::{JsText, JsonValue, text_of};
use super::wire_fields::{WireCode, WireResult, fail};
use super::wire_limits::WIRE_LIMITS;

/// The characters of an unpadded base64url text of `bytes` bytes, which is ceil(4 × bytes / 3).
pub fn base64url_chars(bytes: usize) -> usize {
    (bytes * 4).div_ceil(3)
}

/// The text of a wire field, which must be a string (a string with a lone surrogate included).
fn text_field<'a>(value: Option<&'a JsonValue>, field: &'static str) -> WireResult<JsText<'a>> {
    value
        .and_then(text_of)
        .ok_or(fail(WireCode::BadField, field))
}

/// Decodes a field's text, or `None` when it is not canonical unpadded base64url.
fn decode(text: JsText<'_>) -> Option<Vec<u8>> {
    text.as_str().and_then(from_base64url)
}

/// Decodes exactly `length` bytes. The text's length is checked before it is decoded.
pub fn bytes_of(
    value: Option<&JsonValue>,
    length: usize,
    field: &'static str,
) -> WireResult<Vec<u8>> {
    let text = text_field(value, field)?;
    if text.utf16_len() != base64url_chars(length) {
        return Err(fail(WireCode::BadLength, field));
    }
    decode(text).ok_or(fail(WireCode::BadEncoding, field))
}

/// Decodes a ciphertext of 41 to 65536 bytes, checking the text's length before it is decoded.
pub fn ciphertext_of(value: Option<&JsonValue>, field: &'static str) -> WireResult<Vec<u8>> {
    let text = text_field(value, field)?;
    let chars = text.utf16_len();
    if chars > base64url_chars(WIRE_LIMITS.ciphertext_bytes) {
        return Err(fail(WireCode::CiphertextTooLarge, field));
    }
    if chars < base64url_chars(WIRE_LIMITS.ciphertext_min_bytes) {
        return Err(fail(WireCode::CiphertextTooShort, field));
    }
    decode(text).ok_or(fail(WireCode::BadEncoding, field))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_base64url_length_of_n_bytes_is_ceil_four_thirds() {
        assert_eq!(base64url_chars(16), 22);
        assert_eq!(base64url_chars(32), 43);
        assert_eq!(base64url_chars(41), 55);
        assert_eq!(base64url_chars(65_536), 87_382);
    }

    #[test]
    fn a_field_decodes_exactly_its_length() {
        let sixteen = to_base64url(&[0; 16]);
        assert_eq!(
            bytes_of(Some(&JsonValue::Str(sixteen)), 16, "blind_id"),
            Ok(vec![0; 16])
        );
        let fifteen = to_base64url(&[0; 15]);
        assert_eq!(
            bytes_of(Some(&JsonValue::Str(fifteen)), 16, "blind_id"),
            Err(fail(WireCode::BadLength, "blind_id"))
        );
    }

    #[test]
    fn a_field_is_text_of_the_right_length_in_canonical_base64url() {
        assert_eq!(
            bytes_of(Some(&JsonValue::Int(1)), 16, "f"),
            Err(fail(WireCode::BadField, "f"))
        );
        assert_eq!(bytes_of(None, 16, "f"), Err(fail(WireCode::BadField, "f")));
        // 22 characters, but the last one sets a bit past the sixteenth byte: not canonical.
        let padded = format!("{}B", "A".repeat(21));
        assert_eq!(
            bytes_of(Some(&JsonValue::Str(padded)), 16, "f"),
            Err(fail(WireCode::BadEncoding, "f"))
        );
        // Text with a lone surrogate has the right length but is not base64url.
        assert_eq!(
            bytes_of(Some(&JsonValue::IllFormed(vec![0xd800; 22])), 16, "f"),
            Err(fail(WireCode::BadEncoding, "f"))
        );
    }

    #[test]
    fn a_ciphertext_is_between_41_and_65536_bytes_by_its_text_length() {
        let minimum = to_base64url(&[7; 41]);
        assert_eq!(minimum.len(), 55);
        assert_eq!(
            ciphertext_of(Some(&JsonValue::Str(minimum)), "ciphertext").map(|bytes| bytes.len()),
            Ok(41)
        );
        assert_eq!(
            ciphertext_of(Some(&JsonValue::Str("A".repeat(54))), "ciphertext"),
            Err(fail(WireCode::CiphertextTooShort, "ciphertext"))
        );
        assert_eq!(
            ciphertext_of(Some(&JsonValue::Str("A".repeat(87_383))), "ciphertext"),
            Err(fail(WireCode::CiphertextTooLarge, "ciphertext"))
        );
    }
}
