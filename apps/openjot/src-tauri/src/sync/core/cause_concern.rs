//! Whether an entry is a re-sign's cause for a previous author (ported from
//! `packages/sync-core/src/cause-concern.ts`; ADR 0002, decision 4).

use super::cause_state::{prefix, state_of};
use super::jcs::JsonValue;
use super::log_body::{body_role, body_text};
use super::log_entry::LogEntry;
use super::log_rules::{Kind, can_write};
use super::log_shape::entry_shape;
use super::log_state::member_of;

/// Whether the entry at `index` is a re-sign's cause for `previous`: a `remove` of them, a `set-role`
/// that takes their writing away, or any entry that starts an epoch after they left, whether it is
/// the `rotate` or a `remove` of someone else that came first.
pub fn concerned_by(entries: &[JsonValue], index: usize, previous: &str) -> bool {
    let Some(entry) = typed_entry(entries, index) else {
        return false;
    };
    let starts_epoch = entry.key_commit.is_some();
    if starts_epoch
        && state_of(prefix(entries, index))
            .is_some_and(|state| state.rotation_pending.iter().any(|id| id == previous))
    {
        return true;
    }
    let member = body_text(&entry.body, "account_id");
    match entry.kind {
        Kind::Remove => member == previous,
        Kind::SetRole => member == previous && takes_writing_away(entries, index, &entry),
        _ => false,
    }
}

/// True when the role change takes the member from a writing role to one that cannot write (ADR 0004,
/// decision 3).
fn takes_writing_away(entries: &[JsonValue], index: usize, entry: &LogEntry) -> bool {
    let before = state_of(prefix(entries, index));
    let was = before
        .as_ref()
        .and_then(|state| member_of(state, body_text(&entry.body, "account_id")))
        .map(|member| member.role);
    was.is_some_and(can_write) && !body_role(&entry.body).is_some_and(can_write)
}

/// The entry at a position, read as a membership entry. An entry that is not one gives `None`.
pub(crate) fn typed_entry(entries: &[JsonValue], index: usize) -> Option<LogEntry> {
    entries.get(index).and_then(entry_shape)
}
