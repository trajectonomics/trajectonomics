//! The plans of a membership entry (ported from `packages/sync-core/src/log-plan.ts`; ADR 0004, decision
//! 2). Genesis starts the log. Every later entry must be signed by its author's current key, and that
//! author must be a member whose role allows the kind. A draft (ADR 0010, decision 5) runs the same per-kind
//! rules with no signature, so a draft refused here is refused by a log too.

use super::bytes::from_hex;
use super::jcs::{JsonObject, JsonValue};
use super::log_body::{body_keys_of, body_role, body_text, member};
use super::log_entry::{LogEntry, verify_entry};
use super::log_plan_more::{plan_key_change, plan_leave, plan_remove, plan_rotate, plan_transfer};
use super::log_rules::{Kind, Role, is_administrator, owner_only, takes_right_away};
use super::log_state::{
    Draft, LogState, Member, Outcome, Plan, ReplayProblem, member_of, replace_member,
    vouched_by_owner, with_members, without_left,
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
        from_epoch: 1,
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
    let draft = Draft {
        author: entry.author.as_str(),
        kind: entry.kind,
        body: &entry.body,
    };
    plan_kind(state, &draft, signer.role)
}

/// The per-kind rules of a draft, with no signature (ADR 0010, decision 5). The author's current role decides,
/// and a refusal has the code a replay gives the same entry. `plan_entry` runs these rules once the signature
/// checks out, so a draft refused here is refused by a log too.
pub fn plan_draft(state: &LogState, draft: &Draft<'_>) -> Outcome {
    if draft.kind == Kind::Genesis {
        return Err(ReplayProblem::GenesisMisplaced);
    }
    let role = member_of(state, draft.author)
        .ok_or(ReplayProblem::UnknownAuthor)?
        .role;
    plan_kind(state, draft, role)
}

/// The rule of one kind, for an author holding `role` (`PLANS[kind]` in the TypeScript).
fn plan_kind(state: &LogState, draft: &Draft<'_>, role: Role) -> Outcome {
    match draft.kind {
        Kind::Add => plan_add(state, draft, role),
        Kind::SetRole => plan_set_role(state, draft, role),
        Kind::Remove => plan_remove(state, draft, role),
        Kind::Leave => plan_leave(state, draft, role),
        Kind::Rotate => plan_rotate(state, draft, role),
        Kind::KeyChange => plan_key_change(state, draft, role),
        Kind::Transfer => plan_transfer(state, draft, role),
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
fn plan_add(state: &LogState, draft: &Draft<'_>, role: Role) -> Outcome {
    let granted = body_role(draft.body).ok_or(ReplayProblem::BadBody)?;
    if !is_administrator(role) || (owner_only(granted) && role != Role::Owner) {
        return Err(ReplayProblem::Forbidden);
    }
    let account_id = body_text(draft.body, "account_id");
    if member_of(state, account_id).is_some() {
        return Err(ReplayProblem::BadTarget);
    }
    let from_epoch = if is_from_now(draft.body) {
        state.epoch + 1
    } else {
        1
    };
    let member = Member {
        account_id: account_id.to_string(),
        role: granted,
        public_keys: body_keys_of(draft.body).ok_or(ReplayProblem::BadBody)?,
        vouched_by: draft.author.to_string(),
        from_epoch,
    };
    let mut members = state.members.clone();
    members.push(member);
    let next = without_left(with_members(state.clone(), members), account_id);
    Ok(Plan {
        state: next,
        starts_epoch: is_from_now(draft.body),
        envelopes: true,
    })
}

/// True when an `add` starts a new epoch: its history is `from-now`.
fn is_from_now(body: &JsonObject) -> bool {
    matches!(member(body, "history"), Some(JsonValue::Str(text)) if text == "from-now")
}

/// Set-role: an owner or admin changes a role; the owner's own role never changes here.
fn plan_set_role(state: &LogState, draft: &Draft<'_>, role: Role) -> Outcome {
    let target =
        member_of(state, body_text(draft.body, "account_id")).ok_or(ReplayProblem::BadTarget)?;
    let granted = body_role(draft.body).ok_or(ReplayProblem::BadBody)?;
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
