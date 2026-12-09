//! The recheck input (ADR 0095 §8; OpenJot ADR 0024, decision 6). It is the only input that releases a
//! quarantined change or checks a waiting one again, so a page never releases one by itself. A quarantined
//! change is released once the device accepts its clocks; a waiting change gets the full check again: a pass is
//! a candidate, a refusal for good leaves with its verdict, one whose clock is now too far ahead is
//! quarantined with no verdict, and one still waiting stays. The candidates are then settled as one sync: the
//! hold applies, and so do the merge and the clock receive.

use serde_json::{Value, json};

use super::Output;
use super::Request;
use super::keyring::Keyring;
use super::pull::{Checked, applied_records, check_one, kind_of, quarantine, settle, waits};
use super::state::{Candidate, EngineState};
use crate::sync::core::clock::{Receive, receive};
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::core::wire_pull_response::{PulledChange, validate_pull_response};

/// Releases the quarantined changes the device accepts now, checks the waiting ones again, and settles what
/// passes. The output is the refusals and the settled verdicts in seq order, the records the settling changed,
/// and a push request when records still need one.
pub(super) fn recheck(state: &mut EngineState, keys: &Keyring, now_ms: u64) -> Vec<Output> {
    let mut candidates = release_quarantined(state, now_ms);
    let mut verdicts = Vec::new();
    recheck_waiting(state, keys, now_ms, &mut candidates, &mut verdicts);
    candidates.sort_by_key(|candidate| candidate.seq);
    let (settled, changed) = settle(state, candidates, now_ms);
    verdicts.extend(settled);
    verdicts.sort_by_key(|output| output.seq().unwrap_or(0));
    verdicts.push(Output::Apply {
        records: applied_records(state, &changed),
    });
    if !state.dirty.is_empty() {
        verdicts.push(Output::request(Request::PushReady));
    }
    verdicts
}

/// Takes out of the quarantine each change whose clocks the device accepts now, and returns it as a candidate with
/// its kind worked out again from the record the device holds now. The others stay quarantined.
fn release_quarantined(state: &mut EngineState, now_ms: u64) -> Vec<Candidate> {
    let items = std::mem::take(&mut state.quarantined_changes);
    let mut released = Vec::new();
    for mut item in items {
        if accepts_all(state, &item, now_ms) {
            state.quarantined.retain(|seq| *seq != item.seq);
            item.kind = kind_of(
                state.record(&item.record.record_type, &item.record.id),
                &item.record.fields,
            );
            released.push(item);
        } else {
            state.quarantined_changes.push(item);
        }
    }
    released
}

/// True when the device's clock accepts every clock of the change's fields now.
fn accepts_all(state: &EngineState, item: &Candidate, now_ms: u64) -> bool {
    item.record.fields.values().all(|(_, clock)| {
        matches!(
            receive(&state.clock, clock, now_ms as f64),
            Ok(Receive::Accepted { .. })
        )
    })
}

/// Checks each waiting change again. A recheck gives a verdict only to a change that leaves the parked state
/// for good: one that passes is a candidate, one refused for good leaves with its verdict, and one whose clock
/// is now too far ahead is quarantined with no verdict, as the CLI's `bookRechecked` does. The rest stay
/// waiting. A waiting entry saved without its change has no way to be checked, so it stays waiting until a
/// newer change for its blind id supersedes it.
fn recheck_waiting(
    state: &mut EngineState,
    keys: &Keyring,
    now_ms: u64,
    candidates: &mut Vec<Candidate>,
    verdicts: &mut Vec<Output>,
) {
    let items = std::mem::take(&mut state.waiting);
    let mut still = Vec::new();
    for item in items {
        let Some(raw) = item.change.clone() else {
            still.push(item);
            continue;
        };
        let Some(change) = pulled_of(&raw, item.seq) else {
            verdicts.push(Output::refused(Some(item.seq), "invalid-input"));
            continue;
        };
        match check_one(state, keys, &change, now_ms) {
            Checked::Refused { seq, problem } => {
                if waits(state, &change, problem) {
                    still.push(item);
                } else {
                    verdicts.push(Output::refused(Some(seq), problem));
                }
            }
            Checked::Quarantined(candidate) => {
                quarantine(state, candidate);
            }
            Checked::Candidate(candidate) => candidates.push(candidate),
        }
    }
    state.waiting = still;
}

/// The change a waiting entry holds, validated the way a pull page validates it, or `None` when it does not validate.
fn pulled_of(raw: &Value, seq: i64) -> Option<PulledChange> {
    let page = json!({ "changes": [raw], "cursor": seq, "more": false });
    validate_pull_response(&from_serde(&page))
        .ok()?
        .changes
        .into_iter()
        .next()
}
