//! The checks on one account's plain values (ported from `packages/sync-core/src/ledger-account.ts`;
//! ADR 0006, decision 2). `name`, `type` and `currency` are required. `<app>.<field>` fields are not checked.

use super::jcs::{JsonValue, text_of};
use super::ledger::{ACCOUNT_TYPES, is_known_currency};
use super::ledger_problem::{FieldType, Problem, ProblemCode, Validation, verdict};
use super::ledger_validate::check_field_types;

const ACCOUNT_FIELD_TYPES: [(&str, FieldType); 7] = [
    ("names", FieldType::TextMap),
    ("kind", FieldType::Text),
    ("parent", FieldType::Text),
    ("archived", FieldType::Boolean),
    ("entity", FieldType::Text),
    ("display", FieldType::Object),
    ("merged_into", FieldType::Text),
];

/// Checks one account's plain values. An unknown currency is reported as `unknown-currency`. Other
/// fields are type-checked when present.
pub fn validate_account(values: &JsonValue) -> Validation {
    let mut problems = Vec::new();
    if values.get("name").and_then(text_of).is_none() {
        problems.push(Problem::field(ProblemCode::BadField, "name"));
    }
    check_type(values, &mut problems);
    check_currency(values, &mut problems);
    check_field_types(values, &ACCOUNT_FIELD_TYPES, &mut problems);
    verdict(problems)
}

fn text_of_member<'a>(values: &'a JsonValue, name: &str) -> Option<&'a str> {
    values
        .get(name)
        .and_then(text_of)
        .and_then(|text| text.as_str())
}

fn check_type(values: &JsonValue, problems: &mut Vec<Problem>) {
    let known = text_of_member(values, "type").is_some_and(|kind| ACCOUNT_TYPES.contains(&kind));
    if !known {
        problems.push(Problem::field(ProblemCode::BadField, "type"));
    }
}

fn check_currency(values: &JsonValue, problems: &mut Vec<Problem>) {
    match values.get("currency").and_then(text_of) {
        None => problems.push(Problem::field(ProblemCode::BadField, "currency")),
        Some(currency) => {
            let known = currency.as_str().is_some_and(is_known_currency);
            if !known {
                problems.push(Problem::field(ProblemCode::UnknownCurrency, "currency"));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::jcs::object;
    use super::*;

    fn text(value: &str) -> JsonValue {
        JsonValue::Str(value.to_string())
    }

    fn account(overrides: Vec<(&str, JsonValue)>) -> JsonValue {
        let mut members: Vec<(String, JsonValue)> = vec![
            ("name".to_string(), text("KBank")),
            ("type".to_string(), text("asset")),
            ("currency".to_string(), text("THB")),
        ];
        for (key, value) in overrides {
            members.retain(|(name, _)| name != key);
            members.push((key.to_string(), value));
        }
        JsonValue::Object(members)
    }

    #[test]
    fn a_complete_account_is_valid() {
        let values = account(vec![
            ("kind", text("bank")),
            ("archived", JsonValue::Bool(false)),
            (
                "names",
                object(vec![("en", text("KBank")), ("th", text("กสิกร"))]),
            ),
        ]);
        assert_eq!(validate_account(&values), Ok(()));
    }

    #[test]
    fn the_required_fields_are_each_reported() {
        let missing_name = object(vec![("type", text("asset")), ("currency", text("THB"))]);
        assert_eq!(
            validate_account(&missing_name),
            Err(vec![Problem::field(ProblemCode::BadField, "name")])
        );
        let bad_type = account(vec![("type", text("cash"))]);
        assert_eq!(
            validate_account(&bad_type),
            Err(vec![Problem::field(ProblemCode::BadField, "type")])
        );
        let no_currency = object(vec![("name", text("a")), ("type", text("asset"))]);
        assert_eq!(
            validate_account(&no_currency),
            Err(vec![Problem::field(ProblemCode::BadField, "currency")])
        );
    }

    #[test]
    fn a_currency_that_is_not_a_code_is_unknown_currency() {
        let unknown = account(vec![("currency", text("XXX"))]);
        assert_eq!(
            validate_account(&unknown),
            Err(vec![Problem::field(
                ProblemCode::UnknownCurrency,
                "currency"
            )])
        );
        let not_text = account(vec![("currency", JsonValue::Int(764))]);
        assert_eq!(
            validate_account(&not_text),
            Err(vec![Problem::field(ProblemCode::BadField, "currency")])
        );
    }

    #[test]
    fn an_ill_formed_name_is_still_a_string() {
        let values = account(vec![("name", JsonValue::IllFormed(vec![0xd800]))]);
        assert_eq!(validate_account(&values), Ok(()));
    }

    #[test]
    fn an_optional_field_of_the_wrong_type_is_bad_field() {
        let values = account(vec![("names", object(vec![("en", JsonValue::Int(1))]))]);
        assert_eq!(
            validate_account(&values),
            Err(vec![Problem::field(ProblemCode::BadField, "names")])
        );
        let archived = account(vec![("archived", text("no"))]);
        assert_eq!(
            validate_account(&archived),
            Err(vec![Problem::field(ProblemCode::BadField, "archived")])
        );
    }
}
