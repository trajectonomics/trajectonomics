//! The members whose records a writer must re-sign after its entry (ported from
//! `packages/sync-core/src/log-resign.ts`; ADR 0004, decision 3). It is the member a `remove` takes away, the
//! member a `set-role` takes writing away from, and, for any entry that starts an epoch, each member who left
//! since the last one. A `key-change` is re-signed on the member's own device, and ADR 0010 defers writing
//! one, so it is not listed.

use std::collections::BTreeSet;

use super::jcs::JsonObject;
use super::log_body::{body_role, body_text};
use super::log_entry::LogEntry;
use super::log_rules::{Kind, can_write};
use super::log_state::{LogState, member_of};

/// The members whose records the writer of `entry` must re-sign after it: each id once, in UTF-8 order.
/// A new epoch clears the leavers the replay waits on (`rotationPending`), whether the entry is the `rotate`
/// or a `remove` that came first, so the re-sign's cause is either (ADR 0004, decision 3).
pub fn resign_targets(state_before: &LogState, entry: &LogEntry) -> Vec<String> {
    let leavers = if entry.key_commit.is_none() {
        Vec::new()
    } else {
        state_before.rotation_pending.clone()
    };
    let mut targets: BTreeSet<String> = leavers.into_iter().collect();
    targets.extend(taken_away(state_before, entry));
    targets.into_iter().collect()
}

/// The member a `remove`, or a `set-role` that takes writing away, takes from (`takenAway`).
fn taken_away(state_before: &LogState, entry: &LogEntry) -> Vec<String> {
    match entry.kind {
        Kind::Remove => vec![body_text(&entry.body, "account_id").to_string()],
        Kind::SetRole if takes_writing_away(state_before, &entry.body) => {
            vec![body_text(&entry.body, "account_id").to_string()]
        }
        _ => Vec::new(),
    }
}

/// True when a `set-role` moves its member from a role that writes to one that does not (ADR 0004, decision 3).
fn takes_writing_away(state: &LogState, body: &JsonObject) -> bool {
    let was = member_of(state, body_text(body, "account_id")).map(|member| member.role);
    was.is_some_and(can_write) && !body_role(body).is_some_and(can_write)
}

#[cfg(test)]
mod tests {
    use super::super::jcs::{JsonValue, object};
    use super::super::log_entry::UnsignedEntry;
    use super::super::log_rules::Role;
    use super::super::log_state::{Member, PublicKeys};
    use super::*;

    const SPACE: &str = "d217bfb964594d4ba7ec4c4332e6e8ee";

    fn account(name: &str) -> String {
        format!("acc-{name}")
    }

    fn member(name: &str, role: Role) -> Member {
        Member {
            account_id: account(name),
            role,
            public_keys: PublicKeys {
                x25519: "00".repeat(32),
                ed25519: "11".repeat(32),
            },
            vouched_by: account("ana"),
            from_epoch: 1,
        }
    }

    /// The state a replay of the team would leave before its last entry: its members and, after a leave, the
    /// leavers waiting for a rotation. `resign_targets` reads only these, so the test builds them directly.
    fn state(members: Vec<Member>, leavers: &[&str]) -> LogState {
        LogState {
            space_id: SPACE.to_string(),
            owner: account("ana"),
            epoch: 1,
            n: 3,
            head: "00".repeat(32),
            members,
            commitments: Vec::new(),
            rotation_pending: leavers.iter().map(|name| account(name)).collect(),
        }
    }

    fn entry(kind: Kind, body: JsonObject, key_commit: bool) -> LogEntry {
        LogEntry {
            unsigned: UnsignedEntry {
                space_id: SPACE.to_string(),
                n: 4,
                prev_hash: "00".repeat(32),
                author: account("ana"),
                kind,
                body,
                epoch: 2,
                key_commit: key_commit.then(|| "11".repeat(32)),
                envelopes_hash: None,
            },
            signature: "00".repeat(64),
        }
    }

