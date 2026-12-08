//! The pull response body (ported from `packages/sync-core/src/wire-pull-response.ts`): at most a page
//! of changes in ascending `seq`, each field in the form a push uses, and a cursor at or past the last
//! `seq`. Signatures are for the devices to check.

use super::change::{Cause, LOG_HEAD_BYTES};
use super::jcs::JsonValue;
use super::record::BLIND_ID_BYTES;
use super::suite::ED25519_SIGNATURE_BYTES;
use super::wire_bytes::{bytes_of, ciphertext_of};
use super::wire_fields::{
    WireCode, WireResult, account_text, cause_of, epoch_of, fail, integer_of, member, record_with,
};
use super::wire_limits::WIRE_LIMITS;

const CHANGE_FIELDS: [&str; 7] = [
    "seq",
    "blind_id",
    "epoch",
    "author",
    "log_head",
    "ciphertext",
    "signature",
];

/// One change on a pull page: the relay's `seq`, then the change as a push sent it (ADR 0002, decision 5).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PulledChange {
    pub seq: i64,
    pub blind_id: Vec<u8>,
    pub epoch: i64,
    pub author: String,
    pub log_head: Vec<u8>,
    pub ciphertext: Vec<u8>,
    pub signature: Vec<u8>,
    pub cause: Option<Cause>,
}

/// A pull response: a page of changes, the cursor, and whether more changes follow.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PullResponse {
    pub changes: Vec<PulledChange>,
    pub cursor: i64,
    pub more: bool,
}

/// Checks a pull response, `{changes, cursor, more}`. It returns the first problem found.
pub fn validate_pull_response(input: &JsonValue) -> WireResult<PullResponse> {
    let body = record_with(
        Some(input),
        &["changes", "cursor", "more"],
        &[],
        "pull-response",
    )?;
    let changes = changes_of(member(body, "changes"))?;
    let cursor = integer_of(member(body, "cursor"), "cursor")?;
    if cursor < last_seq(&changes) {
        return Err(fail(WireCode::BadInteger, "cursor"));
    }
    let more = match member(body, "more") {
        Some(JsonValue::Bool(more)) => *more,
        _ => return Err(fail(WireCode::BadField, "more")),
    };
    Ok(PullResponse {
        changes,
        cursor,
        more,
    })
}

fn changes_of(value: Option<&JsonValue>) -> WireResult<Vec<PulledChange>> {
    let Some(JsonValue::Array(list)) = value else {
        return Err(fail(WireCode::BadField, "changes"));
    };
    if list.len() > WIRE_LIMITS.pull_page {
        return Err(fail(WireCode::TooManyChanges, "changes"));
    }
    let mut changes = Vec::with_capacity(list.len());
    for item in list {
        let change = change_of(item)?;
        if change.seq <= last_seq(&changes) {
            return Err(fail(WireCode::OutOfOrder, "changes"));
        }
        changes.push(change);
    }
    Ok(changes)
}

/// The `seq` of the last change, or 0 for an empty page.
fn last_seq(changes: &[PulledChange]) -> i64 {
    changes.last().map_or(0, |change| change.seq)
}

fn change_of(item: &JsonValue) -> WireResult<PulledChange> {
    let record = record_with(Some(item), &CHANGE_FIELDS, &["cause"], "change")?;
    let seq = integer_of(member(record, "seq"), "seq")?;
    let blind_id = bytes_of(member(record, "blind_id"), BLIND_ID_BYTES, "blind_id")?;
    let epoch = epoch_of(member(record, "epoch"), "epoch")?;
    let author =
        account_text(member(record, "author")).ok_or(fail(WireCode::BadField, "author"))?;
    let log_head = bytes_of(member(record, "log_head"), LOG_HEAD_BYTES, "log_head")?;
    let ciphertext = ciphertext_of(member(record, "ciphertext"), "ciphertext")?;
    let signature = bytes_of(
        member(record, "signature"),
        ED25519_SIGNATURE_BYTES,
        "signature",
    )?;
    let cause = cause_of(member(record, "cause"))?;
    Ok(PulledChange {
        seq,
        blind_id,
        epoch,
        author,
        log_head,
        ciphertext,
        signature,
        cause,
    })
}

#[cfg(test)]
mod tests {
    use super::super::base64url::to_base64url;
    use super::super::jcs::object;
    use super::*;

    fn pulled_full(seq: JsonValue, epoch: JsonValue, author: JsonValue) -> JsonValue {
        object(vec![
            ("seq", seq),
            ("blind_id", JsonValue::Str(to_base64url(&[1; 16]))),
            ("epoch", epoch),
            ("author", author),
            ("log_head", JsonValue::Str(to_base64url(&[2; 32]))),
            ("ciphertext", JsonValue::Str(to_base64url(&[3; 41]))),
            ("signature", JsonValue::Str(to_base64url(&[4; 64]))),
        ])
    }

