//! A transaction's shape, derived from its legs and their accounts (ported from
//! `packages/sync-core/src/shape.ts`; ADR 0006, decision 4). The stored `shape` is only a hint, so a
//! device uses this result.

use std::collections::HashSet;

use super::jcs::{JsText, JsonValue};
use super::ledger::{AccountIndex, AccountInfo, DEDUCTION_KINDS, is_known_currency, parse_amount};
use super::ledger_legs::{LegParts, account_of, leg_parts};

/// How an app may show a transaction (ADR 0006, decision 4).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Shape {
    Simple,
    Transfer,
    Salary,
    Split,
}

impl Shape {
    /// The shape's TypeScript spelling.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Simple => "simple",
            Self::Transfer => "transfer",
            Self::Salary => "salary",
            Self::Split => "split",
        }
    }
}

/// A leg placed on its account.
struct Placed<'a> {
    parts: LegParts<'a>,
    info: &'a AccountInfo,
}

/// Derives a transaction's shape from its legs (`legs` as read from the record) and their accounts.
/// A leg that is not an object of three strings, a leg on an account not in `accounts`, and a second
/// leg on an account the transaction already uses all make the shape `split`. The caller reports the
/// unknown account.
pub fn shape_of(legs: &[JsonValue], accounts: &AccountIndex) -> Shape {
    let Some(parts) = legs
        .iter()
        .map(leg_parts)
        .collect::<Option<Vec<LegParts>>>()
    else {
        return Shape::Split;
    };
    let distinct: HashSet<JsText> = parts.iter().map(|part| part.account).collect();
    if distinct.len() != parts.len() {
        return Shape::Split;
    }
    let mut placed = Vec::with_capacity(parts.len());
    for part in parts {
        let Some(info) = part
            .account
            .as_str()
            .and_then(|name| account_of(accounts, name))
        else {
            return Shape::Split;
        };
        placed.push(Placed { parts: part, info });
    }
    if placed.len() == 2 {
        return two_leg_shape(&placed).unwrap_or(Shape::Split);
    }
    if is_salary(&placed) {
        Shape::Salary
    } else {
        Shape::Split
    }
}

/// A transfer between two wallets, or a simple entry of a wallet against a category.
fn two_leg_shape(placed: &[Placed]) -> Option<Shape> {
    let wallets = placed.iter().filter(|p| is_wallet(p.info)).count();
    let categories = placed.iter().filter(|p| is_category(p.info)).count();
    if wallets == 2 {
        Some(Shape::Transfer)
    } else if wallets == 1 && categories == 1 {
        Some(Shape::Simple)
    } else {
        None
    }
}

/// A salary: the deduction legs are picked by kind, whatever their type, and must be positive. The
/// rest is exactly one `asset` leg (net pay) and one `income` leg of kind `salary` (gross pay), which
/// must be negative.
fn is_salary(placed: &[Placed]) -> bool {
    let deductions: Vec<&Placed> = placed.iter().filter(|p| is_deduction(p.info)).collect();
    let pay: Vec<&Placed> = placed.iter().filter(|p| !is_deduction(p.info)).collect();
    let gross: Vec<&Placed> = pay
        .iter()
        .copied()
        .filter(|p| p.info.account_type.as_deref() == Some("income"))
        .collect();
    let net: Vec<&Placed> = pay
        .iter()
        .copied()
        .filter(|p| p.info.account_type.as_deref() == Some("asset"))
        .collect();
    if deductions.is_empty() || pay.len() != 2 || gross.len() != 1 || net.len() != 1 {
        return false;
    }
    let (Some(gross), Some(net)) = (gross.first(), net.first()) else {
        return false;
    };
    gross.info.kind.as_deref() == Some("salary")
        && sign_of(&gross.parts) < 0
        && sign_of(&net.parts) > 0
        && deductions.iter().all(|p| sign_of(&p.parts) > 0)
}

fn is_deduction(info: &AccountInfo) -> bool {
    info.kind
        .as_deref()
        .is_some_and(|kind| DEDUCTION_KINDS.contains(&kind))
}

fn is_wallet(info: &AccountInfo) -> bool {
    matches!(info.account_type.as_deref(), Some("asset" | "liability"))
}

fn is_category(info: &AccountInfo) -> bool {
    matches!(info.account_type.as_deref(), Some("income" | "expense"))
}

/// The sign of a leg's amount: `-1`, `0` or `1`. A leg with no valid amount or an unknown currency
/// has sign `0`.
fn sign_of(parts: &LegParts) -> i64 {
    let Some(currency) = parts
        .currency
        .as_str()
        .filter(|code| is_known_currency(code))
    else {
        return 0;
    };
    match parts.amount.as_str() {
        Some(amount) => match parse_amount(amount, currency) {
            Ok(Some(minor)) => minor.signum(),
            _ => 0,
        },
        None => 0,
    }
}

#[cfg(test)]
mod tests {
    use super::super::jcs::object;
    use super::*;

    fn info(account_type: &str, kind: Option<&str>, currency: &str) -> AccountInfo {
        AccountInfo {
            account_type: Some(account_type.to_string()),
            currency: Some(currency.to_string()),
            kind: kind.map(str::to_string),
        }
    }

