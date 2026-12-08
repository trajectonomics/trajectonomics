//! Whether a push may skip the mass-change hold and the rate limit through its `cause` (ported from
//! `packages/sync-core/src/cause.ts`; ADR 0002, decision 4).

use super::cause_concern::{concerned_by, typed_entry};
use super::cause_state::{prefix, state_of};
use super::jcs::{JsonValue, is_safe_integer};
use super::log_body::{body_keys_of, body_text};
use super::log_rules::{Kind, can_write, is_administrator};
use super::log_state::{LogState, member_of};

/// A push's `cause` as the claim carries it: a log entry number, `restore`, or anything else.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum CauseMark {
    /// A deliberate restore, which an owner or admin at the head may make.
    Restore,
    /// A log entry number, as a JSON number (so it is a safe integer when it can name an entry).
    Entry(f64),
    /// A value that is neither, which never exempts a change.
    Other,
}

/// A push's cause claim: the cause, the pusher, the record's previous author, the number of the head
/// that previous change was signed at, and the number of the head this change is signed at. A head
/// number that is not a JSON number is `None`, which is never a safe integer.
#[derive(Clone, Debug, PartialEq)]
pub struct CauseClaim {
    pub cause: CauseMark,
    pub pusher: String,
    pub previous_author: String,
    pub previous_head_n: Option<f64>,
    pub new_head_n: Option<f64>,
}

/// Whether the claim may skip the hold. Callers must first replay the log, since `check_cause` takes
/// the space from the first entry and does not check the remembered head, so it trusts the caller for
/// both. A log that does not replay gives `false`.
///
/// A `restore` needs an owner or admin at the head. A log entry number needs the previous change to be
/// signed before that entry and the new change at or after it, but no later than the log's head, so a
/// re-sign cannot be replayed from before the entry. Then one of: a `remove`, a write-removing
/// `set-role` or a `rotate` that the owner or an admin at the head wrote and that concerns the
/// previous author; or a `key-change` that replaced the pusher's own Ed25519 key, by a pusher who
/// writes at the head. A change of the X25519 key alone leaves every signature valid, so it opens no
/// exemption.
pub fn check_cause(claim: &CauseClaim, entries: &[JsonValue]) -> bool {
    let Some(head) = state_of(entries) else {
        return false;
    };
    let index = match claim.cause {
        CauseMark::Restore => return administers(&head, &claim.pusher),
        CauseMark::Entry(index) => index,
        CauseMark::Other => return false,
    };
    if !brackets_entry(claim, index, head.n) {
        return false;
    }
    let Some(position) = position_of(index) else {
        return false;
    };
    let Some(entry) = typed_entry(entries, position) else {
        return false;
    };
    if entry.kind == Kind::KeyChange {
        return own_key_change(entries, position, claim, &head);
    }
    administers(&head, &claim.pusher)
        && entry.author == claim.pusher
        && concerned_by(entries, position, &claim.previous_author)
}

/// The position of a log entry number, when it is a non-negative whole number.
fn position_of(index: f64) -> Option<usize> {
    if !is_safe_integer(index) || index < 0.0 {
        return None;
    }
    Some(index as usize)
}

/// The head numbers bracket the entry: the previous head is before it, and the new head is at or after
/// it but no later than the log's head.
fn brackets_entry(claim: &CauseClaim, index: f64, head_n: i64) -> bool {
    is_safe_integer(index)
        && claim
            .previous_head_n
            .is_some_and(|previous| is_safe_integer(previous) && previous < index)
        && claim
            .new_head_n
            .is_some_and(|new| is_safe_integer(new) && new >= index && new <= head_n as f64)
}

/// A key-change that really replaced the member's signing key, re-signed by that member.
fn own_key_change(
    entries: &[JsonValue],
    index: usize,
    claim: &CauseClaim,
    head: &LogState,
) -> bool {
    let Some(entry) = typed_entry(entries, index) else {
        return false;
    };
    let member = body_text(&entry.body, "account_id");
    let prior = state_of(prefix(entries, index));
    let Some(before) = prior.as_ref().and_then(|state| member_of(state, member)) else {
        return false;
    };
    let Some(keys) = body_keys_of(&entry.body) else {
        return false;
    };
    let replaced = before.public_keys.ed25519 != keys.ed25519;
    replaced && claim.pusher == member && claim.previous_author == member && writes(head, member)
}

fn administers(state: &LogState, account_id: &str) -> bool {
    member_of(state, account_id).is_some_and(|member| is_administrator(member.role))
}

fn writes(state: &LogState, account_id: &str) -> bool {
    member_of(state, account_id).is_some_and(|member| can_write(member.role))
}
