//! The summary records of a summary space (ported from `packages/sync-core/src/share-summary.ts`; ADR 0010,
//! decision 6): a month's totals and its largest categories, a plan's net worth as of a day, and the list of
//! summary types a summary space can switch on.

use std::cmp::Ordering;
use std::collections::HashSet;

use super::jcs::{JsText, JsonObject, JsonValue, text_of};
use super::order::compare_utf8;
use super::share_fields::{
    ShareProblem, amount_field, amount_of, bad_field, currency_problems, field, is_day, is_month,
    is_months_text, keys_problems, text_is,
};
use super::share_name::is_share_name;

/// The month summary type (ADR 0010, decision 6): a month's totals and its largest categories.
pub const MONTH_SUMMARY: &str = "openjot.month-summary";

/// The plan summary type (ADR 0010, decision 6): a plan's net worth as of a day.
pub const PLAN_SUMMARY: &str = "openretire.plan-summary";

/// The two summary types a summary space can switch on, and nothing else.
pub const SUMMARY_TYPES: [&str; 2] = [MONTH_SUMMARY, PLAN_SUMMARY];

/// A month holds at most this many categories (ADR 0010, decision 6).
const MAX_CATEGORIES: usize = 50;

/// One `[name, amount]` pair of a month's categories: the amount in minor units of the month's currency.
#[derive(Debug)]
struct Pair {
    name: String,
    amount: i64,
}

/// The problems with an `openjot.month-summary` record: its id is the month, and its `month` field repeats it
/// (`monthProblems`).
pub fn month_problems(id: &str, values: &JsonObject) -> Vec<ShareProblem> {
    let mut problems = keys_problems(
        values,
        &["month", "currency", "income", "spending", "categories"],
        &[],
    );
    if !is_month(id) {
        problems.push(bad_field("id"));
    }
    field(
        values,
        "month",
        |value| text_is(Some(value), id),
        &mut problems,
    );
    let currency = currency_problems(values, &mut problems);
    if let Some(currency) = currency.as_deref() {
        amount_field(values, "income", currency, &mut problems);
        amount_field(values, "spending", currency, &mut problems);
    }
    field(
        values,
        "categories",
        |value| categories_ok(value, currency.as_deref()),
        &mut problems,
    );
    problems
}

/// The problems with an `openretire.plan-summary` record: its id is `plan`, and its dates and months are text
/// (`planProblems`).
pub fn plan_problems(id: &str, values: &JsonObject) -> Vec<ShareProblem> {
    let mut problems = keys_problems(
        values,
        &["as_of", "currency", "net_worth"],
        &["stop_work", "safety_net_months"],
    );
    if id != "plan" {
        problems.push(bad_field("id"));
    }
    field(values, "as_of", is_day, &mut problems);
    field(values, "stop_work", is_day, &mut problems);
    field(values, "safety_net_months", is_months_text, &mut problems);
    if let Some(currency) = currency_problems(values, &mut problems) {
        amount_field(values, "net_worth", &currency, &mut problems);
    }
    problems
}

/// A summary space's `summaries`: a non-empty list of the summary types, each once (`summariesOk`).
pub fn summaries_ok(value: Option<&JsonValue>) -> bool {
    let Some(JsonValue::Array(items)) = value else {
        return false;
    };
    if items.is_empty() {
        return false;
    }
    let known: Vec<&str> = items
        .iter()
        .filter_map(|item| text_of(item).and_then(JsText::as_str))
        .filter(|text| SUMMARY_TYPES.contains(text))
        .collect();
    let distinct: HashSet<&str> = known.iter().copied().collect();
    known.len() == items.len() && distinct.len() == known.len()
}

/// At most 50 `[name, amount]` pairs: share-name names, amounts in the currency, names unique, largest first
/// (`categoriesOk`). Without a known currency the amounts are not read, because the currency is already a
/// problem.
fn categories_ok(value: &JsonValue, currency: Option<&str>) -> bool {
    let JsonValue::Array(items) = value else {
        return false;
    };
    if items.len() > MAX_CATEGORIES {
        return false;
    }
    let Some(pairs) = items
        .iter()
        .map(|item| pair_of(item, currency))
        .collect::<Option<Vec<Pair>>>()
    else {
        return false;
    };
    let names: HashSet<&str> = pairs.iter().map(|pair| pair.name.as_str()).collect();
    names.len() == pairs.len() && largest_first(&pairs)
}

