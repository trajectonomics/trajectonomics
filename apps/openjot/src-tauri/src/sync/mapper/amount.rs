//! Amounts as the shared ledger writes them (ADR 0006, decision 3): a decimal string with the currency's
//! minor digits, so THB 12000 satang is `"120.00"` and JPY 120 is `"120"`. The digit counts are
//! `core::currencies` (through `core::ledger`), and the parsing is the core's, so the mapper refuses
//! what the core refuses.

use crate::sync::core::jcs::MAX_SAFE_INTEGER;
use crate::sync::core::ledger::{minor_digits, parse_amount};

/// Why an amount could not be written or read.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AmountError {
    /// The currency has no minor-unit count.
    UnknownCurrency,
    /// The text is not an amount of this currency: the wrong digit count, a leading zero, `-0.00`, or a
    /// magnitude above 2^53 − 1 minor units.
    Malformed,
    /// The minor-unit count is outside ±(2^53 − 1), so no JSON integer or decimal string holds it.
    OutOfRange,
}

/// The decimal string of a minor-unit count. A zero is never negative, so `-0.00` is never written.
pub fn to_decimal(minor: i64, currency: &str) -> Result<String, AmountError> {
    let digits = minor_digits(currency).map_err(|_| AmountError::UnknownCurrency)?;
    if minor.unsigned_abs() > MAX_SAFE_INTEGER.unsigned_abs() {
        return Err(AmountError::OutOfRange);
    }
    let sign = if minor < 0 { "-" } else { "" };
    let magnitude = minor.unsigned_abs();
    if digits == 0 {
        return Ok(format!("{sign}{magnitude}"));
    }
    let scale = 10_u64.pow(digits);
    Ok(format!(
        "{sign}{}.{:0width$}",
        magnitude / scale,
        magnitude % scale,
        width = digits as usize
    ))
}

/// The minor-unit count of a decimal string, which must have exactly the currency's digits.
pub fn from_decimal(text: &str, currency: &str) -> Result<i64, AmountError> {
    match parse_amount(text, currency) {
        Ok(Some(minor)) => Ok(minor),
        Ok(None) => Err(AmountError::Malformed),
        Err(_) => Err(AmountError::UnknownCurrency),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn thai_baht_has_two_digits_and_keeps_its_sign() {
        assert_eq!(to_decimal(12_000, "THB").unwrap(), "120.00");
        assert_eq!(to_decimal(-12_005, "THB").unwrap(), "-120.05");
        assert_eq!(to_decimal(5, "THB").unwrap(), "0.05");
        assert_eq!(to_decimal(0, "THB").unwrap(), "0.00");
        assert_eq!(from_decimal("120.00", "THB").unwrap(), 12_000);
        assert_eq!(from_decimal("-120.05", "THB").unwrap(), -12_005);
    }

    #[test]
    fn yen_has_no_digits_and_a_three_digit_currency_has_three() {
        assert_eq!(to_decimal(120, "JPY").unwrap(), "120");
        assert_eq!(to_decimal(-7, "JPY").unwrap(), "-7");
        assert_eq!(to_decimal(1_234, "BHD").unwrap(), "1.234");
        assert_eq!(from_decimal("1.234", "BHD").unwrap(), 1_234);
        assert_eq!(from_decimal("120", "JPY").unwrap(), 120);
    }

    #[test]
    fn the_largest_safe_integer_round_trips_and_one_more_is_refused() {
        let max = MAX_SAFE_INTEGER;
        assert_eq!(to_decimal(max, "THB").unwrap(), "90071992547409.91");
        assert_eq!(to_decimal(-max, "THB").unwrap(), "-90071992547409.91");
        assert_eq!(from_decimal("90071992547409.91", "THB").unwrap(), max);
        assert_eq!(from_decimal("-90071992547409.91", "THB").unwrap(), -max);
        assert_eq!(
            to_decimal(max + 1, "THB").unwrap_err(),
            AmountError::OutOfRange
        );
        assert_eq!(
            to_decimal(-max - 1, "THB").unwrap_err(),
            AmountError::OutOfRange
        );
        assert_eq!(
            from_decimal("90071992547409.92", "THB").unwrap_err(),
            AmountError::Malformed
        );
    }

    #[test]
    fn negative_zero_and_a_bad_digit_count_are_refused() {
        assert_eq!(from_decimal("-0.00", "THB"), Err(AmountError::Malformed));
        assert_eq!(from_decimal("-0", "JPY"), Err(AmountError::Malformed));
        assert_eq!(from_decimal("120", "THB"), Err(AmountError::Malformed));
        assert_eq!(from_decimal("120.5", "THB"), Err(AmountError::Malformed));
        assert_eq!(from_decimal("120.000", "THB"), Err(AmountError::Malformed));
        assert_eq!(from_decimal("120.00", "JPY"), Err(AmountError::Malformed));
        assert_eq!(
            from_decimal("1.00", "XXX"),
            Err(AmountError::UnknownCurrency)
        );
        assert_eq!(to_decimal(1, "XXX"), Err(AmountError::UnknownCurrency));
    }
}
