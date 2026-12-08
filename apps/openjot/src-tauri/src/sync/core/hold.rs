//! The mass-change hold (ported from `packages/sync-core/src/hold.ts`; ADR 0002, decision 4). A device
//! holds an author's changes until the person approves them when that author deletes or changes too
//! many records in one pull.

use std::collections::BTreeMap;

use super::errors::{SyncError, SyncErrorCode};
use super::jcs::{JsText, JsonValue, is_safe_integer, js_number, text_of};
use super::order::compare_js_utf8;

/// One change in a pull, as the caller classified it. The fields are the JSON values the relay sent,
/// since TypeScript checks them at run time: `author` must be text, `kind` must be `create`, `change`
/// or `delete`, and `cause` counts as a numbered cause only when it is a number or `"restore"`.
#[derive(Clone, Debug, PartialEq)]
pub struct Incoming {
    pub author: JsonValue,
    pub kind: JsonValue,
    /// The change's cause, or `None` when it has none.
    pub cause: Option<JsonValue>,
}

/// What a device knows about a pull: how many records it already holds, the changes, and whether it is
/// a first pull. `held_record_count` is the JavaScript number, so a value that is not a safe integer is
/// refused.
#[derive(Clone, Debug, PartialEq)]
pub struct PullState {
    pub held_record_count: f64,
    pub incoming: Vec<Incoming>,
    pub first_pull: bool,
}

/// The authors whose changes in this pull must be held until the person approves them (ADR 0002,
/// decision 4). An author is held when its deletes and changes, without a numeric `cause` or
/// `"restore"`, are more than 20% of `held_record_count` or more than 500. Any other cause, such as
/// `null` or text, counts. Creates never count, and a first pull holds nothing. The authors come back
/// sorted by their UTF-8 bytes.
pub fn should_hold(pull: &PullState) -> Result<Vec<JsonValue>, SyncError> {
    if !is_safe_integer(pull.held_record_count) || pull.held_record_count < 0.0 {
        return Err(invalid_input(
            "a space's held record count is a whole number",
        ));
    }
    if pull
        .incoming
        .iter()
        .any(|change| text_of(&change.author).is_none())
    {
        return Err(invalid_input(
            "an author is text, which is what a held author is sorted by",
        ));
    }
    if pull.first_pull {
        return Ok(Vec::new());
    }
    // Authors stay in the order they first appear, as a JavaScript Map keeps them. The sort below is
    // stable, so two authors that tie after a lone surrogate becomes U+FFFD keep that order.
    let mut authors: Vec<(JsonValue, usize)> = Vec::new();
    let mut slot_of: BTreeMap<Vec<u16>, usize> = BTreeMap::new();
    for change in &pull.incoming {
        if counts_toward_hold(change)? {
            let key = units_of(&change.author);
            match slot_of.get(&key) {
                Some(&slot) => {
                    if let Some((_, count)) = authors.get_mut(slot) {
                        *count += 1;
                    }
                }
                None => {
                    slot_of.insert(key, authors.len());
                    authors.push((change.author.clone(), 1));
                }
            }
        }
    }
    let mut held: Vec<JsonValue> = authors
        .into_iter()
        .filter(|(_, count)| exceeds(*count, pull.held_record_count))
        .map(|(author, _)| author)
        .collect();
    held.sort_by(|a, b| compare_js_utf8(text_or_empty(a), text_or_empty(b)));
    Ok(held)
}

/// Whether a change counts toward the hold: a delete or change with no numeric cause and no restore.
/// A kind that is none of the three is refused, as TypeScript refuses it when it reaches the change.
fn counts_toward_hold(change: &Incoming) -> Result<bool, SyncError> {
    match &change.kind {
        JsonValue::Str(kind) if kind == "create" => return Ok(false),
        JsonValue::Str(kind) if kind == "change" || kind == "delete" => {}
        _ => {
            return Err(invalid_input("a change is a create, a change or a delete"));
        }
    }
    let numbered = change
        .cause
        .as_ref()
        .is_some_and(|cause| js_number(cause).is_some());
    let restore = matches!(&change.cause, Some(JsonValue::Str(word)) if word == "restore");
    Ok(!numbered && !restore)
}

/// True when an author's count is above 500, or above 20% of the held records.
fn exceeds(count: usize, held_record_count: f64) -> bool {
    count > 500 || (count as f64) * 5.0 > held_record_count
}

/// The UTF-16 code units of an author, which is how two JavaScript strings are compared for equality.
fn units_of(author: &JsonValue) -> Vec<u16> {
    match text_of(author) {
        Some(JsText::Text(text)) => text.encode_utf16().collect(),
        Some(JsText::IllFormed(units)) => units.to_vec(),
        None => Vec::new(),
    }
}

/// The author as text. Authors are checked to be text before this is called.
fn text_or_empty(author: &JsonValue) -> JsText<'_> {
    text_of(author).unwrap_or(JsText::Text(""))
}

