//! The shared ledger's money rules (ported from `packages/sync-core/src/ledger.ts`; ADR 0006, decisions
//! 2 and 3, and cli ADR 0017). An amount is a decimal string with exactly the currency's minor digits,
//! and a leg is a signed amount, so the arithmetic is on whole minor units.

use std::collections::BTreeMap;

use super::currencies::CURRENCY_CODES;
use super::errors::{SyncError, SyncErrorCode};

/// The five account types of ADR 0006 and cli ADR 0017.
pub const ACCOUNT_TYPES: [&str; 5] = ["asset", "liability", "equity", "income", "expense"];

/// The deduction account kinds a salary transaction may carry (ADR 0006, decision 4).
pub const DEDUCTION_KINDS: [&str; 4] = [
    "tax-withheld",
    "social-security",
    "provident-fund",
    "other-deduction",
];

/// The largest magnitude an amount may have, in minor units: 2^53 − 1, the bound of a JS safe integer.
const MAX_MINOR: u128 = (1 << 53) - 1;

/// The account facts a transaction's legs need. Each one is the string the account's entry holds,
/// or `None` when the entry holds no string there (what TypeScript reads as `undefined`).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct AccountInfo {
    pub account_type: Option<String>,
    pub currency: Option<String>,
    pub kind: Option<String>,
}

/// Accounts by id. A leg whose account is absent here is on an unknown account.
pub type AccountIndex = BTreeMap<String, AccountInfo>;

/// The minor-unit count of an active currency code, or `None` for a code the table does not list.
pub fn minor_digits_of(currency: &str) -> Option<u32> {
    CURRENCY_CODES
        .iter()
        .find(|(_, rows)| {
            rows.iter()
                .any(|row| row.split(' ').any(|code| code == currency))
        })
        .map(|(digits, _)| *digits)
}

/// True for a currency code with a minor-unit count.
pub fn is_known_currency(currency: &str) -> bool {
    minor_digits_of(currency).is_some()
}

/// The minor-unit count of a currency. An unknown code is `unknown-currency`.
pub fn minor_digits(currency: &str) -> Result<u32, SyncError> {
    minor_digits_of(currency).ok_or_else(|| {
        SyncError::new(
            SyncErrorCode::UnknownCurrency,
            "the currency has no minor-unit count",
        )
    })
}

/// An amount in minor units, or `None` when the text is not a well-formed amount for the currency:
/// the wrong number of digits after the point, a leading zero, a negative zero (`-0.00`), or a
/// magnitude above 2^53 − 1 minor units. A zero amount is well formed and gives `Some(0)`.
pub fn parse_amount(amount: &str, currency: &str) -> Result<Option<i64>, SyncError> {
    let digits = minor_digits(currency)? as usize;
    let (negative, body) = match amount.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, amount),
    };
    let (whole, part) = if digits == 0 {
        (body, "")
    } else {
        match body.split_once('.') {
            Some((whole, part)) if part.len() == digits && is_digits(part) => (whole, part),
            _ => return Ok(None),
        }
    };
    if !is_whole(whole) {
        return Ok(None);
    }
    let mut minor: u128 = 0;
    for digit in whole.bytes().chain(part.bytes()) {
        minor = minor * 10 + u128::from(digit - b'0');
        if minor > MAX_MINOR {
            return Ok(None);
        }
    }
    if negative && minor == 0 {
        return Ok(None);
    }
    let magnitude = minor as i64;
    Ok(Some(if negative { -magnitude } else { magnitude }))
}

/// Digits only, at least one: the shape of a fraction.
fn is_digits(text: &str) -> bool {
    !text.is_empty() && text.bytes().all(|byte| byte.is_ascii_digit())
}

/// `0`, or digits with no leading zero: the shape of an amount's whole part.
fn is_whole(text: &str) -> bool {
    text == "0" || (is_digits(text) && !text.starts_with('0'))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_currency_has_its_minor_digit_count_or_none() {
        assert_eq!(minor_digits_of("THB"), Some(2));
        assert_eq!(minor_digits_of("JPY"), Some(0));
        assert_eq!(minor_digits_of("BHD"), Some(3));
        assert_eq!(minor_digits_of("CLF"), Some(4));
        assert_eq!(minor_digits_of("XXX"), None);
        assert_eq!(minor_digits_of("thb"), None);
        assert_eq!(minor_digits_of(""), None);
        assert!(is_known_currency("USD"));
        assert!(!is_known_currency("SDR"));
        assert_eq!(
            minor_digits("XTS").unwrap_err().code,
            SyncErrorCode::UnknownCurrency
        );
        assert_eq!(minor_digits("EUR").unwrap(), 2);
    }

    #[test]
    fn an_amount_has_exactly_the_minor_digits() {
        assert_eq!(parse_amount("120.00", "THB").unwrap(), Some(12_000));
        assert_eq!(parse_amount("-120.05", "THB").unwrap(), Some(-12_005));
        assert_eq!(parse_amount("0.00", "THB").unwrap(), Some(0));
        assert_eq!(parse_amount("0", "JPY").unwrap(), Some(0));
        assert_eq!(parse_amount("120", "JPY").unwrap(), Some(120));
        assert_eq!(parse_amount("1.2345", "CLF").unwrap(), Some(12_345));
        assert_eq!(parse_amount("1.2", "THB").unwrap(), None);
        assert_eq!(parse_amount("120", "THB").unwrap(), None);
        assert_eq!(parse_amount("1.234", "THB").unwrap(), None);
        assert_eq!(parse_amount("1.2.3", "THB").unwrap(), None);
        assert_eq!(parse_amount("1.2e2", "THB").unwrap(), None);
        assert_eq!(parse_amount("+1.00", "THB").unwrap(), None);
        assert_eq!(parse_amount(" 1.00", "THB").unwrap(), None);
        assert_eq!(parse_amount(".50", "THB").unwrap(), None);
        assert_eq!(parse_amount("", "THB").unwrap(), None);
        assert_eq!(parse_amount("-", "JPY").unwrap(), None);
        assert_eq!(parse_amount("1.00\n", "THB").unwrap(), None);
    }

    #[test]
    fn a_negative_zero_and_a_leading_zero_are_refused() {
        assert_eq!(parse_amount("-0.00", "THB").unwrap(), None);
        assert_eq!(parse_amount("-0", "JPY").unwrap(), None);
        assert_eq!(parse_amount("01.00", "THB").unwrap(), None);
        assert_eq!(parse_amount("00", "JPY").unwrap(), None);
    }

    #[test]
    fn an_amount_above_the_safe_integer_is_refused() {
        // 2^53 − 1 minor units is 90071992547409.91 THB.
        assert_eq!(
            parse_amount("90071992547409.91", "THB").unwrap(),
            Some(9_007_199_254_740_991)
        );
        assert_eq!(parse_amount("90071992547409.92", "THB").unwrap(), None);
        assert_eq!(
            parse_amount("-90071992547409.91", "THB").unwrap(),
            Some(-9_007_199_254_740_991)
        );
        assert_eq!(parse_amount("-90071992547409.92", "THB").unwrap(), None);
        let huge = "9".repeat(60);
        assert_eq!(parse_amount(&huge, "JPY").unwrap(), None);
    }

    #[test]
    fn an_unknown_currency_is_an_error_not_a_value() {
        assert_eq!(
            parse_amount("1.00", "XXX").unwrap_err().code,
            SyncErrorCode::UnknownCurrency
        );
    }
}
