//! Merges two versions of a record field by field (ported from `packages/sync-core/src/merge.ts`; ADR
//! 0006, decision 5). A field keeps the value with the greater clock, and a field only one side has
//! is kept, so unknown and app fields survive a merge.

use std::collections::{BTreeMap, BTreeSet};

use super::clock::{Clock, compare_clocks, is_clock, parse_clock};
use super::errors::{SyncError, SyncErrorCode};
use super::jcs::{JsonValue, canonicalize, object};
use super::order::compare_utf8;

/// One field's value and the clock of the edit that wrote it (`[value, clock]` in TypeScript).
pub type FieldValue = (JsonValue, Clock);

/// A record as the merge sees it: its identity and every field with its clock.
#[derive(Clone, Debug, PartialEq)]
pub struct RecordState {
    pub record_type: String,
    pub id: String,
    pub fields: BTreeMap<String, FieldValue>,
}

/// The merged record, and the names of the fields whose two values carried one clock and differed
/// (sorted). A caller flags such a record under "Needs review" (ADR 0006, decision 5).
#[derive(Clone, Debug, PartialEq)]
pub struct MergeResult {
    pub state: RecordState,
    pub conflicts: Vec<String>,
}

/// Merges two versions of one record. Every field of both sides is checked first, and a field whose
/// clock is not in the clock format is `invalid-input`.
pub fn merge_records(a: &RecordState, b: &RecordState) -> Result<MergeResult, SyncError> {
    if a.record_type != b.record_type || a.id != b.id {
        return Err(invalid_input("only versions of the same record can merge"));
    }
    checked_fields(a)?;
    checked_fields(b)?;
    let names: BTreeSet<&String> = a.fields.keys().chain(b.fields.keys()).collect();
    let mut merged = BTreeMap::new();
    let mut conflicts = Vec::new();
    for name in names {
        let won = winner(a.fields.get(name), b.fields.get(name))?;
        merged.insert(name.clone(), won.field.clone());
        if won.clash {
            conflicts.push(name.clone());
        }
    }
    Ok(MergeResult {
        state: RecordState {
            record_type: a.record_type.clone(),
            id: a.id.clone(),
            fields: merged,
        },
        conflicts,
    })
}

/// A new record state with one field set to `value` at `clock`. The input is not changed. The clock
/// must be in the clock format (`invalid-clock`) and must beat the field's current clock, since a
/// local edit always ticks first (`invalid-input`).
pub fn set_field(
    state: &RecordState,
    name: &str,
    value: JsonValue,
    clock: &str,
) -> Result<RecordState, SyncError> {
    checked_fields(state)?;
    parse_clock(clock)?;
    if let Some((_, existing)) = state.fields.get(name) {
        if compare_clocks(clock, existing) != std::cmp::Ordering::Greater {
            return Err(invalid_input(&format!(
                "field {name} needs a clock that beats its current one"
            )));
        }
    }
    let mut fields = state.fields.clone();
    fields.insert(name.to_string(), (value, clock.to_string()));
    Ok(RecordState {
        record_type: state.record_type.clone(),
        id: state.id.clone(),
        fields,
    })
}

/// The plain values of a record, without their clocks, as a JSON object, after the same check a
/// merge runs.
pub fn values_of(state: &RecordState) -> Result<JsonValue, SyncError> {
    checked_fields(state)?;
    Ok(JsonValue::Object(
        state
            .fields
            .iter()
            .map(|(name, (value, _))| (name.clone(), value.clone()))
            .collect(),
    ))
}

/// The record's fields after the check every merge runs: each clock is in the clock format.
pub fn checked_fields(state: &RecordState) -> Result<(), SyncError> {
    for (name, (_, clock)) in &state.fields {
        if !is_clock(clock) {
            return Err(invalid_input(&format!(
                "field {name} is not a [value, clock] pair"
            )));
        }
    }
    Ok(())
}

/// The field that survives a merge, and whether its two values clashed.
struct Won {
    field: FieldValue,
    clash: bool,
}

fn winner(x: Option<&FieldValue>, y: Option<&FieldValue>) -> Result<Won, SyncError> {
    match (x, y) {
        (Some(only), None) | (None, Some(only)) => Ok(Won {
            field: only.clone(),
            clash: false,
        }),
        (None, None) => Err(invalid_input("a merged field is on neither side")),
        (Some(x), Some(y)) => {
            let order = compare_clocks(&x.1, &y.1);
            if order != std::cmp::Ordering::Equal {
                let field = if order == std::cmp::Ordering::Greater {
                    x
                } else {
                    y
                };
                return Ok(Won {
                    field: field.clone(),
                    clash: false,
                });
            }
            let left = canonicalize(&x.0)?;
            let right = canonicalize(&y.0)?;
            if left == right {
                return Ok(Won {
                    field: x.clone(),
                    clash: false,
                });
            }
            let field = if compare_utf8(&left, &right) == std::cmp::Ordering::Greater {
                x
            } else {
                y
            };
            Ok(Won {
                field: field.clone(),
                clash: true,
            })
        }
    }
}

fn invalid_input(message: &str) -> SyncError {
    SyncError::new(SyncErrorCode::InvalidInput, message)
}

