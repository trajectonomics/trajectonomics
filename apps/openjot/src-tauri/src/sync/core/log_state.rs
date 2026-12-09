//! The state a membership log replays to (ported from `packages/sync-core/src/log-state.ts`; ADR 0004,
//! decisions 2 and 3). Members are kept in UTF-8 order of account id, so the state is the same on
//! every device.

use super::jcs::JsonObject;
use super::log_rules::{Kind, Role};
use super::order::compare_utf8;

/// A member's two public identity keys, as lowercase hex.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PublicKeys {
    pub x25519: String,
    pub ed25519: String,
}

/// A member of a space, with the author of the entry that last set their keys.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Member {
    pub account_id: String,
    pub role: Role,
    pub public_keys: PublicKeys,
    /// The author of the `add` or `key-change` that last set these keys; the owner at genesis.
    pub vouched_by: String,
    /// The first epoch this member may receive: 1 for genesis and an `add` with history all, the epoch
    /// the `add` starts for history from-now (ADR 0012, decision 1). A `key-change` re-seals from here.
    pub from_epoch: i64,
}

/// The key commitment that starts an epoch.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Commitment {
    pub epoch: i64,
    pub key_commit: String,
}

/// The space's membership as a replay of its log leaves it (ADR 0004, decisions 2 and 3).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LogState {
    pub space_id: String,
    pub owner: String,
    pub epoch: i64,
    pub n: i64,
    pub head: String,
    pub members: Vec<Member>,
    pub commitments: Vec<Commitment>,
    /// The members who left since the last new epoch, which the next `rotate` re-signs for.
    pub rotation_pending: Vec<String>,
}

/// Why a membership entry is rejected. The codes are stable and the shared vectors pin them.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ReplayProblem {
    NoGenesis,
    GenesisMisplaced,
    BadShape,
    WrongSpace,
    BadN,
    BadPrevHash,
    BadBody,
    BadSignature,
    UnknownAuthor,
    Forbidden,
    BadTarget,
    BadEpoch,
    BadKeyCommit,
    BadEnvelopesHash,
    Forked,
}

impl ReplayProblem {
    /// The problem's TypeScript spelling.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::NoGenesis => "no-genesis",
            Self::GenesisMisplaced => "genesis-misplaced",
            Self::BadShape => "bad-shape",
            Self::WrongSpace => "wrong-space",
            Self::BadN => "bad-n",
            Self::BadPrevHash => "bad-prev-hash",
            Self::BadBody => "bad-body",
            Self::BadSignature => "bad-signature",
            Self::UnknownAuthor => "unknown-author",
            Self::Forbidden => "forbidden",
            Self::BadTarget => "bad-target",
            Self::BadEpoch => "bad-epoch",
            Self::BadKeyCommit => "bad-key-commit",
            Self::BadEnvelopesHash => "bad-envelopes-hash",
            Self::Forked => "forked",
        }
    }
}

/// What an accepted entry does: the state after its effect, and whether it starts an epoch or needs
/// envelopes.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Plan {
    pub state: LogState,
    pub starts_epoch: bool,
    pub envelopes: bool,
}

/// An entry's plan, or the problem that rejects it.
pub type Outcome = Result<Plan, ReplayProblem>;

/// A membership entry as the per-kind rules read it, before its signature: its author, its kind and its
/// body. Every signed entry is one, so a replay and a draft check run the same rules (ADR 0010, decision 5).
/// The fields borrow, so a replay checks an entry without copying its body.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Draft<'a> {
    pub author: &'a str,
    pub kind: Kind,
    pub body: &'a JsonObject,
}

/// The member with an account id, or `None` for a non-member.
pub fn member_of<'a>(state: &'a LogState, account_id: &str) -> Option<&'a Member> {
    state
        .members
        .iter()
        .find(|member| member.account_id == account_id)
}

/// The state with its members replaced, kept in UTF-8 order of account id.
pub fn with_members(mut state: LogState, members: Vec<Member>) -> LogState {
    let mut sorted = members;
    sorted.sort_by(|a, b| compare_utf8(&a.account_id, &b.account_id));
    state.members = sorted;
    state
}

/// The members with one replaced: the member with the same account id as `next`.
pub fn replace_member(members: &[Member], next: &Member) -> Vec<Member> {
    members
        .iter()
        .map(|member| {
            if member.account_id == next.account_id {
                next.clone()
            } else {
                member.clone()
            }
        })
        .collect()
}

