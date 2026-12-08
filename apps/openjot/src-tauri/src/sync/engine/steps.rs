//! The steps that are not a pull page (ported from the other branches of `scenario-device.ts`,
//! `scenario-trust.ts` and `scenario-file.ts`'s state): a membership log adopted or refused, a deletion
//! notice, an envelope opened against its epoch's commitment, a key bundle checked against the trusted
//! key, and a local edit. Each one decides before it changes the state, so a refusal changes nothing.

use std::collections::BTreeMap;

use serde_json::Value;

use super::Output;
use super::keyring::{EpochKeys, Keyring};
use super::state::{EngineState, heads_of};
use crate::sync::core::base64url::from_base64url;
use crate::sync::core::bundle::{BundleExpectation, verify_key_bundle};
use crate::sync::core::bytes::from_hex;
use crate::sync::core::clock::tick;
use crate::sync::core::deletion::{DeletionCheck, check_deletion_notice};
use crate::sync::core::envelope::open_envelope;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_replay::{Remembered, ReplayOptions, replay_log};
use crate::sync::core::log_state::ReplayProblem;
use crate::sync::core::merge::{RecordState, set_field};
use crate::sync::core::record_plaintext::from_serde;

/// Adopts a membership log when it replays and holds the head the device remembers. A log that forks
/// from that head is a warning, and the device keeps its own; any other failure is a refusal.
pub(super) fn adopt_log(state: &mut EngineState, entries: &Value) -> Vec<Output> {
    let Value::Array(items) = entries else {
        return vec![Output::refused(None, "bad-shape")];
    };
    let log: Vec<JsonValue> = items.iter().map(from_serde).collect();
    let options = ReplayOptions {
        space_id: state.space_id.clone(),
        remembered: Some(state.remembered.clone()),
    };
    match replay_log(&log, &options) {
        Ok(log_state) => match heads_of(&log) {
            Ok(known_heads) => {
                state.remembered = Remembered {
                    n: log_state.n as f64,
                    head: log_state.head.clone(),
                };
                state.log_state = log_state;
                state.known_heads = known_heads;
                state.log = log;
                vec![Output::applied(None)]
            }
            // A replayed log's entries are all of the right shape, so this is unreachable. It refuses
            // rather than adopting a log whose heads it cannot name.
            Err(_) => vec![Output::refused(None, "bad-shape")],
        },
        Err(failure) if failure.problem == ReplayProblem::Forked => vec![Output::warned("forked")],
        Err(failure) => vec![Output::refused(None, failure.problem.as_str())],
    }
}

/// A deletion notice. The owner's, over the log's current head, clears the space's records, its held
/// and quarantined changes, and its open sync. Anything else is refused and changes nothing.
pub(super) fn deletion(state: &mut EngineState, notice: &Value) -> Output {
    let notice = from_serde(notice);
    let options = ReplayOptions {
        space_id: state.space_id.clone(),
        remembered: Some(state.remembered.clone()),
    };
    match check_deletion_notice(&notice, Some(state.log.as_slice()), &options) {
        DeletionCheck::Accepted(_) => {
            state.records.clear();
            state.held.clear();
            state.pending.clear();
            state.quarantined.clear();
            Output::applied(None)
        }
        DeletionCheck::Refused { problem, .. } => Output::refused(None, problem.as_str()),
    }
}

/// An envelope. Its epoch must have a commitment the log signed, and its keys must open against that
/// commitment. On success the device holds the epoch's keys; a failure keeps what it had.
pub(super) fn envelope(
    state: &EngineState,
    keys: &mut Keyring,
    epoch: &Value,
    text: &Value,
) -> Output {
    let JsonValue::Int(epoch) = from_serde(epoch) else {
        return Output::refused(None, "unknown-epoch");
    };
    let Some(commitment) = state
        .log_state
        .commitments
        .iter()
        .find(|item| item.epoch == epoch)
    else {
        return Output::refused(None, "unknown-epoch");
    };
    let Some(sealed) = text.as_str().and_then(from_base64url) else {
        return Output::refused(None, "bad-encoding");
    };
    let Ok(expected_commit) = from_hex(&commitment.key_commit) else {
        return Output::refused(None, "bad-encoding");
    };
    match open_envelope(
        keys.x25519_private(),
        &state.me,
        &state.space_bytes(),
        epoch,
        &sealed,
        &expected_commit,
    ) {
        Ok(opened) => {
            keys.set_epoch(
                epoch,
                EpochKeys {
                    space_key: opened.space_key,
                    index_key: opened.index_key,
                },
            );
            Output::applied(None)
        }
        Err(error) => Output::refused(None, error.code.as_str()),
    }
}

/// A key bundle. Its signature must verify under the trusted key, its account must match, and its version
/// may not go back; on success the version becomes the last one seen. A device with no bundle expectation
/// cannot check one, so it refuses every bundle rather than trust one.
pub(super) fn bundle(state: &mut EngineState, signed: &Value) -> Output {
    let Some(expected) = state.bundle.as_ref() else {
        return Output::refused(None, "bad-bundle");
    };
    let signed = from_serde(signed);
    let expectation = BundleExpectation {
        trusted_signing_key: &expected.trusted_signing_key,
        account_id: &expected.account_id,
        last_seen_version: expected.last_seen_version,
    };
    let version = match verify_key_bundle(&signed, &expectation) {
        Ok(true) => match signed.get("version") {
            Some(JsonValue::Int(version)) => Some(*version),
            _ => None,
        },
        _ => None,
    };
    match (version, state.bundle.as_mut()) {
        (Some(version), Some(bundle)) => {
            bundle.last_seen_version = version;
            Output::applied(None)
        }
        _ => Output::refused(None, "bad-bundle"),
    }
}

/// A local edit: the device's clock ticks past its own, and the field takes the value at the new clock.
/// The record is created when the device does not hold it. A failure changes nothing.
pub(super) fn edit(
    state: &mut EngineState,
    now_ms: u64,
    record_type: &str,
    id: &str,
    field: &str,
    value: &Value,
) -> Output {
    let value = from_serde(value);
    if super::pull::too_deep(&value) {
        return Output::refused(None, "invalid-input");
    }
    let clock = match tick(&state.clock, now_ms as f64) {
        Ok(clock) => clock,
        Err(error) => return Output::refused(None, error.code.as_str()),
    };
    let local = state
        .record(record_type, id)
        .cloned()
        .unwrap_or_else(|| RecordState {
            record_type: record_type.to_string(),
            id: id.to_string(),
            fields: BTreeMap::new(),
        });
    match set_field(&local, field, value, &clock) {
        Ok(record) => {
            state.put_record(record);
            state.clock = clock;
            Output::applied(None)
        }
        Err(error) => Output::refused(None, error.code.as_str()),
    }
}