/// One `[name, amount]` pair (`pairOf`): a two-item list whose name passes the name rule and whose amount, in
/// the currency, parses. Without a currency the amount is zero.
fn pair_of(item: &JsonValue, currency: Option<&str>) -> Option<Pair> {
    let JsonValue::Array(parts) = item else {
        return None;
    };
    let [name, amount] = parts.as_slice() else {
        return None;
    };
    let name = text_of(name)
        .and_then(JsText::as_str)
        .filter(|name| is_share_name(name))?;
    let amount = match currency {
        None => 0,
        Some(currency) => amount_of(Some(amount), currency)?,
    };
    Some(Pair {
        name: name.to_string(),
        amount,
    })
}

/// Each pair is larger than the next, or equal to it with a name that sorts first (`largestFirst`).
fn largest_first(pairs: &[Pair]) -> bool {
    pairs.windows(2).all(|window| {
        let (pair, next) = (&window[0], &window[1]);
        if pair.amount != next.amount {
            pair.amount > next.amount
        } else {
            compare_utf8(&pair.name, &next.name) == Ordering::Less
        }
    })
}

#[cfg(test)]
mod tests {
    use super::super::jcs::object;
    use super::*;

    fn text(value: &str) -> JsonValue {
        JsonValue::Str(value.to_string())
    }

    fn pair(name: &str, amount: &str) -> JsonValue {
        JsonValue::Array(vec![text(name), text(amount)])
    }

    #[test]
    fn summaries_list_each_known_type_once_and_is_not_empty() {
        assert!(summaries_ok(Some(&JsonValue::Array(vec![text(
            MONTH_SUMMARY
        )]))));
        assert!(!summaries_ok(Some(&JsonValue::Array(vec![]))));
        assert!(!summaries_ok(Some(&JsonValue::Array(vec![
            text(MONTH_SUMMARY),
            text(MONTH_SUMMARY),
        ]))));
        assert!(!summaries_ok(Some(&JsonValue::Array(vec![text(
            "sync.card"
        )]))));
        assert!(!summaries_ok(None));
    }

    #[test]
    fn categories_are_largest_first_with_names_in_order_for_ties() {
        let ordered = JsonValue::Array(vec![pair("Food", "900.00"), pair("Rent", "500.00")]);
        assert!(categories_ok(&ordered, Some("THB")));
        let not_ordered = JsonValue::Array(vec![pair("Rent", "500.00"), pair("Food", "900.00")]);
        assert!(!categories_ok(&not_ordered, Some("THB")));
        let tie_ordered = JsonValue::Array(vec![pair("Bus", "1.00"), pair("Tea", "1.00")]);
        assert!(categories_ok(&tie_ordered, Some("THB")));
        let tie_unordered = JsonValue::Array(vec![pair("Tea", "1.00"), pair("Bus", "1.00")]);
        assert!(!categories_ok(&tie_unordered, Some("THB")));
    }

    #[test]
    fn a_category_is_a_two_item_list_with_a_name_and_an_amount() {
        // The yen has no fraction, and the baht has two digits after the point.
        assert!(pair_of(&pair("Food", "9.00"), Some("THB")).is_some());
        assert!(pair_of(&pair("Food", "9"), Some("THB")).is_none());
        assert!(pair_of(&pair("Food", "9.5"), Some("THB")).is_none());
        assert!(pair_of(&JsonValue::Array(vec![text("Food")]), Some("THB")).is_none());
        assert!(
            pair_of(
                &JsonValue::Array(vec![text(" Food"), text("900")]),
                Some("THB")
            )
            .is_none()
        );
        // Without a currency the amount is not read.
        assert!(pair_of(&pair("Food", "not an amount"), None).is_some());
    }

    #[test]
    fn a_month_summary_with_a_month_that_is_not_the_id_is_refused() {
        let values = match object(vec![
            ("month", text("2028-11")),
            ("currency", text("THB")),
            ("income", text("1000.00")),
            ("spending", text("50.00")),
            ("categories", JsonValue::Array(vec![])),
        ]) {
            JsonValue::Object(members) => members,
            _ => unreachable!("object() builds an object"),
        };
        assert!(month_problems("2028-11", &values).is_empty());
        assert_eq!(month_problems("2028-12", &values), vec![bad_field("month")]);
    }
}
