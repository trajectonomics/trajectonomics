//! The name rule of ADR 0010, decision 3 (ported from `packages/sync-core/src/share-name.ts`). A name is
//! NFC text with no white space at either end, no character of the categories `Cc`, `Cf`, `Co`, `Zl`
//! or `Zp` (`Cs` cannot occur in a Rust string, so it holds by construction), and 1 to 64 code points.

use std::sync::LazyLock;

use regex::Regex;
use unicode_normalization::UnicodeNormalization;

/// The characters a name may not hold. `Cf` holds the bidirectional overrides and the zero-width joiners.
static FORBIDDEN_CHARACTER: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"[\p{Cc}\p{Cf}\p{Co}\p{Zl}\p{Zp}]").expect("a constant pattern is valid")
});

/// The white space JavaScript's `\s` and `String.prototype.trim` match: the ECMAScript WhiteSpace and
/// LineTerminator sets. It is not Rust's `char::is_whitespace`, which takes U+0085 and not U+FEFF.
pub fn is_js_space(character: char) -> bool {
    matches!(
        character,
        '\u{0009}'..='\u{000D}'
            | '\u{0020}'
            | '\u{00A0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200A}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202F}'
            | '\u{205F}'
            | '\u{3000}'
            | '\u{FEFF}'
    )
}

/// True when the text is a name the rule of ADR 0010, decision 3 allows (`isShareName`).
pub fn is_share_name(text: &str) -> bool {
    let normalized: String = text.nfc().collect();
    if normalized != text {
        return false;
    }
    if text.chars().next().is_some_and(is_js_space)
        || text.chars().next_back().is_some_and(is_js_space)
    {
        return false;
    }
    if FORBIDDEN_CHARACTER.is_match(text) {
        return false;
    }
    (1..=64).contains(&text.chars().count())
}

/// NFC, then with the white space at both ends removed: what a caller stores before it checks the name
/// (`normalizeShareName`).
pub fn normalize_share_name(text: &str) -> String {
    let normalized: String = text.nfc().collect();
    normalized.trim_matches(is_js_space).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_is_nfc_text_of_one_to_sixty_four_code_points() {
        assert!(is_share_name("Ana"));
        assert!(is_share_name("สมชาย"));
        assert!(is_share_name(&"a".repeat(64)));
        assert!(!is_share_name(""));
        assert!(!is_share_name(&"a".repeat(65)));
        // Sixty-four code points, each four bytes long: the count is code points, not bytes.
        assert!(is_share_name(&"\u{1F600}".repeat(64)));
        assert!(!is_share_name(&"\u{1F600}".repeat(65)));
    }

    #[test]
    fn a_name_is_refused_when_it_is_not_nfc() {
        // "é" as a letter and a combining accent is not the NFC form.
        assert!(!is_share_name("e\u{0301}"));
        assert!(is_share_name("\u{00E9}"));
    }

    #[test]
    fn a_name_has_no_white_space_at_either_end() {
        assert!(!is_share_name(" Ana"));
        assert!(!is_share_name("Ana "));
        assert!(!is_share_name("\u{FEFF}Ana"));
        assert!(!is_share_name("Ana\u{3000}"));
        // A space inside the name is kept.
        assert!(is_share_name("Ana Bo"));
    }

    #[test]
    fn the_forbidden_categories_are_refused() {
        // U+202E, a right-to-left override (Cf): the 65-code-point name and this one are the brief's cases.
        assert!(!is_share_name("Ana\u{202E}Bo"));
        // A zero-width joiner (Cf), a control (Cc), a private-use character (Co) and the two separators.
        assert!(!is_share_name("A\u{200D}na"));
        assert!(!is_share_name("A\u{0007}na"));
        assert!(!is_share_name("A\u{E000}na"));
        assert!(!is_share_name("A\u{2028}na"));
        assert!(!is_share_name("A\u{2029}na"));
    }

    #[test]
    fn a_probe_at_the_unicode_pin_is_refused() {
        // U+13439 EGYPTIAN HIEROGLYPH INSERT AT MIDDLE: category Cf, assigned in Unicode 15.0, the newest
        // Cf assigned at or before the pinned Unicode 16.0.0 (no Cf was added in 15.1 or 16.0.0). Tables
        // older than 15.0 read it as unassigned (Cn) and would accept the name, so this catches a category
        // drift below 15.0 only — nothing here catches an upward drift (ADR 0010, decision 3). The name is
        // NFC and has no edge white space, so only the category refuses it.
        assert!(!is_share_name("A\u{13439}na"));
    }

    #[test]
    fn an_nfc_probe_at_the_unicode_pin_is_refused() {
        // The pair composes to U+105C9 only from Unicode 16.0.0, which added 20 canonical decompositions
        // (the reason 16.0.0 is the NFC pin; the decompositions are unchanged in 17.0 and 18.0.0). Tables
        // older than 16.0.0 leave the pair decomposed, and a decomposed name is not NFC, so only the NFC
        // check refuses it — the composed character on its own is accepted.
        assert!(!is_share_name("A\u{105D2}\u{0307}na"));
        assert!(is_share_name("A\u{105C9}na"));
    }

    #[test]
    fn normalize_takes_nfc_then_trims_the_javascript_white_space() {
        assert_eq!(normalize_share_name("  Ana\u{FEFF}"), "Ana");
        assert_eq!(normalize_share_name("e\u{0301}"), "\u{00E9}");
        // U+0085 is white space to Rust but not to JavaScript, so it stays.
        assert_eq!(normalize_share_name("\u{0085}Ana"), "\u{0085}Ana");
    }

    #[test]
    fn js_space_is_the_ecmascript_set() {
        assert!(is_js_space('\u{FEFF}'));
        assert!(!is_js_space('\u{0085}'));
        assert!(is_js_space('\u{00A0}'));
        assert!(!is_js_space('a'));
    }
}
