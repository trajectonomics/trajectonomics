//! The sharing records (ported from `packages/sync-core/src/share-records.ts`; ADR 0010, decision 6): one check
//! per record type a space shares. A type that is not listed is a problem, and a record whose values are not an
//! object is a problem, never a panic: the verdict is the same whatever a relay sends.

use super::bytes::to_hex;
use super::invite_binding::invite_id_of;
use super::jcs::{JsText, JsonObject, JsonValue, text_of};
use super::ledger_problem::ProblemCode;
use super::share_fields::{
    ShareProblem, bad_field, field, is_base64url, is_hex_text, is_hex_value, is_positive_integer,
    keys_problems, secret_bytes_of, text_is,
};
use super::share_name::is_share_name;
use super::share_summary::{
    MONTH_SUMMARY, PLAN_SUMMARY, month_problems, plan_problems, summaries_ok,
};
use super::wire_fields::{is_account_id, member};
use super::wire_invite_fields::InviteRole;

/// What a check of one record returns: the problems it finds, in the order the TypeScript finds them.
type Check = fn(&str, &JsonObject) -> Vec<ShareProblem>;

/// The outcome of a sharing record's check: valid, or the problems found (the ledger's `Validation`, with the
/// owned field of [`ShareProblem`]).
pub type ShareValidation = Result<(), Vec<ShareProblem>>;

/// The verdict on one sharing record: its type, its id and its values, encrypted under its space's key (ADR
/// 0010, decision 6). An unknown type and values that are not an object are problems, never a panic
/// (`validateShareRecord`).
pub fn validate_share_record(record_type: &str, id: &str, values: &JsonValue) -> ShareValidation {
    let Some(check) = check_of(record_type) else {
        return verdict(vec![bad_field("type")]);
    };
    let Some(object) = object_of(values) else {
        return verdict(vec![ShareProblem {
            code: ProblemCode::BadField,
            field: None,
        }]);
    };
    verdict(check(id, object))
}

/// The check of a record type, or `None` for a type a space does not share.
fn check_of(record_type: &str) -> Option<Check> {
    match record_type {
        "sync.space" => Some(space_problems),
        "sync.card" => Some(card_problems),
        "sync.invite" => Some(invite_problems),
        "sync.ledger" => Some(ledger_problems),
        "sync.joined" => Some(joined_problems),
        "sync.emergency" => Some(emergency_problems),
        "sync.kit" => Some(kit_problems),
        MONTH_SUMMARY => Some(month_problems),
        PLAN_SUMMARY => Some(plan_problems),
        _ => None,
    }
}

/// The verdict for a list of problems: valid when the list is empty.
fn verdict(problems: Vec<ShareProblem>) -> ShareValidation {
    if problems.is_empty() {
        Ok(())
    } else {
        Err(problems)
    }
}

/// The members of a JSON object value, or `None` for anything that is not an object (`objectOf`).
fn object_of(value: &JsonValue) -> Option<&JsonObject> {
    match value {
        JsonValue::Object(members) => Some(members),
        _ => None,
    }
}

/// True when a value is a name that passes the name rule.
fn share_name_value(value: &JsonValue) -> bool {
    text_of(value)
        .and_then(JsText::as_str)
        .is_some_and(is_share_name)
}

/// `sync.space`: a name, and a kind that says whether the space holds summaries (ADR 0010, decision 6).
fn space_problems(id: &str, values: &JsonObject) -> Vec<ShareProblem> {
    let mut problems = keys_problems(values, &["kind", "name"], &["summaries"]);
    if id != "space" {
        problems.push(bad_field("id"));
    }
    field(values, "name", share_name_value, &mut problems);
    field(
        values,
        "kind",
        |value| text_is(Some(value), "household") || text_is(Some(value), "summary"),
        &mut problems,
    );
    problems.extend(summaries_problems(values));
    problems
}

/// A summary space names its summaries, and a household has none. An unknown kind is `space_problems`'s own.
fn summaries_problems(values: &JsonObject) -> Vec<ShareProblem> {
    let kind = member(values, "kind");
    let present = member(values, "summaries").is_some();
    let bad = if text_is(kind, "summary") {
        !present || !summaries_ok(member(values, "summaries"))
    } else {
        text_is(kind, "household") && present
    };
    if bad {
        vec![bad_field("summaries")]
    } else {
        Vec::new()
    }
}