/// The record's identity and fields as a JSON object, for the state hash and a merged value's
/// comparison. Used by the state hash in `state_hash.rs`.
pub(crate) fn record_json(state: &RecordState) -> JsonValue {
    object(vec![
        ("type", JsonValue::Str(state.record_type.clone())),
        ("id", JsonValue::Str(state.id.clone())),
        (
            "fields",
            JsonValue::Object(
                state
                    .fields
                    .iter()
                    .map(|(name, (value, clock))| {
                        (
                            name.clone(),
                            JsonValue::Array(vec![value.clone(), JsonValue::Str(clock.clone())]),
                        )
                    })
                    .collect(),
            ),
        ),
    ])
}

#[cfg(test)]
mod tests {
    use super::*;

    const EARLY: &str = "00000000000100000123456789abcdef";
    const LATE: &str = "00000000000200000123456789abcdef";
    const OTHER_DEVICE: &str = "00000000000100000fedcba987654321";

    fn text(value: &str) -> JsonValue {
        JsonValue::Str(value.to_string())
    }

    fn record(fields: Vec<(&str, JsonValue, &str)>) -> RecordState {
        RecordState {
            record_type: "ledger.transaction".to_string(),
            id: "t-1".to_string(),
            fields: fields
                .into_iter()
                .map(|(name, value, clock)| (name.to_string(), (value, clock.to_string())))
                .collect(),
        }
    }

    #[test]
    fn the_later_clock_wins_and_a_field_one_side_has_is_kept() {
        let a = record(vec![
            ("amount", text("150.00"), LATE),
            ("memo", text("a"), EARLY),
        ]);
        let b = record(vec![
            ("amount", text("120.00"), EARLY),
            ("note", text("b"), EARLY),
        ]);
        let merged = merge_records(&a, &b).unwrap();
        assert_eq!(merged.conflicts, Vec::<String>::new());
        assert_eq!(
            merged.state.fields["amount"],
            (text("150.00"), LATE.to_string())
        );
        assert_eq!(merged.state.fields["memo"], (text("a"), EARLY.to_string()));
        assert_eq!(merged.state.fields["note"], (text("b"), EARLY.to_string()));
    }

    #[test]
    fn equal_clocks_with_different_values_keep_the_greater_canonical_json_and_name_the_field() {
        let a = record(vec![("memo", text("coffee"), EARLY)]);
        let b = record(vec![("memo", text("tea"), EARLY)]);
        let merged = merge_records(&a, &b).unwrap();
        assert_eq!(merged.conflicts, vec!["memo".to_string()]);
        // "tea" sorts after "coffee" as canonical JSON, so it wins whichever side it is on.
        assert_eq!(
            merged.state.fields["memo"],
            (text("tea"), EARLY.to_string())
        );
        let flipped = merge_records(&b, &a).unwrap();
        assert_eq!(
            flipped.state.fields["memo"],
            (text("tea"), EARLY.to_string())
        );
    }

    #[test]
    fn equal_clocks_and_equal_values_are_not_a_clash() {
        let a = record(vec![("deleted", JsonValue::Bool(false), EARLY)]);
        let merged = merge_records(&a, &a.clone()).unwrap();
        assert!(merged.conflicts.is_empty());
    }

    #[test]
    fn clocks_that_share_a_time_and_counter_are_ordered_by_device() {
        let a = record(vec![("memo", text("x"), EARLY)]);
        let b = record(vec![("memo", text("x"), OTHER_DEVICE)]);
        let merged = merge_records(&a, &b).unwrap();
        // The clocks differ, so the greater one (by its device text) wins with no clash.
        assert_eq!(merged.state.fields["memo"].1, OTHER_DEVICE);
        assert!(merged.conflicts.is_empty());
    }

    #[test]
    fn versions_of_different_records_do_not_merge() {
        let a = record(vec![]);
        let mut b = record(vec![]);
        b.id = "t-2".to_string();
        assert_eq!(
            merge_records(&a, &b).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn a_field_clock_that_is_not_a_clock_is_invalid_input() {
        let bad = record(vec![("memo", text("x"), "not-a-clock")]);
        let good = record(vec![]);
        assert_eq!(
            merge_records(&bad, &good).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn a_merge_of_an_unknown_value_that_cannot_be_canonical_is_an_error() {
        let a = record(vec![("v", JsonValue::Float(0.5), EARLY)]);
        let b = record(vec![("v", JsonValue::Int(1), EARLY)]);
        assert_eq!(
            merge_records(&a, &b).unwrap_err().code,
            SyncErrorCode::InvalidJsonValue
        );
    }

    #[test]
    fn set_field_needs_a_clock_that_beats_the_current_one() {
        let state = record(vec![("amount", text("120.00"), EARLY)]);
        let set = set_field(&state, "amount", text("150.00"), LATE).unwrap();
        assert_eq!(set.fields["amount"], (text("150.00"), LATE.to_string()));
        assert_eq!(
            set_field(&state, "amount", text("x"), EARLY)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            set_field(&state, "amount", text("x"), "bad")
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidClock
        );
        // A new field has no clock to beat.
        let added = set_field(&state, "memo", text("hi"), EARLY).unwrap();
        assert_eq!(added.fields.len(), 2);
    }

    #[test]
    fn values_of_strips_the_clocks() {
        let state = record(vec![("amount", text("120.00"), EARLY)]);
        assert_eq!(
            values_of(&state).unwrap(),
            object(vec![("amount", text("120.00"))])
        );
    }

    #[test]
    fn record_json_writes_each_field_as_a_value_and_clock_pair() {
        let state = record(vec![("amount", text("120.00"), EARLY)]);
        let json = record_json(&state);
        assert_eq!(
            json.get("fields").and_then(|fields| fields.get("amount")),
            Some(&JsonValue::Array(vec![text("120.00"), text(EARLY)]))
        );
    }
}
