//! The checks on one transaction's plain values (ported from `packages/sync-core/src/ledger-validate.ts`;
//! ADR 0006, decision 3). Unknown fields and `<app>.<field>` fields are not checked.

use super::errors::SyncError;
use super::jcs::{JsonValue, text_of};
use super::ledger::AccountIndex;
use super::ledger_legs::check_legs;
use super::ledger_problem::{FieldType, Problem, ProblemCode, Validation, fits, verdict};

const TRANSACTION_FIELD_TYPES: [(&str, FieldType); 7] = [
    ("entity", FieldType::Text),
    ("memo", FieldType::Text),
    ("payee", FieldType::Text),
    ("external_ref", FieldType::Text),
    ("shape", FieldType::Text),
    ("tags", FieldType::TextList),
    ("deleted", FieldType::Boolean),
];

/// Checks one transaction's plain values. With `accounts`, a leg on an account that is not listed
/// is reported too. Pass `None` to skip the account check.
pub fn validate_transaction(
    values: &JsonValue,
    accounts: Option<&AccountIndex>,
) -> Result<Validation, SyncError> {
    let mut problems = Vec::new();
    if !is_calendar_date(values.get("date")) {
        problems.push(Problem::field(ProblemCode::BadDate, "date"));
    }
    match values.get("time") {
        None | Some(JsonValue::Null) => {}
        Some(time) if is_time_of_day(time) => {}
        Some(_) => problems.push(Problem::field(ProblemCode::BadTime, "time")),
    }
    check_field_types(values, &TRANSACTION_FIELD_TYPES, &mut problems);
    check_legs(values.get("legs"), accounts, &mut problems)?;
    Ok(verdict(problems))
}

