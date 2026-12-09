//! The person's decision on a held sync (OpenJot ADR 0024, decision 6; root ADR 0002, decision 4). `approve`
//! applies every held change in seq order whose author still writes at the log's current head, and refuses
//! any other as `not-a-writer` (rule 1, also at approve). `deny` keeps the device's own values: for each held record it
//! receives the held change's clocks, sets every field the held change carries to the device's local value (a
//! field the device lacks becomes `null`) at a fresh tick later than the held change's clock, and marks the
//! record dirty, to be pushed again based on the held change's seq. A record the device does not hold has no value
//! of its own to push, so it becomes a tombstone instead: the held change's fields at their clocks, with `deleted` set
//! to `true` at a fresh tick (F5). Carrying the held fields is what keeps the other device from pushing them back. The
//! push is a restore only while this account is an owner or admin at the log's head (see `push.rs`).

use super::Output;
use super::Request;
use super::pull::{applied_records, apply, writes_now};
use super::state::{Candidate, EngineState, PushMark, RecordKey};
use super::steps::mark_dirty;
use crate::sync::core::clock::{Receive, receive, tick};
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::merge::{RecordState, set_field};

/// Applies every held change in seq order whose author still writes at the log's current head, and refuses
/// any other as `not-a-writer`: a log adopted since the hold may have removed the author. The hold ends
/// empty either way. The output is each change's verdict, the records the applying changed, and a push
/// request when records still need one.
pub(super) fn approve(state: &mut EngineState, now_ms: u64) -> Vec<Output> {
    let mut list = std::mem::take(&mut state.held_changes);
    state.held.clear();
    if list.is_empty() {
        return Vec::new();
    }
    list.sort_by_key(|candidate| candidate.seq);
    let mut outputs = Vec::with_capacity(list.len() + 2);
    let mut changed = Vec::new();
    for candidate in &list {
        if !writes_now(state, &candidate.author) {
            outputs.push(Output::refused(Some(candidate.seq), "not-a-writer"));
            continue;
        }
        let (verdict, key) = apply(state, candidate, now_ms);
        outputs.push(verdict);
        changed.extend(key);
    }
    outputs.push(Output::Apply {
        records: applied_records(state, &changed),
    });
    push_if_dirty(state, &mut outputs);
    outputs
}

/// Denies every held change: the device pushes its own version of each record again (see the module's doc). Each
/// held change gets a `refused` verdict with the problem `denied`, and the records are reported as applied, since
/// their clocks and their held fields changed. A change whose denial fails stays held, with its problem.
///
/// The push is a restore only while the account is an owner or admin, and `push.rs` sends the `restore` cause only then.
/// So a deny by a member who is not an owner or admin carries no restore cause, and the hold applies to it on another
/// device, which holds it in turn (F6). Release 1's personal space has only the owner, so this cannot happen there.
pub(super) fn deny(state: &mut EngineState, now_ms: u64) -> Vec<Output> {
    let mut list = std::mem::take(&mut state.held_changes);
    state.held.clear();
    if list.is_empty() {
        return Vec::new();
    }
    list.sort_by_key(|candidate| candidate.seq);
    let mut outputs = Vec::with_capacity(list.len() + 2);
    let mut changed = Vec::new();
    for candidate in list {
        match denied(state, &candidate, now_ms) {
            Ok((record, clock)) => {
                let key = RecordKey::of(&record);
                state.put_record(record);
                state.clock = clock;
                mark_dirty(state, key.clone());
                state.push_marks.insert(
                    key.clone(),
                    PushMark {
                        base_seq: Some(candidate.seq),
                        restore: true,
                    },
                );
                changed.push(key);
                outputs.push(Output::refused(Some(candidate.seq), "denied"));
            }
            Err(problem) => {
                outputs.push(Output::refused(Some(candidate.seq), &problem));
                state.held.push(candidate.seq);
                state.held_changes.push(candidate);
            }
        }
    }
    outputs.push(Output::Apply {
        records: applied_records(state, &changed),
    });
    push_if_dirty(state, &mut outputs);
    outputs
}

/// The record and the clock that denying a held change gives, computed before the state changes: the clocks of the
/// held change are received, then each field it carries is set to the device's local value at a fresh tick. A record the
/// device does not hold is a tombstone instead, which carries the held change's fields (see the comment in the body).
fn denied(
    state: &EngineState,
    candidate: &Candidate,
    now_ms: u64,
) -> Result<(RecordState, String), String> {
    let mut clock = state.clock.clone();
    for (_, remote) in candidate.record.fields.values() {
        match receive(&clock, remote, now_ms as f64) {
            Ok(Receive::Accepted { local }) => clock = local,
            Ok(Receive::Refused { reason }) => return Err(reason.as_str().to_string()),
            Err(error) => return Err(error.code.as_str().to_string()),
        }
    }
    let Some(mut record) = state
        .record(&candidate.record.record_type, &candidate.record.id)
        .cloned()
    else {
        // The device holds no copy, so it has no local values to push. The tombstone carries the held change's fields at
        // the clocks just received, so the relay keeps every field the other device holds, and that device has nothing to
        // push back. `deleted` is true at a fresh tick, later than every held clock (F5).
        let tombstone = RecordState {
            record_type: candidate.record.record_type.clone(),
            id: candidate.record.id.clone(),
            fields: candidate.record.fields.clone(),
        };
        clock = tick(&clock, now_ms as f64).map_err(|error| error.code.as_str().to_string())?;
        let tombstone = set_field(&tombstone, "deleted", JsonValue::Bool(true), &clock)
            .map_err(|error| error.code.as_str().to_string())?;
        return Ok((tombstone, clock));
    };
    for name in candidate.record.fields.keys() {
        let local = record
            .fields
            .get(name)
            .map_or(JsonValue::Null, |(value, _)| value.clone());
        clock = tick(&clock, now_ms as f64).map_err(|error| error.code.as_str().to_string())?;
        record = set_field(&record, name, local, &clock)
            .map_err(|error| error.code.as_str().to_string())?;
    }
    Ok((record, clock))
}

/// Asks for a push when a record is dirty after the decision.
fn push_if_dirty(state: &EngineState, outputs: &mut Vec<Output>) {
    if !state.dirty.is_empty() {
        outputs.push(Output::request(Request::PushReady));
    }
}
