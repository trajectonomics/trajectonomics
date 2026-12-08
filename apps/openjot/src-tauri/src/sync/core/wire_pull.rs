//! The pull body (ported from `packages/sync-core/src/wire-pull.ts`): `POST /v1/spaces/{id}/pull` asks
//! for the changes after `cursor`, at most `limit` of them. A page holds from 1 to `pull_page` changes.

use super::jcs::{JsonValue, safe_natural};
use super::wire_fields::{WireCode, WireResult, fail, integer_of, member, record_with};
use super::wire_limits::WIRE_LIMITS;

/// A pull request: the cursor, and the page size.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PullRequest {
    pub cursor: i64,
    pub limit: usize,
}

/// Checks a pull request, `{cursor, limit}`: `limit` is from 1 to `pull_page`. The cursor is checked first.
pub fn validate_pull(input: &JsonValue) -> WireResult<PullRequest> {
    let body = record_with(Some(input), &["cursor", "limit"], &[], "pull")?;
    let cursor = integer_of(member(body, "cursor"), "cursor")?;
    let limit = member(body, "limit")
        .and_then(safe_natural)
        .and_then(|limit| usize::try_from(limit).ok())
        .filter(|limit| (1..=WIRE_LIMITS.pull_page).contains(limit))
        .ok_or(fail(WireCode::BadLimit, "limit"))?;
    Ok(PullRequest { cursor, limit })
}

#[cfg(test)]
mod tests {
    use super::super::jcs::object;
    use super::*;

    fn pull(cursor: JsonValue, limit: JsonValue) -> JsonValue {
        object(vec![("cursor", cursor), ("limit", limit)])
    }

    #[test]
    fn a_page_is_one_to_a_thousand_changes() {
        assert_eq!(
            validate_pull(&pull(JsonValue::Int(0), JsonValue::Int(1))),
            Ok(PullRequest {
                cursor: 0,
                limit: 1
            })
        );
        assert_eq!(
            validate_pull(&pull(JsonValue::Int(5), JsonValue::Int(1000))),
            Ok(PullRequest {
                cursor: 5,
                limit: 1000
            })
        );
        // `2.0` is the integer 2.
        assert_eq!(
            validate_pull(&pull(JsonValue::Int(0), JsonValue::Float(2.0)))
                .map(|request| request.limit),
            Ok(2)
        );
        for limit in [
            JsonValue::Int(0),
            JsonValue::Int(1001),
            JsonValue::Str("5".to_string()),
            JsonValue::Float(1.5),
            JsonValue::Int(9_007_199_254_740_992),
            JsonValue::Null,
        ] {
            assert_eq!(
                validate_pull(&pull(JsonValue::Int(0), limit.clone())).err(),
                Some(fail(WireCode::BadLimit, "limit")),
                "{limit:?}"
            );
        }
    }

    #[test]
    fn a_repeated_key_reads_as_its_last_value_as_json_parse_reads_it() {
        // `JSON.parse` keeps the last of two `cursor` keys, so the page starts at 7, not 5.
        let repeated = object(vec![
            ("cursor", JsonValue::Int(5)),
            ("cursor", JsonValue::Int(7)),
            ("limit", JsonValue::Int(1)),
        ]);
        assert_eq!(
            validate_pull(&repeated),
            Ok(PullRequest {
                cursor: 7,
                limit: 1
            })
        );
    }

    #[test]
    fn a_cursor_is_checked_before_the_limit_and_read_as_a_javascript_number() {
        assert_eq!(
            validate_pull(&pull(JsonValue::Float(1e2), JsonValue::Int(1)))
                .map(|request| request.cursor),
            Ok(100)
        );
        assert_eq!(
            validate_pull(&pull(
                JsonValue::Int(9_007_199_254_740_992),
                JsonValue::Int(0)
            ))
            .err(),
            Some(fail(WireCode::BadInteger, "cursor"))
        );
    }

    #[test]
    fn a_pull_has_exactly_its_two_fields() {
        let extra = object(vec![
            ("cursor", JsonValue::Int(0)),
            ("limit", JsonValue::Int(1)),
            ("x", JsonValue::Null),
        ]);
        assert_eq!(
            validate_pull(&extra).err(),
            Some(fail(WireCode::UnknownField, "pull"))
        );
    }
}
