//! Reads the core's values out of parsed JSON: a record (`{type, id, fields}`) and an account index.
//! The shared-vector harness and the mapper both read them through these functions, so a refusal is
//! production code and not only a test helper (review of #1444).

use std::collections::BTreeMap;

use super::errors::{SyncError, SyncErrorCode};
use super::jcs::JsonValue;
use super::ledger::{AccountIndex, AccountInfo};
use super::merge::RecordState;

/// A text member of an object, or `None` when it is absent or not text.
pub fn text_member(value: &JsonValue, key: &str) -> Option<String> {
    match value.get(key) {
        Some(JsonValue::Str(text)) => Some(text.clone()),
        _ => None,
    }
}

/// A record as a vector or a stored state holds it: `{type, id, fields}`, each field a `[value, clock]`
/// pair. Any other shape is `invalid-input`, which the merge and the state hash give for it too.
pub fn record_of(value: &JsonValue) -> Result<RecordState, SyncError> {
    let malformed = || {
        SyncError::new(
            SyncErrorCode::InvalidInput,
            "a record is a text type, a text id and fields of [value, clock] pairs",
        )
    };
    let Some(record_type) = text_member(value, "type") else {
        return Err(malformed());
    };
    let Some(id) = text_member(value, "id") else {
        return Err(malformed());
    };
    let Some(JsonValue::Object(members)) = value.get("fields") else {
        return Err(malformed());
    };
    let mut fields = BTreeMap::new();
    for (name, pair) in members {
        let JsonValue::Array(pair) = pair else {
            return Err(malformed());
        };
        match pair.as_slice() {
            [field, JsonValue::Str(clock)] => {
                fields.insert(name.clone(), (field.clone(), clock.clone()));
            }
            _ => return Err(malformed()),
        }
    }
    Ok(RecordState {
        record_type,
        id,
        fields,
    })
}

/// An account index as the ledger reads it. A `null` account is not listed. An object account carries
/// its `type`, `currency` and `kind` when they are text, and any other account is listed with nothing.
pub fn account_index_of(accounts: &JsonValue) -> AccountIndex {
    let mut index = AccountIndex::new();
    let JsonValue::Object(members) = accounts else {
        return index;
    };
    for (name, account) in members {
        match account {
            JsonValue::Null => {}
            JsonValue::Object(_) => {
                index.insert(
                    name.clone(),
                    AccountInfo {
                        account_type: text_member(account, "type"),
                        currency: text_member(account, "currency"),
                        kind: text_member(account, "kind"),
                    },
                );
            }
            _ => {
                index.insert(name.clone(), AccountInfo::default());
            }
        }
    }
    index
}

#[cfg(test)]
mod tests {
    use super::super::jcs::object;
    use super::super::merge::record_json;
    use super::*;

    fn text(value: &str) -> JsonValue {
        JsonValue::Str(value.to_string())
    }

    const CLOCK: &str = "00000000000100000123456789abcdef";

    #[test]
    fn a_record_reads_back_from_its_json_form() {
        let state = RecordState {
            record_type: "ledger.account".to_string(),
            id: "bank".to_string(),
            fields: BTreeMap::from([("name".to_string(), (text("KBank"), CLOCK.to_string()))]),
        };
        assert_eq!(record_of(&record_json(&state)).unwrap(), state);
    }

    #[test]
    fn a_record_that_is_not_a_record_is_invalid_input() {
        let missing_type = object(vec![("id", text("a")), ("fields", object(vec![]))]);
        let not_an_object = JsonValue::Array(vec![]);
        let field_not_a_pair = object(vec![
            ("type", text("ledger.tag")),
            ("id", text("a")),
            ("fields", object(vec![("name", text("x"))])),
        ]);
        let clock_not_text = object(vec![
            ("type", text("ledger.tag")),
            ("id", text("a")),
            (
                "fields",
                object(vec![(
                    "name",
                    JsonValue::Array(vec![text("x"), JsonValue::Int(1)]),
                )]),
            ),
        ]);
        for bad in [
            missing_type,
            not_an_object,
            field_not_a_pair,
            clock_not_text,
        ] {
            assert_eq!(
                record_of(&bad).unwrap_err().code,
                SyncErrorCode::InvalidInput,
                "{bad:?}"
            );
        }
    }

    #[test]
    fn an_account_index_lists_objects_by_their_text_members_and_other_values_bare() {
        let accounts = object(vec![
            (
                "bank",
                object(vec![
                    ("type", text("asset")),
                    ("currency", text("THB")),
                    ("kind", JsonValue::Int(3)),
                ]),
            ),
            ("gone", JsonValue::Null),
            ("bare", JsonValue::Bool(true)),
        ]);
        let index = account_index_of(&accounts);
        assert_eq!(index.len(), 2);
        assert_eq!(
            index["bank"],
            AccountInfo {
                account_type: Some("asset".to_string()),
                currency: Some("THB".to_string()),
                kind: None,
            }
        );
        assert_eq!(index["bare"], AccountInfo::default());
        assert!(account_index_of(&JsonValue::Null).is_empty());
    }
}
