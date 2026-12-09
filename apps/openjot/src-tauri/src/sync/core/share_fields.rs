//! The field checks of the sharing records (ported from `packages/sync-core/src/share-fields.ts`; ADR 0010,
//! decision 6). A problem here names a field as text, because `keysProblems` names the unknown keys of the
//! record as the input spells them, so a [`ShareProblem`] is the ledger's `Problem` with an owned field.

use std::sync::LazyLock;

use regex::Regex;

use super::base64url::from_base64url;
use super::jcs::{JsText, JsonObject, JsonValue, safe_integer, text_of};
use super::ledger::{is_known_currency, parse_amount};
use super::ledger_problem::ProblemCode;
use super::log_entry::{hex_of_length, hex_text_of_length};
use super::wire_fields::member;

/// One problem with a sharing record: its code, and the field it names when it names one. An unknown key of
/// the record is named by the input, so the field is text (`Problem` in TypeScript).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ShareProblem {
    pub code: ProblemCode,
    pub field: Option<String>,
}

/// A `bad-field` problem naming a record field, or `id` for the record's id (`badField`).
pub fn bad_field(key: &str) -> ShareProblem {
    ShareProblem {
        code: ProblemCode::BadField,
        field: Some(key.to_string()),
    }
}

/// The problems for keys the type does not name, and for named keys it requires and lacks. The missing keys
/// come first, in the order they are required, then the unknown keys in `Object.keys` order (`keysProblems`).
pub fn keys_problems(
    values: &JsonObject,
    required: &[&str],
    optional: &[&str],
) -> Vec<ShareProblem> {
    let missing = required
        .iter()
        .copied()
        .filter(|key| !has_key(values, key))
        .map(bad_field);
    let unknown = js_key_order(values)
        .into_iter()
        .filter(|key| !required.contains(key) && !optional.contains(key))
        .map(bad_field);
    missing.chain(unknown).collect()
}

/// True when the object holds the key as its own member.
fn has_key(values: &JsonObject, key: &str) -> bool {
    values.iter().any(|(name, _)| name.as_str() == key)
}

/// The keys of an object in JavaScript's `Object.keys` order: the array-index keys in ascending order first,
/// then the others in the order they were read.
pub fn js_key_order(values: &JsonObject) -> Vec<&str> {
    let mut indexed: Vec<(u32, &str)> = Vec::new();
    let mut named: Vec<&str> = Vec::new();
    for (key, _) in values {
        match array_index(key) {
            Some(index) => indexed.push((index, key.as_str())),
            None => named.push(key.as_str()),
        }
    }
    indexed.sort_by_key(|(index, _)| *index);
    indexed
        .into_iter()
        .map(|(_, key)| key)
        .chain(named)
        .collect()
}

/// An array index: a canonical decimal below 2^32 - 1, which JavaScript orders first among an object's keys.
fn array_index(key: &str) -> Option<u32> {
    let canonical = key == "0" || (!key.is_empty() && !key.starts_with('0'));
    if !canonical || !key.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    key.parse::<u32>().ok().filter(|index| *index < u32::MAX)
}

/// Adds a problem when the field is present and fails its check. A missing field is `keys_problems`'s (`field`).
pub fn field(
    values: &JsonObject,
    key: &str,
    ok: impl Fn(&JsonValue) -> bool,
    problems: &mut Vec<ShareProblem>,
) {
    if let Some(value) = member(values, key) {
        if !ok(value) {
            problems.push(bad_field(key));
        }
    }
}

/// The currency as a known code, or `None` with a problem added. A missing currency is `keys_problems`'s
/// (`currencyProblems`). A currency that is not text is `bad-field`, and text that is not a known code is
/// `unknown-currency`, as the TypeScript gives them.
pub fn currency_problems(values: &JsonObject, problems: &mut Vec<ShareProblem>) -> Option<String> {
    let value = member(values, "currency")?;
    let Some(text) = text_of(value) else {
        problems.push(bad_field("currency"));
        return None;
    };
    match text.as_str() {
        Some(currency) if is_known_currency(currency) => Some(currency.to_string()),
        _ => {
            problems.push(ShareProblem {
                code: ProblemCode::UnknownCurrency,
                field: Some("currency".to_string()),
            });
            None
        }
    }
}

/// An amount field, which must parse in the currency at its minor units (`amountField`, ADR 0006).
pub fn amount_field(
    values: &JsonObject,
    key: &str,
    currency: &str,
    problems: &mut Vec<ShareProblem>,
) {
    if let Some(value) = member(values, key) {
        if amount_of(Some(value), currency).is_none() {
            problems.push(ShareProblem {
                code: ProblemCode::BadAmount,
                field: Some(key.to_string()),
            });
        }
    }
}

/// An amount as minor units: a text that parses in a known currency, or `None` (`amountOf`).
pub fn amount_of(value: Option<&JsonValue>, currency: &str) -> Option<i64> {
    let text = value.and_then(text_of)?.as_str()?;
    if !is_known_currency(currency) {
        return None;
    }
    parse_amount(text, currency).ok().flatten()
}

/// A calendar day as `YYYY-MM-DD`, which must name a real date (`isDay`, ADR 0010, decision 6).
pub fn is_day(value: &JsonValue) -> bool {
    static DAY: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$").expect("a constant pattern is valid")
    });
    let Some(text) = text_of(value).and_then(JsText::as_str) else {
        return false;
    };
    if !DAY.is_match(text) {
        return false;
    }
    let (Ok(year), Ok(month), Ok(day)) = (
        text[0..4].parse::<u32>(),
        text[5..7].parse::<u32>(),
        text[8..10].parse::<u32>(),
    ) else {
        return false;
    };
    (1..=12).contains(&month) && (1..=days_in(year, month)).contains(&day)
}

