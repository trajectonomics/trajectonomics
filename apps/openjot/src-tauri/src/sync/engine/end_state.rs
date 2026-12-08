//! The end state a scenario's `expect.state` records (ported from `scenario-state.ts`'s `endStateOf`).
//! Its JSON form is the vector's: records sorted by type then id in UTF-8 order, the held, quarantined
//! and pending seqs ascending, `highestSeq`, the log's `n` and `head`, the epochs the device holds keys
//! for, `bundleVersion` (or `null`), and the clock.

use serde::Serialize;

use super::keyring::Keyring;
use super::state::{EngineState, RecordWire};

/// The device's state after a run, in the form the scenario vectors pin.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EndState {
    pub records: Vec<RecordWire>,
    pub held: Vec<i64>,
    pub quarantined: Vec<i64>,
    pub pending: Vec<i64>,
    pub highest_seq: i64,
    pub log: EndLog,
    pub epochs: Vec<i64>,
    pub bundle_version: Option<i64>,
    pub clock: String,
}

/// The adopted log's entry count and head.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct EndLog {
    pub n: i64,
    pub head: String,
}

/// The end state of a device: its records (already sorted by type, then id), and the seqs it holds, has
/// quarantined or has pending, each ascending.
pub fn end_state(state: &EngineState, keys: &Keyring) -> EndState {
    let mut held = state.held.clone();
    held.sort_unstable();
    let mut quarantined = state.quarantined.clone();
    quarantined.sort_unstable();
    let mut pending: Vec<i64> = state
        .pending
        .iter()
        .map(|candidate| candidate.seq)
        .collect();
    pending.sort_unstable();
    EndState {
        records: state.records.iter().map(RecordWire::of).collect(),
        held,
        quarantined,
        pending,
        highest_seq: state.highest_seq,
        log: EndLog {
            n: state.log_state.n,
            head: state.log_state.head.clone(),
        },
        epochs: keys.epochs(),
        bundle_version: state.bundle.as_ref().map(|bundle| bundle.last_seen_version),
        clock: state.clock.clone(),
    }
}