fn invalid_input(message: &str) -> SyncError {
    SyncError::new(SyncErrorCode::InvalidInput, message)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(value: &str) -> JsonValue {
        JsonValue::Str(value.to_string())
    }

    fn change(author: &str, kind: &str, count: usize) -> Vec<Incoming> {
        (0..count)
            .map(|_| Incoming {
                author: text(author),
                kind: text(kind),
                cause: None,
            })
            .collect()
    }

    fn pull(held: f64, incoming: Vec<Incoming>) -> PullState {
        PullState {
            held_record_count: held,
            incoming,
            first_pull: false,
        }
    }

    #[test]
    fn five_hundred_deletes_from_a_hundred_thousand_records_are_not_held() {
        let state = pull(100_000.0, change("somchai-phone", "delete", 500));
        assert_eq!(should_hold(&state).unwrap(), Vec::<JsonValue>::new());
    }

    #[test]
    fn more_than_a_fifth_of_the_held_records_is_held_and_sorted() {
        let mut incoming = change("zed", "change", 3);
        incoming.extend(change("amy", "delete", 3));
        let state = pull(10.0, incoming);
        assert_eq!(should_hold(&state).unwrap(), vec![text("amy"), text("zed")]);
    }

    #[test]
    fn more_than_five_hundred_is_held_whatever_the_held_count() {
        let state = pull(10_000_000.0, change("amy", "change", 501));
        assert_eq!(should_hold(&state).unwrap(), vec![text("amy")]);
    }

    #[test]
    fn a_first_pull_holds_nothing_but_still_checks_the_author() {
        let mut state = pull(1.0, change("amy", "change", 9));
        state.first_pull = true;
        assert_eq!(should_hold(&state).unwrap(), Vec::<JsonValue>::new());
        state.incoming.push(Incoming {
            author: JsonValue::Int(1),
            kind: text("change"),
            cause: None,
        });
        assert_eq!(
            should_hold(&state).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn creates_never_count_and_a_numbered_cause_or_restore_exempts_a_change() {
        let mut incoming = change("amy", "create", 600);
        incoming.extend((0..600).map(|_| Incoming {
            author: text("amy"),
            kind: text("delete"),
            cause: Some(JsonValue::Int(7)),
        }));
        incoming.extend((0..600).map(|_| Incoming {
            author: text("amy"),
            kind: text("delete"),
            cause: Some(text("restore")),
        }));
        assert_eq!(
            should_hold(&pull(10.0, incoming)).unwrap(),
            Vec::<JsonValue>::new()
        );
    }

    #[test]
    fn any_other_cause_counts_toward_the_hold() {
        let counted = |cause: Option<JsonValue>| Incoming {
            author: text("amy"),
            kind: text("change"),
            cause,
        };
        let incoming = (0..501)
            .map(|index| {
                counted(match index % 3 {
                    0 => None,
                    1 => Some(JsonValue::Null),
                    _ => Some(text("ok")),
                })
            })
            .collect();
        assert_eq!(
            should_hold(&pull(10_000_000.0, incoming)).unwrap(),
            vec![text("amy")]
        );
    }

    #[test]
    fn a_held_count_that_is_not_a_safe_natural_is_invalid_input() {
        for bad in [-1.0, 1.5, f64::NAN, 9_007_199_254_740_992.0] {
            assert_eq!(
                should_hold(&pull(bad, vec![])).unwrap_err().code,
                SyncErrorCode::InvalidInput,
                "{bad}"
            );
        }
    }

    #[test]
    fn an_unknown_kind_is_invalid_input_unless_the_pull_is_a_first_one() {
        let bad = vec![Incoming {
            author: text("amy"),
            kind: text("merge"),
            cause: None,
        }];
        assert_eq!(
            should_hold(&pull(10.0, bad.clone())).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        let mut first = pull(10.0, bad);
        first.first_pull = true;
        assert_eq!(should_hold(&first).unwrap(), Vec::<JsonValue>::new());
    }

    #[test]
    fn an_ill_formed_author_is_text_and_sorts_by_its_replacement_bytes() {
        // A lone surrogate sorts as U+FFFD (EF BF BD), so U+E000 (EE 80 80) comes first.
        let ill = JsonValue::IllFormed(vec![0xd800]);
        let mut incoming = change("\u{e000}", "change", 6);
        incoming.extend((0..6).map(|_| Incoming {
            author: ill.clone(),
            kind: text("change"),
            cause: None,
        }));
        let held = should_hold(&pull(10.0, incoming)).unwrap();
        assert_eq!(held, vec![text("\u{e000}"), ill]);
    }

    #[test]
    fn exactly_a_fifth_of_the_held_records_is_not_held_and_one_more_is() {
        // Five changes against 25 held records is exactly 20%, which is not more than 20%.
        assert_eq!(
            should_hold(&pull(25.0, change("a", "change", 5))).unwrap(),
            Vec::<JsonValue>::new()
        );
        assert_eq!(
            should_hold(&pull(24.0, change("a", "change", 5))).unwrap(),
            vec![text("a")]
        );
    }
}
