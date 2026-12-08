//! The plans of a membership entry (ported from `packages/sync-core/src/log-plan.ts`; ADR 0004, decision
//! 2). Genesis starts the log. Every later entry must be signed by its author's current key, and that
//! author must be a member whose role allows the kind.

use super::bytes::from_hex;
use super::jcs::JsonValue;
use super::log_body::{body_keys_of, body_role, body_text, member};
use super::log_entry::{LogEntry, verify_entry};
use super::log_plan_more::{plan_key_change, plan_leave, plan_remove, plan_rotate, plan_transfer};
use super::log_rules::{Kind, Role, is_administrator, owner_only, takes_right_away};
use super::log_state::{
    LogState, Member, Outcome, Plan, ReplayProblem, member_of, replace_member, vouched_by_owner,
    with_members, without_left,
};

/// Genesis: the owner signs it with the key in its own body, and it starts epoch 1 (ADR 0004).
pub fn plan_genesis(entry: &LogEntry) -> Outcome {
    let account_id = body_text(&entry.body, "account_id");
    let keys = body_keys_of(&entry.body).ok_or(ReplayProblem::BadBody)?;
    if entry.author != account_id || !signed_by(entry, &keys.ed25519) {
        return Err(ReplayProblem::BadSignature);
    }
    let owner = Member {
        account_id: account_id.to_string(),
        role: Role::Owner,
        public_keys: keys,
        vouched_by: account_id.to_string(),
    };
    let state = LogState {
        space_id: entry.space_id.clone(),
        owner: account_id.to_string(),
        epoch: 0,
        n: 0,
        head: String::new(),
        members: vec![owner],
        commitments: Vec::new(),
        rotation_pending: Vec::new(),
    };
    Ok(Plan {
        state,
        starts_epoch: true,
        envelopes: true,
    })
}

/// Any later entry: it must be signed by its author's current key, and that author must be a member.
pub fn plan_entry(state: &LogState, entry: &LogEntry) -> Outcome {
    if entry.kind == Kind::Genesis {
        return Err(ReplayProblem::GenesisMisplaced);
    }
    let signer = member_of(state, &entry.author).ok_or(ReplayProblem::UnknownAuthor)?;
    if !signed_by(entry, &signer.public_keys.ed25519) {
        return Err(ReplayProblem::BadSignature);
    }
    let role = signer.role;
    match entry.kind {
        Kind::Add => plan_add(state, entry, role),
        Kind::SetRole => plan_set_role(state, entry, role),
        Kind::Remove => plan_remove(state, entry, role),
        Kind::Leave => plan_leave(state, entry, role),
        Kind::Rotate => plan_rotate(state, entry, role),
        Kind::KeyChange => plan_key_change(state, entry, role),
        Kind::Transfer => plan_transfer(state, entry, role),
        Kind::Genesis => Err(ReplayProblem::GenesisMisplaced),
    }
}

/// True when the entry's signature verifies under a hex Ed25519 key. A key that is not hex is false.
pub fn signed_by(entry: &LogEntry, ed25519_hex: &str) -> bool {
    match from_hex(ed25519_hex) {
        Ok(public_key) => verify_entry(entry, &public_key),
        Err(_) => false,
    }
}

/// Add: an owner or admin adds a member; only the owner adds an admin or emergency member.
fn plan_add(state: &LogState, entry: &LogEntry, role: Role) -> Outcome {
    let granted = body_role(&entry.body).ok_or(ReplayProblem::BadBody)?;
    if !is_administrator(role) || (owner_only(granted) && role != Role::Owner) {
        return Err(ReplayProblem::Forbidden);
    }
    let account_id = body_text(&entry.body, "account_id");
    if member_of(state, account_id).is_some() {
        return Err(ReplayProblem::BadTarget);
    }
    let member = Member {
        account_id: account_id.to_string(),
        role: granted,
        public_keys: body_keys_of(&entry.body).ok_or(ReplayProblem::BadBody)?,
        vouched_by: entry.author.clone(),
    };
    let mut members = state.members.clone();
    members.push(member);
    let next = without_left(with_members(state.clone(), members), account_id);
    Ok(Plan {
        state: next,
        starts_epoch: is_from_now(entry),
        envelopes: true,
    })
}

/// True when an `add` starts a new epoch: its history is `from-now`.
fn is_from_now(entry: &LogEntry) -> bool {
    matches!(member(&entry.body, "history"), Some(JsonValue::Str(text)) if text == "from-now")
}

/// Set-role: an owner or admin changes a role; the owner's own role never changes here.
fn plan_set_role(state: &LogState, entry: &LogEntry, role: Role) -> Outcome {
    let target =
        member_of(state, body_text(&entry.body, "account_id")).ok_or(ReplayProblem::BadTarget)?;
    let granted = body_role(&entry.body).ok_or(ReplayProblem::BadBody)?;
    if !is_administrator(role) || target.role == Role::Owner {
        return Err(ReplayProblem::Forbidden);
    }
    if (owner_only(target.role) || owner_only(granted)) && role != Role::Owner {
        return Err(ReplayProblem::Forbidden);
    }
    if owner_only(granted) && !vouched_by_owner(state, target) {
        return Err(ReplayProblem::Forbidden);
    }
    let starts_epoch = takes_right_away(target.role, granted);
    let moved = Member {
        role: granted,
        ..target.clone()
    };
    Ok(Plan {
        state: with_members(state.clone(), replace_member(&state.members, &moved)),
        starts_epoch,
        envelopes: starts_epoch,
    })
}
