//! Orders strings by their UTF-8 bytes (ported from `packages/sync-core/src/order.ts`). Rust compares
//! `str` byte by byte, which is UTF-8 order, and every two clients must agree on that order (ADR
//! 0006, decision 5). JavaScript's own `<` compares UTF-16 code units, which disagree above U+FFFF.

use std::cmp::Ordering;

use super::jcs::JsText;

/// Orders two well-formed strings by their UTF-8 bytes.
pub fn compare_utf8(left: &str, right: &str) -> Ordering {
    left.as_bytes().cmp(right.as_bytes())
}

/// The UTF-8 bytes TypeScript's `utf8` gives a string. A lone surrogate has no UTF-8 form, and the
/// encoder writes U+FFFD for it, so each one becomes that replacement character.
pub fn utf8_of(text: JsText<'_>) -> Vec<u8> {
    match text {
        JsText::Text(text) => text.as_bytes().to_vec(),
        JsText::IllFormed(units) => char::decode_utf16(units.iter().copied())
            .map(|unit| unit.unwrap_or(char::REPLACEMENT_CHARACTER))
            .collect::<String>()
            .into_bytes(),
    }
}

/// [`compare_utf8`] for JavaScript strings that may be ill-formed, compared by their `utf8` bytes.
pub fn compare_js_utf8(left: JsText<'_>, right: JsText<'_>) -> Ordering {
    utf8_of(left).cmp(&utf8_of(right))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn orders_by_utf8_bytes_not_by_utf16_units() {
        // U+FF21 is EF BC A1 and U+1F600 is F0 9F 98 80, so the BMP character sorts first. UTF-16
        // would put D83D (the high surrogate of U+1F600) first.
        assert_eq!(compare_utf8("\u{ff21}", "\u{1f600}"), Ordering::Less);
        assert_eq!(compare_utf8("a", "ab"), Ordering::Less);
        assert_eq!(compare_utf8("ab", "a"), Ordering::Greater);
        assert_eq!(compare_utf8("", ""), Ordering::Equal);
    }

    #[test]
    fn a_lone_surrogate_takes_the_replacement_character_bytes() {
        assert_eq!(utf8_of(JsText::IllFormed(&[0xd800])), "\u{fffd}".as_bytes());
        // A high and a low surrogate in order are a pair, which is a character.
        assert_eq!(
            utf8_of(JsText::IllFormed(&[0xd83d, 0xde00, 0xd800])),
            "\u{1f600}\u{fffd}".as_bytes()
        );
        assert_eq!(
            compare_js_utf8(JsText::IllFormed(&[0xd800]), JsText::Text("\u{fffd}")),
            Ordering::Equal
        );
    }
}
