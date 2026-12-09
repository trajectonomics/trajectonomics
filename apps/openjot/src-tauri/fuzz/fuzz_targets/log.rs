//! Fuzzes the membership-log replay (`replay_log`, ADR 0004) on a log-replay vector's inputs, which
//! are `{"entries": [...]}` with an optional `"spaceId"`. As the vector op reads them, the space id is
//! `spaceId` when present, and otherwise the first entry's `space_id`. An input of any other shape
//! returns early. Property: no input panics or hangs in `entry_shape` or `replay_log`.

#![no_main]

use libfuzzer_sys::fuzz_target;
use moojot_lib::sync::adapter::json::read_relay_json;
use moojot_lib::sync::core::jcs::JsonValue;
use moojot_lib::sync::core::log_replay::{ReplayOptions, replay_log};
use moojot_lib::sync::core::log_shape::entry_shape;

fuzz_target!(|data: &[u8]| {
    let Ok(JsonValue::Object(members)) = read_relay_json(data) else {
        return;
    };
    let Some(JsonValue::Array(entries)) = member(&members, "entries") else {
        return;
    };
    let space_id = match member(&members, "spaceId") {
        Some(JsonValue::Str(space_id)) => space_id.clone(),
        Some(_) => return,
        None => match entries
            .first()
            .and_then(|entry| member_of(entry, "space_id"))
        {
            Some(JsonValue::Str(space_id)) => space_id.clone(),
            _ => return,
        },
    };
    for entry in entries {
        let _ = entry_shape(entry);
    }
    let _ = replay_log(
        entries,
        &ReplayOptions {
            space_id,
            remembered: None,
        },
    );
});

/// The value of a member of an object, or `None` when the key is missing.
fn member<'a>(members: &'a [(String, JsonValue)], key: &str) -> Option<&'a JsonValue> {
    members
        .iter()
        .find(|(name, _)| name == key)
        .map(|(_, value)| value)
}

/// The value of a member of an object value, or `None` for anything else.
fn member_of<'a>(value: &'a JsonValue, key: &str) -> Option<&'a JsonValue> {
    match value {
        JsonValue::Object(members) => member(members, key),
        _ => None,
    }
}