/// The days of a month, leap years included.
fn days_in(year: u32, month: u32) -> u32 {
    match month {
        2 => {
            if (year % 4 == 0 && year % 100 != 0) || year % 400 == 0 {
                29
            } else {
                28
            }
        }
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    }
}

/// A calendar month as `YYYY-MM` (`isMonth`).
pub fn is_month(text: &str) -> bool {
    static MONTH: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"^[0-9]{4}-(0[1-9]|1[0-2])$").expect("a constant pattern is valid")
    });
    MONTH.is_match(text)
}

/// A non-negative decimal with at most two fraction digits, such as `6` or `3.5` (`isMonthsText`, ADR 0010,
/// decision 6). Its digits are ASCII, as the TypeScript pattern's `\d` is.
pub fn is_months_text(value: &JsonValue) -> bool {
    static MONTHS: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$").expect("a constant pattern is valid")
    });
    text_of(value)
        .and_then(JsText::as_str)
        .is_some_and(|text| MONTHS.is_match(text))
}

/// Lowercase hex of exactly `bytes` bytes, for a value of a record (`isHex`).
pub fn is_hex_value(value: &JsonValue, bytes: usize) -> bool {
    hex_of_length(Some(value), bytes).is_some()
}

/// Lowercase hex of exactly `bytes` bytes, for a text the caller has read (`isHex`).
pub fn is_hex_text(text: &str, bytes: usize) -> bool {
    hex_text_of_length(JsText::Text(text), bytes).is_some()
}

/// Canonical unpadded base64url of exactly `bytes` bytes (`isBase64url`).
pub fn is_base64url(value: &JsonValue, bytes: usize) -> bool {
    secret_bytes_of(Some(value), bytes).is_some()
}

/// A positive safe integer, such as a count of milliseconds (`isPositiveInteger`).
pub fn is_positive_integer(value: &JsonValue) -> bool {
    safe_integer(value).is_some_and(|number| number > 0)
}

/// The bytes of a canonical base64url text of exactly `bytes` bytes, or `None` (`secretBytesOf`).
pub fn secret_bytes_of(value: Option<&JsonValue>, bytes: usize) -> Option<Vec<u8>> {
    value
        .and_then(text_of)?
        .as_str()
        .and_then(from_base64url)
        .filter(|decoded| decoded.len() == bytes)
}

/// True when a value is exactly the text `expected` (`value === expected`).
pub fn text_is(value: Option<&JsonValue>, expected: &str) -> bool {
    value.and_then(text_of).and_then(JsText::as_str) == Some(expected)
}

#[cfg(test)]
mod tests {
    use super::super::jcs::object;
    use super::*;

    #[test]
    fn unknown_keys_follow_javascript_key_order() {
        let values = match object(vec![
            ("b", JsonValue::Int(1)),
            ("10", JsonValue::Int(1)),
            ("2", JsonValue::Int(1)),
            ("a", JsonValue::Int(1)),
        ]) {
            JsonValue::Object(members) => members,
            _ => unreachable!("object() builds an object"),
        };
        assert_eq!(js_key_order(&values), vec!["2", "10", "b", "a"]);
        assert_eq!(array_index("01"), None);
        assert_eq!(array_index("0"), Some(0));
        assert_eq!(array_index("4294967295"), None);
    }

    #[test]
    fn a_day_is_a_real_date() {
        assert!(is_day(&JsonValue::Str("2028-02-29".to_string())));
        assert!(!is_day(&JsonValue::Str("2027-02-29".to_string())));
        assert!(!is_day(&JsonValue::Str("2027-13-01".to_string())));
        assert!(!is_day(&JsonValue::Str("2027-1-01".to_string())));
        // An ASCII digit only: an Arabic-Indic digit is not a digit here.
        assert!(!is_day(&JsonValue::Str("٢٠٢٧-01-01".to_string())));
    }

    #[test]
    fn a_months_text_has_at_most_two_fraction_digits() {
        assert!(is_months_text(&JsonValue::Str("3.5".to_string())));
        assert!(is_months_text(&JsonValue::Str("0".to_string())));
        assert!(!is_months_text(&JsonValue::Str("-1".to_string())));
        assert!(!is_months_text(&JsonValue::Str("1.234".to_string())));
        assert!(!is_months_text(&JsonValue::Str("01".to_string())));
    }

    #[test]
    fn a_missing_key_is_required_and_an_unknown_one_is_refused() {
        let values = match object(vec![("kind", JsonValue::Str("household".to_string()))]) {
            JsonValue::Object(members) => members,
            _ => unreachable!("object() builds an object"),
        };
        let problems = keys_problems(&values, &["kind", "name"], &[]);
        assert_eq!(problems, vec![bad_field("name")]);
    }

    #[test]
    fn a_currency_that_is_not_text_is_bad_field_and_an_unknown_code_is_unknown_currency() {
        let number = match object(vec![("currency", JsonValue::Int(1))]) {
            JsonValue::Object(members) => members,
            _ => unreachable!("object() builds an object"),
        };
        let mut problems = Vec::new();
        assert_eq!(currency_problems(&number, &mut problems), None);
        assert_eq!(problems, vec![bad_field("currency")]);
        let unknown = match object(vec![("currency", JsonValue::Str("XXX".to_string()))]) {
            JsonValue::Object(members) => members,
            _ => unreachable!("object() builds an object"),
        };
        let mut problems = Vec::new();
        assert_eq!(currency_problems(&unknown, &mut problems), None);
        assert_eq!(problems[0].code, ProblemCode::UnknownCurrency);
    }
}
