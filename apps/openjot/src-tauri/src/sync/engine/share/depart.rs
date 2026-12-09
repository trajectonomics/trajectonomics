//! Who writes in a space: the account whose role at the log's head is owner, admin or writer
//! (ADR 0004, decision 1). The relay refuses a push from anyone else, so a reader's sync run pulls only.

use crate::sync::core::log_rules::can_write;
use crate::sync::core::log_state::member_of;
use crate::sync::engine::state::EngineState;

/// True when this account's role in the space's log state is owner, admin or writer.
pub fn writes_in(state: &EngineState) -> bool {
    member_of(&state.log_state, &state.me).is_some_and(|member| can_write(member.role))
}
