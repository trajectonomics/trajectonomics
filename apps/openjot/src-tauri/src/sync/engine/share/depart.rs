//! Who writes in a space, when this device has left it, and whether an administrator owes a `rotate` (ADR 0004, decision 1;
//! cli ADR 0095, sections 10 and 11). The account whose role at the log's head is owner, admin or writer may write: the relay
//! refuses a push from anyone else, so a reader's sync run pulls only. The other two rules are read after each log step: the
//! reason a space departed for, and whether this account must post the `rotate` its leavers are owed.

use crate::sync::core::log_body::body_text;
use crate::sync::core::log_rules::{Kind, can_write, is_administrator};
use crate::sync::core::log_shape::entry_shape;
use crate::sync::core::log_state::member_of;
use crate::sync::engine::state::EngineState;

/// True when this account's role in the space's log state is owner, admin or writer.
pub fn writes_in(state: &EngineState) -> bool {
    member_of(&state.log_state, &state.me).is_some_and(|member| can_write(member.role))
}

/// Why this device has left a space, as the space's verified log tells it (cli ADR 0095, section 11): `None` for the personal
/// space, and for a space where this account is still a member at the head. Otherwise the last entry that removed this account
/// (`removed`) or was this account's own leave (`left`) gives the reason. A relay that refuses the log departs nothing, because
/// the caller asks only after a log step that adopted the log.
pub fn departure_of(state: &EngineState, personal_space: &str) -> Option<&'static str> {
    if state.space_id == personal_space || member_of(&state.log_state, &state.me).is_some() {
        return None;
    }
    let mut reason = None;
    for raw in &state.log {
        let Some(entry) = entry_shape(raw) else {
            continue;
        };
        if entry.kind == Kind::Remove && body_text(&entry.body, "account_id") == state.me {
            reason = Some("removed");
        }
        if entry.kind == Kind::Leave && entry.author == state.me {
            reason = Some("left");
        }
    }
    reason
}

/// True when this account must post the automatic `rotate` its leavers are owed (cli ADR 0095, section 10): it administers the
/// space at the head, and the log's `rotation_pending` names a member who has left since the last new epoch.
pub fn needs_rotate(state: &EngineState) -> bool {
    !state.log_state.rotation_pending.is_empty()
        && member_of(&state.log_state, &state.me)
            .is_some_and(|member| is_administrator(member.role))
}