    fn pulled(seq: JsonValue) -> JsonValue {
        pulled_full(seq, JsonValue::Int(0), JsonValue::Str("amy".to_string()))
    }

    fn page(changes: Vec<JsonValue>, cursor: JsonValue, more: JsonValue) -> JsonValue {
        object(vec![
            ("changes", JsonValue::Array(changes)),
            ("cursor", cursor),
            ("more", more),
        ])
    }

    #[test]
    fn a_page_is_in_ascending_seq_and_its_cursor_is_not_before_the_last_seq() {
        let accepted = validate_pull_response(&page(
            vec![pulled(JsonValue::Int(1)), pulled(JsonValue::Int(3))],
            JsonValue::Int(3),
            JsonValue::Bool(false),
        ))
        .unwrap();
        let seqs: Vec<i64> = accepted.changes.iter().map(|change| change.seq).collect();
        assert_eq!(seqs, vec![1, 3]);
        assert!(!accepted.more);
        assert_eq!(
            validate_pull_response(&page(
                vec![pulled(JsonValue::Int(3))],
                JsonValue::Int(2),
                JsonValue::Bool(true),
            ))
            .err(),
            Some(fail(WireCode::BadInteger, "cursor"))
        );
        assert_eq!(
            validate_pull_response(&page(
                vec![pulled(JsonValue::Int(3)), pulled(JsonValue::Int(3))],
                JsonValue::Int(3),
                JsonValue::Bool(false),
            ))
            .err(),
            Some(fail(WireCode::OutOfOrder, "changes"))
        );
        // The first `seq` must be above the empty page's 0, so a `seq` of 0 is out of order.
        assert_eq!(
            validate_pull_response(&page(
                vec![pulled(JsonValue::Int(0))],
                JsonValue::Int(0),
                JsonValue::Bool(false),
            ))
            .err(),
            Some(fail(WireCode::OutOfOrder, "changes"))
        );
    }

    #[test]
    fn an_author_is_a_non_empty_text_with_a_prefixable_form() {
        for author in [
            JsonValue::Str(String::new()),
            JsonValue::IllFormed(vec![0xd800]),
            JsonValue::Int(1),
        ] {
            assert_eq!(
                validate_pull_response(&page(
                    vec![pulled_full(
                        JsonValue::Int(1),
                        JsonValue::Int(0),
                        author.clone()
                    )],
                    JsonValue::Int(1),
                    JsonValue::Bool(false),
                ))
                .err(),
                Some(fail(WireCode::BadField, "author")),
                "{author:?}"
            );
        }
    }

    #[test]
    fn seq_epoch_and_cursor_are_read_as_javascript_numbers() {
        let accepted = validate_pull_response(&page(
            vec![pulled(JsonValue::Float(1.0))],
            JsonValue::Float(1e2),
            JsonValue::Bool(true),
        ))
        .unwrap();
        assert_eq!((accepted.changes[0].seq, accepted.cursor), (1, 100));
        assert_eq!(
            validate_pull_response(&page(
                vec![pulled(JsonValue::Int(9_007_199_254_740_992))],
                JsonValue::Int(0),
                JsonValue::Bool(true),
            ))
            .err(),
            Some(fail(WireCode::BadInteger, "seq"))
        );
        assert_eq!(
            validate_pull_response(&page(
                vec![pulled_full(
                    JsonValue::Int(1),
                    JsonValue::Float(4_294_967_296.0),
                    JsonValue::Str("amy".to_string()),
                )],
                JsonValue::Int(1),
                JsonValue::Bool(false),
            ))
            .err(),
            Some(fail(WireCode::BadInteger, "epoch"))
        );
    }

    #[test]
    fn a_page_holds_at_most_a_thousand_changes_and_more_is_a_boolean() {
        let too_many: Vec<JsonValue> = (1..=1001).map(|seq| pulled(JsonValue::Int(seq))).collect();
        assert_eq!(
            validate_pull_response(&page(
                too_many,
                JsonValue::Int(1001),
                JsonValue::Bool(false)
            ))
            .err(),
            Some(fail(WireCode::TooManyChanges, "changes"))
        );
        assert_eq!(
            validate_pull_response(&page(vec![], JsonValue::Int(0), JsonValue::Int(1))).err(),
            Some(fail(WireCode::BadField, "more"))
        );
        let without_fields = object(vec![("changes", JsonValue::Array(vec![]))]);
        assert_eq!(
            validate_pull_response(&without_fields).err(),
            Some(fail(WireCode::MissingField, "pull-response"))
        );
    }
}