    fn leg(account: &str, amount: &str) -> JsonValue {
        object(vec![
            ("account", JsonValue::Str(account.to_string())),
            ("amount", JsonValue::Str(amount.to_string())),
            ("currency", JsonValue::Str("THB".to_string())),
        ])
    }

    fn accounts() -> AccountIndex {
        AccountIndex::from([
            ("kbank".to_string(), info("asset", Some("bank"), "THB")),
            ("savings".to_string(), info("asset", Some("bank"), "THB")),
            ("card".to_string(), info("liability", Some("card"), "THB")),
            ("food".to_string(), info("expense", Some("food"), "THB")),
            ("salary".to_string(), info("income", Some("salary"), "THB")),
            (
                "tax".to_string(),
                info("expense", Some("tax-withheld"), "THB"),
            ),
            (
                "sso".to_string(),
                info("expense", Some("social-security"), "THB"),
            ),
            (
                "pvd".to_string(),
                info("expense", Some("provident-fund"), "THB"),
            ),
            (
                "other".to_string(),
                info("expense", Some("other-deduction"), "THB"),
            ),
            ("equity".to_string(), info("equity", None, "THB")),
        ])
    }

    #[test]
    fn a_wallet_against_a_category_is_simple() {
        let legs = [leg("kbank", "-120.00"), leg("food", "120.00")];
        assert_eq!(shape_of(&legs, &accounts()), Shape::Simple);
    }

    #[test]
    fn two_wallets_are_a_transfer_and_two_categories_are_split() {
        let transfer = [leg("kbank", "-50.00"), leg("savings", "50.00")];
        assert_eq!(shape_of(&transfer, &accounts()), Shape::Transfer);
        let categories = [leg("food", "-50.00"), leg("tax", "50.00")];
        assert_eq!(shape_of(&categories, &accounts()), Shape::Split);
    }

    #[test]
    fn a_salary_with_its_deductions_is_salary() {
        let legs = [
            leg("salary", "-50000.00"),
            leg("kbank", "44500.00"),
            leg("tax", "2750.00"),
            leg("sso", "750.00"),
            leg("pvd", "2000.00"),
        ];
        assert_eq!(shape_of(&legs, &accounts()), Shape::Salary);
    }

    #[test]
    fn a_salary_with_a_wrong_sign_or_no_deduction_is_split() {
        let wrong_sign = [
            leg("salary", "50000.00"),
            leg("kbank", "-44500.00"),
            leg("tax", "2750.00"),
            leg("sso", "2750.00"),
        ];
        assert_eq!(shape_of(&wrong_sign, &accounts()), Shape::Split);
        let no_deduction = [
            leg("salary", "-50000.00"),
            leg("kbank", "44500.00"),
            leg("food", "5500.00"),
        ];
        assert_eq!(shape_of(&no_deduction, &accounts()), Shape::Split);
    }

    #[test]
    fn a_leg_on_an_unlisted_account_or_a_repeated_account_is_split() {
        let unlisted = [leg("kbank", "-1.00"), leg("missing", "1.00")];
        assert_eq!(shape_of(&unlisted, &accounts()), Shape::Split);
        let repeated = [leg("kbank", "-1.00"), leg("kbank", "1.00")];
        assert_eq!(shape_of(&repeated, &accounts()), Shape::Split);
    }

    #[test]
    fn a_leg_that_is_not_three_strings_is_split() {
        let array = JsonValue::Array(vec![JsonValue::Str("kbank".to_string())]);
        let bad_currency = object(vec![
            ("account", JsonValue::Str("kbank".to_string())),
            ("amount", JsonValue::Str("-1.00".to_string())),
            ("currency", JsonValue::Array(vec![])),
        ]);
        let legs = [bad_currency, leg("food", "1.00")];
        assert_eq!(shape_of(&legs, &accounts()), Shape::Split);
        assert_eq!(
            shape_of(&[array, leg("food", "1.00")], &accounts()),
            Shape::Split
        );
        assert_eq!(shape_of(&[], &accounts()), Shape::Split);
    }

    #[test]
    fn a_leg_with_a_bad_amount_is_zero_in_a_salary_check() {
        let legs = [
            leg("salary", "-50000"),
            leg("kbank", "44500.00"),
            leg("tax", "2750.00"),
            leg("sso", "750.00"),
            leg("pvd", "2000.00"),
        ];
        assert_eq!(shape_of(&legs, &accounts()), Shape::Split);
    }

    #[test]
    fn a_shape_has_its_spelling() {
        assert_eq!(Shape::Simple.as_str(), "simple");
        assert_eq!(Shape::Transfer.as_str(), "transfer");
        assert_eq!(Shape::Salary.as_str(), "salary");
        assert_eq!(Shape::Split.as_str(), "split");
    }

    #[test]
    fn an_account_with_no_kind_or_type_is_neither_a_wallet_nor_a_deduction() {
        let blank = AccountInfo::default();
        assert!(!is_wallet(&blank));
        assert!(!is_category(&blank));
        assert!(!is_deduction(&blank));
        assert!(!is_wallet(&info("equity", None, "THB")));
    }
}