/// `sync.card`: a member's name, under the member's account id (ADR 0010, decision 6).
fn card_problems(id: &str, values: &JsonObject) -> Vec<ShareProblem> {
    let mut problems = keys_problems(values, &["name"], &[]);
    if !is_account_id(id) {
        problems.push(bad_field("id"));
    }
    field(values, "name", share_name_value, &mut problems);
    problems
}

/// `sync.invite`: the invite's space, secret, role, history and expiry. Its id is the id of its secret
/// (ADR 0010, decisions 1 and 6).
fn invite_problems(id: &str, values: &JsonObject) -> Vec<ShareProblem> {
    let required = ["space_id", "secret", "role", "history", "expires_at"];
    let mut problems = keys_problems(values, &required, &[]);
    field(
        values,
        "space_id",
        |value| is_hex_value(value, 16),
        &mut problems,
    );
    field(
        values,
        "secret",
        |value| secret_bytes_of(Some(value), 32).is_some(),
        &mut problems,
    );
    field(
        values,
        "role",
        |value| {
            text_of(value)
                .and_then(JsText::as_str)
                .and_then(InviteRole::parse)
                .is_some()
        },
        &mut problems,
    );
    field(
        values,
        "history",
        |value| text_is(Some(value), "all") || text_is(Some(value), "from-now"),
        &mut problems,
    );
    field(values, "expires_at", is_positive_integer, &mut problems);
    if let Some(secret) = secret_bytes_of(member(values, "secret"), 32) {
        if let Ok(invite_id) = invite_id_of(&secret) {
            if id != to_hex(&invite_id) {
                problems.push(bad_field("id"));
            }
        }
    }
    problems
}

/// `sync.ledger`: the household space that holds this account's ledger (ADR 0010, decision 7).
fn ledger_problems(id: &str, values: &JsonObject) -> Vec<ShareProblem> {
    let mut problems = keys_problems(values, &["space_id", "genesis"], &[]);
    if id != "ledger" {
        problems.push(bad_field("id"));
    }
    field(
        values,
        "space_id",
        |value| is_hex_value(value, 16),
        &mut problems,
    );
    field(
        values,
        "genesis",
        |value| is_base64url(value, 32),
        &mut problems,
    );
    problems
}

/// `sync.joined`: a space this person confirmed, with what its log must show (ADR 0010, decision 6).
fn joined_problems(id: &str, values: &JsonObject) -> Vec<ShareProblem> {
    let mut problems = keys_problems(values, &["genesis", "inviter", "kind"], &[]);
    if !is_hex_text(id, 16) {
        problems.push(bad_field("id"));
    }
    field(
        values,
        "genesis",
        |value| is_base64url(value, 32),
        &mut problems,
    );
    field(
        values,
        "inviter",
        |value| {
            text_of(value)
                .and_then(JsText::as_str)
                .is_some_and(is_account_id)
        },
        &mut problems,
    );
    field(
        values,
        "kind",
        |value| {
            text_is(Some(value), "household")
                || text_is(Some(value), "summary")
                || text_is(Some(value), "emergency")
        },
        &mut problems,
    );
    problems
}

/// `sync.emergency`: a trusted contact and the spaces their emergency access covers (ADR 0012, decision 8).
/// The record's id is the contact's account id. `space_ids` is empty when `all_spaces` is true.
fn emergency_problems(id: &str, values: &JsonObject) -> Vec<ShareProblem> {
    let required = [
        "account_id",
        "name",
        "wait_days",
        "all_spaces",
        "space_ids",
    ];
    let mut problems = keys_problems(values, &required, &[]);
    let account_matches = member(values, "account_id") == Some(&JsonValue::Str(id.to_string()));
    if !is_account_id(id) || !account_matches {
        problems.push(bad_field("id"));
    }
    field(
        values,
        "account_id",
        |value| {
            text_of(value)
                .and_then(JsText::as_str)
                .is_some_and(is_account_id)
        },
        &mut problems,
    );
    field(values, "name", share_name_value, &mut problems);
    field(values, "wait_days", is_wait_days, &mut problems);
    field(
        values,
        "all_spaces",
        |value| matches!(value, JsonValue::Bool(_)),
        &mut problems,
    );
    let listed = match member(values, "space_ids") {
        Some(JsonValue::Array(spaces)) => spaces.iter().all(|space| is_hex_value(space, 16)),
        _ => false,
    };
    if !listed {
        problems.push(bad_field("space_ids"));
    }
    let all = matches!(member(values, "all_spaces"), Some(JsonValue::Bool(true)));
    if let Some(JsonValue::Array(spaces)) = member(values, "space_ids") {
        if all && !spaces.is_empty() {
            problems.push(bad_field("space_ids"));
        }
    }
    problems
}