    fn body(pairs: Vec<(&str, JsonValue)>) -> JsonObject {
        match object(pairs) {
            JsonValue::Object(members) => members,
            _ => unreachable!("object() builds an object"),
        }
    }

    fn account_body(name: &str) -> JsonObject {
        body(vec![("account_id", JsonValue::Str(account(name)))])
    }

    fn role_body(name: &str, role: &str) -> JsonObject {
        body(vec![
            ("account_id", JsonValue::Str(account(name))),
            ("role", JsonValue::Str(role.to_string())),
        ])
    }

    /// The team: ana (owner), bo (writer) and cy (reader), with nobody waiting for a rotation.
    fn team() -> Vec<Member> {
        vec![
            member("ana", Role::Owner),
            member("bo", Role::Writer),
            member("cy", Role::Reader),
        ]
    }

    #[test]
    fn a_remove_re_signs_the_member_it_takes_away() {
        let before = state(team(), &[]);
        let remove = entry(Kind::Remove, account_body("bo"), true);
        assert_eq!(resign_targets(&before, &remove), vec![account("bo")]);
    }

    #[test]
    fn a_set_role_that_takes_writing_away_re_signs_its_member() {
        let before = state(team(), &[]);
        let demote = entry(Kind::SetRole, role_body("bo", "reader"), true);
        assert_eq!(resign_targets(&before, &demote), vec![account("bo")]);
    }

    #[test]
    fn a_set_role_that_keeps_writing_re_signs_nobody() {
        let before = state(team(), &[]);
        let promote = entry(Kind::SetRole, role_body("bo", "admin"), false);
        assert!(resign_targets(&before, &promote).is_empty());
    }

    #[test]
    fn a_rotate_re_signs_each_leaver_its_new_epoch_leaves_out() {
        // After `leave(cy)`: cy is off the team and waits for a rotation.
        let before = state(
            vec![member("ana", Role::Owner), member("bo", Role::Writer)],
            &["cy"],
        );
        let rotate = entry(Kind::Rotate, body(vec![]), true);
        assert_eq!(resign_targets(&before, &rotate), vec![account("cy")]);
    }

    #[test]
    fn a_remove_after_a_leave_also_re_signs_the_leaver_whose_rotate_it_replaces() {
        let before = state(
            vec![member("ana", Role::Owner), member("bo", Role::Writer)],
            &["cy"],
        );
        let remove = entry(Kind::Remove, account_body("bo"), true);
        let mut expected = vec![account("bo"), account("cy")];
        expected.sort();
        assert_eq!(resign_targets(&before, &remove), expected);
    }

    #[test]
    fn an_add_from_now_after_a_leave_re_signs_the_leaver_since_its_new_epoch_clears_them() {
        let before = state(
            vec![member("ana", Role::Owner), member("bo", Role::Writer)],
            &["cy"],
        );
        let add = entry(
            Kind::Add,
            body(vec![
                ("account_id", JsonValue::Str(account("ed"))),
                ("role", JsonValue::Str("writer".to_string())),
                ("history", JsonValue::Str("from-now".to_string())),
            ]),
            true,
        );
        assert_eq!(resign_targets(&before, &add), vec![account("cy")]);
    }

    #[test]
    fn an_add_re_signs_nobody() {
        let before = state(team(), &[]);
        let add = entry(
            Kind::Add,
            body(vec![
                ("account_id", JsonValue::Str(account("ed"))),
                ("role", JsonValue::Str("writer".to_string())),
                ("history", JsonValue::Str("all".to_string())),
            ]),
            false,
        );
        assert!(resign_targets(&before, &add).is_empty());
    }

    #[test]
    fn a_leaver_listed_twice_is_re_signed_once_and_the_list_is_in_utf8_order() {
        let before = state(vec![member("ana", Role::Owner)], &["cy", "bo", "cy"]);
        let rotate = entry(Kind::Rotate, body(vec![]), true);
        assert_eq!(
            resign_targets(&before, &rotate),
            vec![account("bo"), account("cy")]
        );
    }
}
