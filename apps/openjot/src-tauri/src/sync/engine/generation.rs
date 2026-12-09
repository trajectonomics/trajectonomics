//! A new storage generation (root ADR 0002, decision 11; ADR 0095 §9; the CLI's `generation.ts`). A relay
//! restored from a backup answers under a new generation, and its cursors, seqs and log are behind this
//! device's. The device starts again from seq 0, marks every record dirty so that each record whose version the
//! relay lacks is pushed again after the pull and the merge, and asks for the whole log so the entries it
//! holds that the relay lacks can be appended again (`steps::adopt_log`). The pull is not a first pull, so the
//! hold applies to it. Nothing the relay lacks is ever read as deleted.
//!
//! Every record's open state from the old generation (its pending, held, quarantined and waiting changes, and its
//! push marks' seqs) is dropped here, because the pull from 0 brings back whichever of them the relay still holds,
//! and a seq names a different change once the relay has been restored.

use super::Output;
use super::Request;
use super::state::{EngineState, RecordKey, is_generation_hex};
use super::steps::mark_dirty;

/// The generation a relay response named (`None` when it named none): exactly 32 lowercase hex characters, as
/// the relay writes it. A generation the device has not recorded yet is only recorded, as the CLI does; a
/// different one restarts the device's sync from seq 0. A malformed one is refused as `bad-generation` and
/// changes nothing: it is not recorded and does not restart.
pub(super) fn generation(state: &mut EngineState, generation: Option<&str>) -> Vec<Output> {
    let Some(text) = generation else {
        return Vec::new();
    };
    if !is_generation_hex(text) {
        return vec![Output::refused(None, "bad-generation")];
    }
    match state.generation.as_deref() {
        None => {
            state.generation = Some(text.to_string());
            Vec::new()
        }
        Some(known) if known == text => Vec::new(),
        Some(_) => {
            restart(state, text);
            vec![
                Output::request(Request::Pull { cursor: 0 }),
                Output::request(Request::FetchLog),
            ]
        }
    }
}

/// Starts the device's sync again under `generation`: the cursor, the point and the seqs go back to zero, the
/// open and waiting state is dropped, every record is dirty, and the next log is checked for entries to append.
fn restart(state: &mut EngineState, generation: &str) {
    state.generation = Some(generation.to_string());
    state.highest_seq = 0;
    state.point = 0;
    state.seqs.clear();
    state.pending.clear();
    state.sync_from = None;
    state.sync_point = None;
    state.sync_seqs.clear();
    state.held.clear();
    state.held_changes.clear();
    state.quarantined.clear();
    state.quarantined_changes.clear();
    state.waiting.clear();
    state.in_flight.clear();
    state.clean_since_push = false;
    state.log_due = true;
    for mark in state.push_marks.values_mut() {
        mark.base_seq = None;
    }
    let keys: Vec<RecordKey> = state.records.iter().map(RecordKey::of).collect();
    for key in keys {
        mark_dirty(state, key);
    }
}