/// Checks a table of field types against the values that are present. An absent value passes, and so
/// does `null`, which clears an optional field, except on a boolean, which must be `true` or `false`.
/// A required field is checked by its caller.
pub fn check_field_types(
    values: &JsonValue,
    types: &[(&'static str, FieldType)],
    problems: &mut Vec<Problem>,
) {
    for (name, field_type) in types {
        let Some(value) = values.get(name) else {
            continue;
        };
        let cleared = matches!(value, JsonValue::Null) && *field_type != FieldType::Boolean;
        if !cleared && !fits(value, *field_type) {
            problems.push(Problem::field(ProblemCode::BadField, name));
        }
    }
}

/// A calendar date, `YYYY-MM-DD`, that exists.
fn is_calendar_date(value: Option<&JsonValue>) -> bool {
    let Some(text) = value.and_then(text_of).and_then(|text| text.as_str()) else {
        return false;
    };
    let bytes = text.as_bytes();
    let [y1, y2, y3, y4, b'-', m1, m2, b'-', d1, d2] = bytes else {
        return false;
    };
    let digits = [y1, y2, y3, y4, m1, m2, d1, d2];
    if !digits.iter().all(|byte| byte.is_ascii_digit()) {
        return false;
    }
    let number = |high: &u8, low: &u8| u32::from(high - b'0') * 10 + u32::from(low - b'0');
    let year = number(y1, y2) * 100 + number(y3, y4);
    let month = number(m1, m2);
    let day = number(d1, d2);
    (1..=12).contains(&month) && (1..=days_in_month(year, month)).contains(&day)
}

fn days_in_month(year: u32, month: u32) -> u32 {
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

/// A time of day, `HH:MM`, from `00:00` to `23:59`.
fn is_time_of_day(value: &JsonValue) -> bool {
    let Some(text) = text_of(value).and_then(|text| text.as_str()) else {
        return false;
    };
    let [h1, h2, b':', m1, m2] = text.as_bytes() else {
        return false;
    };
    if ![h1, h2, m1, m2].iter().all(|byte| byte.is_ascii_digit()) {
        return false;
    }
    let hour = u32::from(h1 - b'0') * 10 + u32::from(h2 - b'0');
    let minute = u32::from(m1 - b'0') * 10 + u32::from(m2 - b'0');
    hour <= 23 && minute <= 59
}

#[cfg(test)]
mod tests {
    use super::super::jcs::object;
    use super::*;

    fn text(value: &str) -> JsonValue {
        JsonValue::Str(value.to_string())
    }

    fn leg(account: &str, amount: &str, currency: &str) -> JsonValue {
        object(vec![
            ("account", text(account)),
            ("amount", text(amount)),
            ("currency", text(currency)),
        ])
    }

    /// A transaction that is valid, with the given members replaced or added.
    fn transaction(overrides: Vec<(&str, JsonValue)>) -> JsonValue {
        let mut members: Vec<(String, JsonValue)> = vec![
            ("date".to_string(), text("2026-12-07")),
            (
                "legs".to_string(),
                JsonValue::Array(vec![
                    leg("bank", "-1.00", "THB"),
                    leg("food", "1.00", "THB"),
                ]),
            ),
        ];
        for (key, value) in overrides {
            members.retain(|(name, _)| name != key);
            members.push((key.to_string(), value));
        }
        JsonValue::Object(members)
    }

    #[test]
    fn a_valid_transaction_has_no_problems() {
        assert_eq!(
            validate_transaction(&transaction(vec![]), None).unwrap(),
            Ok(())
        );
    }

    #[test]
    fn calendar_dates_must_exist_including_leap_days() {
        for (date, valid) in [
            ("2026-12-31", true),
            ("2024-02-29", true),
            ("2100-02-29", false),
            ("2000-02-29", true),
            ("2026-02-29", false),
            ("2026-04-31", false),
            ("2026-13-01", false),
            ("2026-00-10", false),
            ("2026-12-00", false),
            ("2026-1-01", false),
            ("2026/12/01", false),
            ("2026-12-01 ", false),
        ] {
            let problems = validate_transaction(&transaction(vec![("date", text(date))]), None)
                .unwrap()
                .err()
                .unwrap_or_default();
            let bad = problems.contains(&Problem::field(ProblemCode::BadDate, "date"));
            assert_eq!(!bad, valid, "{date}");
        }
    }

    #[test]
    fn a_missing_or_non_text_date_is_bad_date() {
        let without = object(vec![("legs", JsonValue::Array(vec![]))]);
        let problems = validate_transaction(&without, None).unwrap().unwrap_err();
        assert!(problems.contains(&Problem::field(ProblemCode::BadDate, "date")));
        let number = transaction(vec![("date", JsonValue::Int(20_261_207))]);
        let problems = validate_transaction(&number, None).unwrap().unwrap_err();
        assert!(problems.contains(&Problem::field(ProblemCode::BadDate, "date")));
    }

    #[test]
    fn a_time_is_optional_and_a_clock_time_or_null() {
        for (time, valid) in [
            (text("00:00"), true),
            (text("23:59"), true),
            (text("24:00"), false),
            (text("12:60"), false),
            (text("9:00"), false),
            (JsonValue::Int(900), false),
        ] {
            let problems = validate_transaction(&transaction(vec![("time", time.clone())]), None)
                .unwrap()
                .err()
                .unwrap_or_default();
            let bad = problems.contains(&Problem::field(ProblemCode::BadTime, "time"));
            assert_eq!(!bad, valid, "{time:?}");
        }
        let cleared = transaction(vec![("time", JsonValue::Null)]);
        assert_eq!(validate_transaction(&cleared, None).unwrap(), Ok(()));
    }

    #[test]
    fn a_field_of_the_wrong_type_is_bad_field_and_null_clears_a_text_field() {
        let wrong = transaction(vec![("memo", JsonValue::Int(3))]);
        assert_eq!(
            validate_transaction(&wrong, None).unwrap(),
            Err(vec![Problem::field(ProblemCode::BadField, "memo")])
        );
        let cleared = transaction(vec![("memo", JsonValue::Null)]);
        assert_eq!(validate_transaction(&cleared, None).unwrap(), Ok(()));
        let null_flag = transaction(vec![("deleted", JsonValue::Null)]);
        assert_eq!(
            validate_transaction(&null_flag, None).unwrap(),
            Err(vec![Problem::field(ProblemCode::BadField, "deleted")])
        );
        let flag = transaction(vec![("deleted", JsonValue::Bool(false))]);
        assert_eq!(validate_transaction(&flag, None).unwrap(), Ok(()));
        let tags = transaction(vec![(
            "tags",
            JsonValue::Array(vec![text("a"), JsonValue::Int(1)]),
        )]);
        assert_eq!(
            validate_transaction(&tags, None).unwrap(),
            Err(vec![Problem::field(ProblemCode::BadField, "tags")])
        );
    }

    #[test]
    fn a_non_object_transaction_is_reported_not_thrown() {
        assert!(
            validate_transaction(&JsonValue::Null, None)
                .unwrap()
                .is_err()
        );
        assert!(
            validate_transaction(&JsonValue::Str("x".to_string()), None)
                .unwrap()
                .is_err()
        );
    }

    #[test]
    fn the_legs_are_checked_with_the_transaction() {
        let values = transaction(vec![("legs", JsonValue::Array(vec![]))]);
        assert_eq!(
            validate_transaction(&values, None).unwrap(),
            Err(vec![Problem::field(ProblemCode::BadLegs, "legs")])
        );
    }
}