/// `sync.kit`: a printed emergency kit, by its 16-byte id (ADR 0012, decision 8).
fn kit_problems(id: &str, values: &JsonObject) -> Vec<ShareProblem> {
    let mut problems = keys_problems(values, &["kit_id", "name", "created_at"], &[]);
    field(values, "kit_id", |value| is_hex_value(value, 16), &mut problems);
    if member(values, "kit_id") != Some(&JsonValue::Str(id.to_string())) {
        problems.push(bad_field("id"));
    }
    field(values, "name", share_name_value, &mut problems);
    field(values, "created_at", is_non_negative_integer, &mut problems);
    problems
}

/// A waiting period is an integer from 1 to 30 days (ADR 0012, decision 2).
fn is_wait_days(value: &JsonValue) -> bool {
    matches!(value, JsonValue::Int(days) if (1..=30).contains(days))
}

/// A millisecond timestamp: an integer from zero up (ADR 0012, decision 8).
fn is_non_negative_integer(value: &JsonValue) -> bool {
    matches!(value, JsonValue::Int(number) if *number >= 0)
}

#[cfg(test)]
mod tests {
    use super::super::jcs::object;
    use super::*;

    fn values(pairs: Vec<(&str, JsonValue)>) -> JsonValue {
        object(pairs)
    }

    fn text(value: &str) -> JsonValue {
        JsonValue::Str(value.to_string())
    }

    #[test]
    fn an_unknown_type_is_a_bad_type_field() {
        let verdict = validate_share_record("sync.unknown", "space", &values(vec![]));
        assert_eq!(verdict, Err(vec![bad_field("type")]));
    }

    #[test]
    fn values_that_are_not_an_object_are_a_bad_field_with_no_field_named() {
        let verdict = validate_share_record("sync.card", "acc-bo", &JsonValue::Int(1));
        assert_eq!(
            verdict,
            Err(vec![ShareProblem {
                code: ProblemCode::BadField,
                field: None,
            }])
        );
    }

    #[test]
    fn a_household_space_with_a_name_is_valid() {
        let household = values(vec![("kind", text("household")), ("name", text("Home"))]);
        assert_eq!(
            validate_share_record("sync.space", "space", &household),
            Ok(())
        );
    }

    #[test]
    fn a_household_with_summaries_is_refused() {
        let household = values(vec![
            ("kind", text("household")),
            ("name", text("Home")),
            ("summaries", JsonValue::Array(vec![text(MONTH_SUMMARY)])),
        ]);
        assert_eq!(
            validate_share_record("sync.space", "space", &household),
            Err(vec![bad_field("summaries")])
        );
    }

    #[test]
    fn an_extra_field_is_named_as_the_input_spells_it() {
        let card = values(vec![("name", text("Ana")), ("role", text("writer"))]);
        assert_eq!(
            validate_share_record("sync.card", "acc-ana", &card),
            Err(vec![bad_field("role")])
        );
    }

    #[test]
    fn an_invite_id_must_be_the_id_of_its_secret() {
        use super::super::base64url::to_base64url;
        use super::super::bytes::from_hex;
        // The vectors' fixed secret, whose invite id is 2efcb529686e58b11842b98d43758cfd.
        let secret = to_base64url(
            &from_hex("c67097c215087584c26984b0ec99e79a3c177fc01c84b664a29a87e91864e849").unwrap(),
        );
        let invite = values(vec![
            ("space_id", text("d217bfb964594d4ba7ec4c4332e6e8ee")),
            ("secret", JsonValue::Str(secret)),
            ("role", text("writer")),
            ("history", text("all")),
            ("expires_at", JsonValue::Int(1_800_000_000_000)),
        ]);
        assert_eq!(
            validate_share_record("sync.invite", "2efcb529686e58b11842b98d43758cfd", &invite),
            Ok(())
        );
        assert_eq!(
            validate_share_record("sync.invite", &"00".repeat(16), &invite),
            Err(vec![bad_field("id")])
        );
    }
}