/// The state with one more member in `rotation_pending`, kept in UTF-8 order.
pub fn with_left(mut state: LogState, account_id: &str) -> LogState {
    state.rotation_pending.push(account_id.to_string());
    state.rotation_pending.sort_by(|a, b| compare_utf8(a, b));
    state
}

/// The state with a member no longer in `rotation_pending`: a member who left and is added again is
/// not a leaver.
pub fn without_left(mut state: LogState, account_id: &str) -> LogState {
    state.rotation_pending.retain(|id| id != account_id);
    state
}

/// True when the owner vouched for a member's keys, so the owner may make them an admin or an
/// emergency contact, or hand them ownership (ADR 0004, decision 2).
pub fn vouched_by_owner(state: &LogState, member: &Member) -> bool {
    member.vouched_by == state.owner
}

#[cfg(test)]
mod tests {
    use super::*;

    fn member(account_id: &str, role: Role) -> Member {
        Member {
            account_id: account_id.to_string(),
            role,
            public_keys: PublicKeys {
                x25519: "00".repeat(32),
                ed25519: "11".repeat(32),
            },
            vouched_by: "acc-ana".to_string(),
            from_epoch: 1,
        }
    }

    fn state(members: Vec<Member>) -> LogState {
        LogState {
            space_id: "d217bfb964594d4ba7ec4c4332e6e8ee".to_string(),
            owner: "acc-ana".to_string(),
            epoch: 1,
            n: 0,
            head: String::new(),
            members,
            commitments: Vec::new(),
            rotation_pending: Vec::new(),
        }
    }

    #[test]
    fn every_problem_has_its_spelling() {
        assert_eq!(ReplayProblem::NoGenesis.as_str(), "no-genesis");
        assert_eq!(ReplayProblem::Forked.as_str(), "forked");
        assert_eq!(
            ReplayProblem::BadEnvelopesHash.as_str(),
            "bad-envelopes-hash"
        );
        assert_eq!(ReplayProblem::UnknownAuthor.as_str(), "unknown-author");
    }

    #[test]
    fn with_members_keeps_the_members_in_utf8_order_and_member_of_finds_them() {
        let s = with_members(
            state(vec![]),
            vec![
                member("acc-cam", Role::Writer),
                member("acc-ana", Role::Owner),
            ],
        );
        let order: Vec<&str> = s.members.iter().map(|m| m.account_id.as_str()).collect();
        assert_eq!(order, vec!["acc-ana", "acc-cam"]);
        assert_eq!(member_of(&s, "acc-cam").map(|m| m.role), Some(Role::Writer));
        assert!(member_of(&s, "acc-bo").is_none());
    }

    #[test]
    fn replace_member_swaps_the_one_with_the_same_account() {
        let members = vec![
            member("acc-ana", Role::Owner),
            member("acc-bo", Role::Reader),
        ];
        let replaced = replace_member(&members, &member("acc-bo", Role::Admin));
        assert_eq!(replaced[1].role, Role::Admin);
        assert_eq!(replaced[0].role, Role::Owner);
    }

    #[test]
    fn leavers_are_added_sorted_and_removed_on_rejoin() {
        let s = with_left(state(vec![]), "acc-cam");
        let s = with_left(s, "acc-bo");
        assert_eq!(s.rotation_pending, vec!["acc-bo", "acc-cam"]);
        let s = without_left(s, "acc-bo");
        assert_eq!(s.rotation_pending, vec!["acc-cam"]);
    }

    #[test]
    fn a_leaver_listed_twice_stays_listed_twice() {
        let s = with_left(state(vec![]), "acc-cam");
        let s = with_left(s, "acc-cam");
        assert_eq!(s.rotation_pending, vec!["acc-cam", "acc-cam"]);
    }

    #[test]
    fn the_vouching_member_is_the_owner_only_when_the_owner_vouched() {
        let s = state(vec![]);
        assert!(vouched_by_owner(&s, &member("acc-bo", Role::Writer)));
        let mut by_other = member("acc-bo", Role::Writer);
        by_other.vouched_by = "acc-bo".to_string();
        assert!(!vouched_by_owner(&s, &by_other));
    }
}
