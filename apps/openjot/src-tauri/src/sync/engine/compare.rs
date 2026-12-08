//! The device comparison (root ADR 0008, decision 6; ADR 0095 §9; OpenJot ADR 0024, decision 6). A device that
//! has settled a pull after its last push, with nothing pending, writes its `sync.device` record when its point
//! moved (or the record names another generation), and compares its state hash with the other devices' records of
//! the same generation and point. A different hash is `devices-disagree`; equal hashes are counted, with no data.
//! The `sync.*` records do not move the point, so the writes never feed each other.

use std::collections::BTreeMap;

use super::Output;
use super::Request;
use super::state::{EngineState, RecordKey};
use super::steps::mark_dirty;
use crate::sync::core::bytes::to_hex;
use crate::sync::core::clock::tick;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::merge::{RecordState, set_field};
use crate::sync::core::state_hash::state_hash;

const DEVICE: &str = "sync.device";

/// Runs the comparison, or says why it cannot (`Compared { skipped }`).
pub(super) fn compare(state: &mut EngineState, now_ms: u64) -> Vec<Output> {
    if let Some(reason) = blocked(state) {
        return vec![Output::Compared {
            matched: None,
            skipped: Some(reason.to_string()),
        }];
    }
    let (Some(device), Some(generation)) = (state.device_id.clone(), state.generation.clone())
    else {
        return vec![Output::Compared {
            matched: None,
            skipped: Some("no-device".to_string()),
        }];
    };
    let point = state.point;
    let Ok(hash) = state_hash(&state.records).map(|bytes| to_hex(&bytes)) else {
        return vec![Output::Compared {
            matched: None,
            skipped: Some("bad-state".to_string()),
        }];
    };
    let mut outputs = Vec::with_capacity(2);
    if writes_own_record(state, &device, &generation, point) {
        for (field, value) in [
            ("point", JsonValue::Int(point)),
            ("state_hash", JsonValue::Str(hash.clone())),
            ("generation", JsonValue::Str(generation.clone())),
        ] {
            if let Err(problem) = write_field(state, now_ms, &device, field, value) {
                return vec![Output::problem(&problem)];
            }
        }
        if !state.dirty.is_empty() {
            outputs.push(Output::request(Request::PushReady));
        }
    }
    let (matched, disagree) = compared(state, &device, &generation, point, &hash);
    if disagree {
        outputs.push(Output::problem("devices-disagree"));
    } else {
        outputs.push(Output::Compared {
            matched: Some(matched),
            skipped: None,
        });
    }
    outputs
}

/// Why the comparison cannot run now, or `None` when it can. It needs a settled pull after the device's last push, and
/// no record, held, waiting, quarantined or pending change to finish first.
fn blocked(state: &EngineState) -> Option<&'static str> {
    if state.device_id.is_none() {
        Some("no-device")
    } else if state.generation.is_none() {
        Some("no-generation")
    } else if !state.clean_since_push {
        Some("unsettled")
    } else if !state.dirty.is_empty() {
        Some("dirty")
    } else if !state.held.is_empty() || !state.held_changes.is_empty() {
        Some("held")
    } else if !state.waiting.is_empty() {
        Some("waiting")
    } else if !state.quarantined.is_empty() || !state.quarantined_changes.is_empty() {
        Some("quarantined")
    } else if state.sync_from.is_some() || !state.pending.is_empty() {
        Some("open-sync")
    } else {
        None
    }
}

/// True when the device's own `sync.device` record is missing, or names another point or generation than the device has.
fn writes_own_record(state: &EngineState, device: &str, generation: &str, point: i64) -> bool {
    let Some(own) = state.record(DEVICE, device) else {
        return true;
    };
    own.fields.get("point").map(|(value, _)| value) != Some(&JsonValue::Int(point))
        || own.fields.get("generation").map(|(value, _)| value)
            != Some(&JsonValue::Str(generation.to_string()))
}

/// Writes one field of the device's `sync.device` record as a local edit: the clock ticks, the field takes the value
/// at that clock, and the record is dirty.
fn write_field(
    state: &mut EngineState,
    now_ms: u64,
    device: &str,
    field: &str,
    value: JsonValue,
) -> Result<(), String> {
    let clock =
        tick(&state.clock, now_ms as f64).map_err(|error| error.code.as_str().to_string())?;
    let local = state
        .record(DEVICE, device)
        .cloned()
        .unwrap_or_else(|| RecordState {
            record_type: DEVICE.to_string(),
            id: device.to_string(),
            fields: BTreeMap::new(),
        });
    let record =
        set_field(&local, field, value, &clock).map_err(|error| error.code.as_str().to_string())?;
    state.put_record(record);
    state.clock = clock;
    mark_dirty(state, RecordKey::new(DEVICE, device));
    Ok(())
}

/// The other devices of the same generation and point, counted by whether their state hash agrees with this one's:
/// `(agreeing, disagreeing)`. Only the counts leave the function.
fn compared(
    state: &EngineState,
    device: &str,
    generation: &str,
    point: i64,
    hash: &str,
) -> (usize, bool) {
    let mut matched = 0usize;
    let mut disagree = false;
    for record in &state.records {
        if record.record_type != DEVICE || record.id == device {
            continue;
        }
        let field = |name: &str| record.fields.get(name).map(|(value, _)| value);
        let same_generation = field("generation") == Some(&JsonValue::Str(generation.to_string()));
        let same_point = field("point") == Some(&JsonValue::Int(point));
        if !(same_generation && same_point) {
            continue;
        }
        if field("state_hash") == Some(&JsonValue::Str(hash.to_string())) {
            matched += 1;
        } else {
            disagree = true;
        }
    }
    (matched, disagree)
}
