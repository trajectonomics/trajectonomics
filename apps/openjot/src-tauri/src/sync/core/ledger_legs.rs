//! The legs of a transaction (ported from `packages/sync-core/src/ledger-legs.ts`): their shape, their
//! amounts, the zero legs, and the balance of each currency. A leg is read from its JSON, so each of
//! its three strings is checked as TypeScript checks it.

use std::collections::BTreeMap;

use super::errors::SyncError;
use super::jcs::{JsText, JsonValue, text_of};
use super::ledger::{AccountIndex, AccountInfo, is_known_currency, parse_amount};
use super::ledger_problem::{Problem, ProblemCode};

/// A leg's three strings: the account, the amount and the currency.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LegParts<'a> {
    pub account: JsText<'a>,
    pub amount: JsText<'a>,
    pub currency: JsText<'a>,
}

/// The parts of a leg that is an object with three strings, or `None` for any other leg.
pub fn leg_parts(leg: &JsonValue) -> Option<LegParts<'_>> {
    if !matches!(leg, JsonValue::Object(_)) {
        return None;
    }
    Some(LegParts {
        account: text_of(leg.get("account")?)?,
        amount: text_of(leg.get("amount")?)?,
        currency: text_of(leg.get("currency")?)?,
    })
}

/// Checks the legs of a transaction: shape, amounts, zero legs and the per-currency balance. `legs`
/// is the transaction's `legs` member as it was read, and `accounts` is `None` to skip the account check.
pub fn check_legs(
    legs: Option<&JsonValue>,
    accounts: Option<&AccountIndex>,
    problems: &mut Vec<Problem>,
) -> Result<(), SyncError> {
    let items = match legs {
        Some(JsonValue::Array(items)) if items.len() >= 2 => items,
        _ => {
            problems.push(Problem::field(ProblemCode::BadLegs, "legs"));
            return Ok(());
        }
    };
    let mut totals: BTreeMap<&str, i128> = BTreeMap::new();
    let mut every = true;
    for (index, leg) in items.iter().enumerate() {
        match check_leg(leg, index, accounts, problems)? {
            Some((currency, minor)) => {
                *totals.entry(currency).or_insert(0) += i128::from(minor);
            }
            None => every = false,
        }
    }
    if every && totals.values().any(|total| *total != 0) {
        problems.push(Problem::field(ProblemCode::Unbalanced, "legs"));
    }
    Ok(())
}

/// One leg: its problems, and its currency and minor units when it has a valid amount.
fn check_leg<'a>(
    leg: &'a JsonValue,
    index: usize,
    accounts: Option<&AccountIndex>,
    problems: &mut Vec<Problem>,
) -> Result<Option<(&'a str, i64)>, SyncError> {
    let Some(parts) = leg_parts(leg) else {
        problems.push(Problem::leg(ProblemCode::BadLeg, index));
        return Ok(None);
    };
    let listed: Option<&AccountInfo> = match accounts {
        Some(accounts) => parts
            .account
            .as_str()
            .and_then(|name| account_of(accounts, name)),
        None => None,
    };
    if accounts.is_some() && listed.is_none() {
        problems.push(Problem::leg(ProblemCode::UnknownAccount, index));
    }
    let Some(currency) = parts
        .currency
        .as_str()
        .filter(|code| is_known_currency(code))
    else {
        problems.push(Problem::leg(ProblemCode::UnknownCurrency, index));
        return Ok(None);
    };
    if let Some(account) = listed {
        if account.currency.as_deref() != Some(currency) {
            problems.push(Problem::leg(ProblemCode::CurrencyMismatch, index));
        }
    }
    let minor = match parts.amount.as_str() {
        Some(amount) => parse_amount(amount, currency)?,
        None => None,
    };
    let Some(minor) = minor else {
        problems.push(Problem::leg(ProblemCode::BadAmount, index));
        return Ok(None);
    };
    if minor == 0 {
        problems.push(Problem::leg(ProblemCode::ZeroLeg, index));
    }
    Ok(Some((currency, minor)))
}

/// The account a name lists, or `None` when the name is not listed.
pub fn account_of<'a>(accounts: &'a AccountIndex, name: &str) -> Option<&'a AccountInfo> {
    accounts.get(name)
}

#[cfg(test)]
mod tests {
    use super::super::jcs::object;
    use super::*;

    fn leg(account: &str, amount: &str, currency: &str) -> JsonValue {
        object(vec![
            ("account", JsonValue::Str(account.to_string())),
            ("amount", JsonValue::Str(amount.to_string())),
            ("currency", JsonValue::Str(currency.to_string())),
        ])
    }

    fn accounts() -> AccountIndex {
        let info = |account_type: &str, currency: &str| AccountInfo {
            account_type: Some(account_type.to_string()),
            currency: Some(currency.to_string()),
            kind: None,
        };
        AccountIndex::from([
            ("bank".to_string(), info("asset", "THB")),
            ("food".to_string(), info("expense", "THB")),
            ("yen".to_string(), info("asset", "JPY")),
        ])
    }

    fn check(legs: &JsonValue, accounts: Option<&AccountIndex>) -> Vec<Problem> {
        let mut problems = Vec::new();
        check_legs(Some(legs), accounts, &mut problems).unwrap();
        problems
    }

