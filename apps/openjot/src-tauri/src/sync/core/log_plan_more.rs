//! The plans of the remaining membership kinds (ported from `packages/sync-core/src/log-plan-more.ts`;
//! ADR 0004, decision 2): remove, leave, rotate, key-change and transfer. Each takes the entry as a
//! [`Draft`], so a draft check and a replay run the same rule (ADR 0010, decision 5).

use super::log_body::{body_keys_of, body_text};
use super::log_rules::{Role, can_receive_ownership, is_administrator};
use super::log_state::{
    Draft, LogState, Member, Outcome, Plan, ReplayProblem, member_of, replace_member,
    vouched_by_owner, with_left, with_members,
};

/// Remove: the owner removes any member but the owner; an admin removes only a writer or reader
/// (ADR 0004, decision 2).
pub fn plan_remove(state: &LogState, draft: &Draft<'_>, role: Role) -> Outcome {
    if !is_administrator(role) {
        return Err(ReplayProblem::Forbidden);
    }
    let target =
        member_of(state, body_text(draft.body, "account_id")).ok_or(ReplayProblem::BadTarget)?;
    if !may_remove(role, target.role) {
        return Err(ReplayProblem::Forbidden);
    }
    let members: Vec<Member> = state
        .members
        .iter()
        .filter(|member| member.account_id != target.account_id)
        .cloned()
        .collect();
    Ok(Plan {
        state: with_members(state.clone(), members),
        starts_epoch: true,
        envelopes: true,
    })
}

fn may_remove(role: Role, target: Role) -> bool {
    if role == Role::Owner {
        target != Role::Owner
    } else {
        matches!(target, Role::Writer | Role::Reader)
    }
}

/// Leave: anyone may leave, except the owner, who must transfer first. The leaver waits for a rotate.
pub fn plan_leave(state: &LogState, draft: &Draft<'_>, role: Role) -> Outcome {
    if role == Role::Owner {
        return Err(ReplayProblem::Forbidden);
    }
    let members: Vec<Member> = state
        .members
        .iter()
        .filter(|member| member.account_id != draft.author)
        .cloned()
        .collect();
    let next = with_left(with_members(state.clone(), members), draft.author);
    Ok(Plan {
        state: next,
        starts_epoch: false,
        envelopes: false,
    })
}

/// Rotate: an owner or admin starts a new epoch.
pub fn plan_rotate(state: &LogState, _draft: &Draft<'_>, role: Role) -> Outcome {
    if !is_administrator(role) {
        return Err(ReplayProblem::Forbidden);
    }
    Ok(Plan {
        state: state.clone(),
        starts_epoch: true,
        envelopes: true,
    })
}

/// Key-change: replaces a member's public keys, without a new epoch (ADR 0004, decisions 2 and 9).
pub fn plan_key_change(state: &LogState, draft: &Draft<'_>, role: Role) -> Outcome {
    let target =
        member_of(state, body_text(draft.body, "account_id")).ok_or(ReplayProblem::BadTarget)?;
    if !may_change_keys(draft.author, role, target) {
        return Err(ReplayProblem::Forbidden);
    }
    let keys = body_keys_of(draft.body).ok_or(ReplayProblem::BadBody)?;
    let moved = Member {
        public_keys: keys,
        vouched_by: draft.author.to_string(),
        ..target.clone()
    };
    Ok(Plan {
        state: with_members(state.clone(), replace_member(&state.members, &moved)),
        starts_epoch: false,
        envelopes: true,
    })
}

/// The owner changes any other member's keys, and an admin changes only a writer's or reader's.
/// Nobody changes their own keys but the owner, who signs with the old key (ADR 0004, decision 9).
fn may_change_keys(author: &str, role: Role, target: &Member) -> bool {
    if target.account_id == author {
        return role == Role::Owner;
    }
    if role == Role::Owner {
        return true;
    }
    role == Role::Admin && matches!(target.role, Role::Writer | Role::Reader)
}

/// Transfer: the owner hands ownership to an admin, writer or reader, who becomes owner; the old owner
/// becomes an admin.
pub fn plan_transfer(state: &LogState, draft: &Draft<'_>, role: Role) -> Outcome {
    if role != Role::Owner {
        return Err(ReplayProblem::Forbidden);
    }
    let account_id = body_text(draft.body, "account_id");
    let target = member_of(state, account_id);
    if account_id == state.owner {
        return Err(ReplayProblem::BadTarget);
    }
    let Some(target) = target else {
        return Err(ReplayProblem::BadTarget);
    };
    if !can_receive_ownership(target.role) {
        return Err(ReplayProblem::BadTarget);
    }
    if !vouched_by_owner(state, target) {
        return Err(ReplayProblem::Forbidden);
    }
    let members: Vec<Member> = state
        .members
        .iter()
        .map(|member| {
            if member.account_id == state.owner {
                Member {
                    role: Role::Admin,
                    ..member.clone()
                }
            } else if member.account_id == account_id {
                Member {
                    role: Role::Owner,
                    ..member.clone()
                }
            } else {
                member.clone()
            }
        })
        .collect();
    let mut next = with_members(state.clone(), members);
    next.owner = account_id.to_string();
    Ok(Plan {
        state: next,
        starts_epoch: false,
        envelopes: false,
    })
}
