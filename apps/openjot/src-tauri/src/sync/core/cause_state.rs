//! The state a log replays to, for the cause checks (ported from `packages/sync-core/src/cause-state.ts`).

use super::jcs::{JsText, JsonValue, text_of};
use super::log_replay::{ReplayOptions, replay_log};
use super::log_state::LogState;

/// The state a log replays to, or `None` when it does not replay. Its space is the first entry's.
pub fn state_of(entries: &[JsonValue]) -> Option<LogState> {
    let space_id = entries
        .first()
        .and_then(|entry| entry.get("space_id"))
        .and_then(text_of)
        .and_then(JsText::as_str)
        .unwrap_or("")
        .to_string();
    replay_log(
        entries,
        &ReplayOptions {
            space_id,
            remembered: None,
        },
    )
    .ok()
}

/// The entries before `index`, or all of them when `index` is past the end.
pub fn prefix(entries: &[JsonValue], index: usize) -> &[JsonValue] {
    entries.get(..index).unwrap_or(entries)
}
