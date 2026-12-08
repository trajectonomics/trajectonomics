//! Why a ledger record is invalid (ported from `packages/sync-core/src/ledger-problem.ts`; ADR 0006,
//! decision 6). The codes are stable: an app shows them as "Needs review" reasons, and the shared
//! vectors pin them. Validation never fails on bad data; it reports the problems it finds.

use super::jcs::{JsonValue, text_of};

/// Why a ledger record is invalid.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ProblemCode {
    BadDate,
    BadTime,
    BadField,
    BadLegs,
    BadLeg,
    UnknownCurrency,
    CurrencyMismatch,
    BadAmount,
    ZeroLeg,
    Unbalanced,
    UnknownAccount,
}

impl ProblemCode {
    /// The code's TypeScript spelling.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::BadDate => "bad-date",
            Self::BadTime => "bad-time",
            Self::BadField => "bad-field",
            Self::BadLegs => "bad-legs",
            Self::BadLeg => "bad-leg",
            Self::UnknownCurrency => "unknown-currency",
            Self::CurrencyMismatch => "currency-mismatch",
            Self::BadAmount => "bad-amount",
            Self::ZeroLeg => "zero-leg",
            Self::Unbalanced => "unbalanced",
            Self::UnknownAccount => "unknown-account",
        }
    }
}

/// One reason a record is invalid. `field` names a record field, and `leg` a leg's index.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Problem {
    pub code: ProblemCode,
    pub field: Option<&'static str>,
    pub leg: Option<usize>,
}

impl Problem {
    /// A problem with a field name.
    pub fn field(code: ProblemCode, field: &'static str) -> Self {
        Self {
            code,
            field: Some(field),
            leg: None,
        }
    }

    /// A problem with a leg's index.
    pub fn leg(code: ProblemCode, leg: usize) -> Self {
        Self {
            code,
            field: None,
            leg: Some(leg),
        }
    }
}

/// A validation outcome: `Ok` when valid, else the problems found.
pub type Validation = Result<(), Vec<Problem>>;

/// The type a field may hold. `Text` is a JavaScript string, `TextList` an array of strings, and
/// `TextMap` a plain object whose values are strings.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FieldType {
    Text,
    Boolean,
    Object,
    TextList,
    TextMap,
}

/// True when a present value has the type. An absent or `null` value is checked by the caller.
pub fn fits(value: &JsonValue, field_type: FieldType) -> bool {
    match field_type {
        FieldType::Text => text_of(value).is_some(),
        FieldType::Boolean => matches!(value, JsonValue::Bool(_)),
        FieldType::TextList => {
            matches!(value, JsonValue::Array(items) if items.iter().all(|item| text_of(item).is_some()))
        }
        FieldType::Object => matches!(value, JsonValue::Object(_)),
        FieldType::TextMap => matches!(
            value,
            JsonValue::Object(members) if members.iter().all(|(_, item)| text_of(item).is_some())
        ),
    }
}

/// The outcome for a list of problems: `Ok` when the list is empty.
pub fn verdict(problems: Vec<Problem>) -> Validation {
    if problems.is_empty() {
        Ok(())
    } else {
        Err(problems)
    }
}

#[cfg(test)]
mod tests {
    use super::super::jcs::JsonValue;
    use super::*;

    #[test]
    fn every_problem_code_has_its_spelling() {
        let pairs = [
            (ProblemCode::BadDate, "bad-date"),
            (ProblemCode::BadTime, "bad-time"),
            (ProblemCode::BadField, "bad-field"),
            (ProblemCode::BadLegs, "bad-legs"),
            (ProblemCode::BadLeg, "bad-leg"),
            (ProblemCode::UnknownCurrency, "unknown-currency"),
            (ProblemCode::CurrencyMismatch, "currency-mismatch"),
            (ProblemCode::BadAmount, "bad-amount"),
            (ProblemCode::ZeroLeg, "zero-leg"),
            (ProblemCode::Unbalanced, "unbalanced"),
            (ProblemCode::UnknownAccount, "unknown-account"),
        ];
        for (code, text) in pairs {
            assert_eq!(code.as_str(), text);
        }
    }

    #[test]
    fn each_field_type_accepts_its_values_and_refuses_the_rest() {
        let text = JsonValue::Str("x".to_string());
        assert!(fits(&text, FieldType::Text));
        assert!(!fits(&JsonValue::Int(1), FieldType::Text));
        assert!(fits(&JsonValue::IllFormed(vec![0xd800]), FieldType::Text));
        assert!(fits(&JsonValue::Bool(true), FieldType::Boolean));
        assert!(!fits(&JsonValue::Null, FieldType::Boolean));
        assert!(fits(&JsonValue::Object(vec![]), FieldType::Object));
        assert!(!fits(&JsonValue::Array(vec![]), FieldType::Object));
        let list = JsonValue::Array(vec![text.clone(), text.clone()]);
        assert!(fits(&list, FieldType::TextList));
        assert!(fits(&JsonValue::Array(vec![]), FieldType::TextList));
        assert!(!fits(
            &JsonValue::Array(vec![JsonValue::Int(1)]),
            FieldType::TextList
        ));
        let map = JsonValue::Object(vec![("en".to_string(), text.clone())]);
        assert!(fits(&map, FieldType::TextMap));
        assert!(fits(&JsonValue::Object(vec![]), FieldType::TextMap));
        assert!(!fits(
            &JsonValue::Object(vec![("en".to_string(), JsonValue::Null)]),
            FieldType::TextMap
        ));
        assert!(!fits(&JsonValue::Array(vec![]), FieldType::TextMap));
    }

    #[test]
    fn no_problems_is_ok_and_some_problems_are_kept_in_order() {
        assert_eq!(verdict(vec![]), Ok(()));
        let problems = vec![
            Problem::field(ProblemCode::BadDate, "date"),
            Problem::leg(ProblemCode::BadAmount, 2),
        ];
        assert_eq!(verdict(problems.clone()), Err(problems));
    }
}