    #[test]
    fn a_balanced_pair_has_no_problems() {
        let legs = JsonValue::Array(vec![
            leg("bank", "-120.00", "THB"),
            leg("food", "120.00", "THB"),
        ]);
        assert!(check(&legs, Some(&accounts())).is_empty());
    }

    #[test]
    fn a_leg_that_is_not_an_object_of_three_strings_is_bad_leg() {
        let legs = JsonValue::Array(vec![
            JsonValue::Int(1),
            object(vec![
                ("account", JsonValue::Str("bank".to_string())),
                ("amount", JsonValue::Int(1)),
                ("currency", JsonValue::Str("THB".to_string())),
            ]),
        ]);
        let problems = check(&legs, None);
        assert_eq!(
            problems,
            vec![
                Problem::leg(ProblemCode::BadLeg, 0),
                Problem::leg(ProblemCode::BadLeg, 1)
            ]
        );
    }

    #[test]
    fn legs_that_are_not_a_list_of_two_or_more_are_bad_legs() {
        let mut problems = Vec::new();
        check_legs(None, None, &mut problems).unwrap();
        check_legs(
            Some(&JsonValue::Array(vec![leg("bank", "1.00", "THB")])),
            None,
            &mut problems,
        )
        .unwrap();
        check_legs(Some(&JsonValue::Str("x".to_string())), None, &mut problems).unwrap();
        assert_eq!(problems.len(), 3);
        assert!(problems.iter().all(|p| p.code == ProblemCode::BadLegs));
    }

    #[test]
    fn an_unlisted_account_and_a_currency_mismatch_are_both_reported() {
        let legs = JsonValue::Array(vec![
            leg("yen", "-100.00", "THB"),
            leg("missing", "100.00", "THB"),
        ]);
        let problems = check(&legs, Some(&accounts()));
        assert_eq!(
            problems,
            vec![
                Problem::leg(ProblemCode::CurrencyMismatch, 0),
                Problem::leg(ProblemCode::UnknownAccount, 1),
            ]
        );
    }

    #[test]
    fn an_unknown_currency_stops_that_leg_and_skips_the_balance() {
        let legs = JsonValue::Array(vec![
            leg("bank", "-1.00", "XXX"),
            leg("food", "1.00", "THB"),
        ]);
        assert_eq!(
            check(&legs, None),
            vec![Problem::leg(ProblemCode::UnknownCurrency, 0)]
        );
    }

    #[test]
    fn a_bad_amount_and_a_zero_leg_are_reported_per_leg() {
        let legs = JsonValue::Array(vec![
            leg("bank", "1", "THB"),
            leg("food", "0.00", "THB"),
            leg("food", "-0.00", "THB"),
        ]);
        assert_eq!(
            check(&legs, None),
            vec![
                Problem::leg(ProblemCode::BadAmount, 0),
                Problem::leg(ProblemCode::ZeroLeg, 1),
                Problem::leg(ProblemCode::BadAmount, 2),
            ]
        );
    }

    #[test]
    fn an_unbalanced_currency_is_reported_once_for_the_transaction() {
        let legs = JsonValue::Array(vec![
            leg("bank", "-120.00", "THB"),
            leg("food", "100.00", "THB"),
        ]);
        assert_eq!(
            check(&legs, None),
            vec![Problem::field(ProblemCode::Unbalanced, "legs")]
        );
    }

    #[test]
    fn a_leg_with_a_list_as_its_currency_is_bad_leg() {
        let legs = JsonValue::Array(vec![
            object(vec![
                ("account", JsonValue::Str("bank".to_string())),
                ("amount", JsonValue::Str("-1.00".to_string())),
                (
                    "currency",
                    JsonValue::Array(vec![JsonValue::Str("THB".to_string())]),
                ),
            ]),
            leg("food", "1.00", "THB"),
        ]);
        assert_eq!(
            check(&legs, None),
            vec![Problem::leg(ProblemCode::BadLeg, 0)]
        );
    }

    #[test]
    fn an_ill_formed_string_is_a_string_that_matches_nothing() {
        let legs = JsonValue::Array(vec![
            object(vec![
                ("account", JsonValue::IllFormed(vec![0xd800])),
                ("amount", JsonValue::Str("-1.00".to_string())),
                ("currency", JsonValue::Str("THB".to_string())),
            ]),
            object(vec![
                ("account", JsonValue::Str("food".to_string())),
                ("amount", JsonValue::IllFormed(vec![0xd800])),
                ("currency", JsonValue::Str("THB".to_string())),
            ]),
        ]);
        assert_eq!(
            check(&legs, Some(&accounts())),
            vec![
                Problem::leg(ProblemCode::UnknownAccount, 0),
                Problem::leg(ProblemCode::BadAmount, 1),
            ]
        );
    }

    #[test]
    fn an_account_entry_with_no_currency_mismatches_any_leg() {
        let mut index = accounts();
        index.insert(
            "no-currency".to_string(),
            AccountInfo {
                account_type: Some("asset".to_string()),
                currency: None,
                kind: None,
            },
        );
        let legs = JsonValue::Array(vec![
            leg("no-currency", "-1.00", "THB"),
            leg("food", "1.00", "THB"),
        ]);
        assert_eq!(
            check(&legs, Some(&index)),
            vec![Problem::leg(ProblemCode::CurrencyMismatch, 0)]
        );
    }
}
