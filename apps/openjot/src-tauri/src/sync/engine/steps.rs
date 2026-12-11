//! The steps that are not a pull page (ported from the other branches of `scenario-device.ts`,
//! `scenario-trust.ts` and `scenario-file.ts`'s state): a membership log adopted or refused, a deletion
//! notice, an envelope opened against its epoch's commitment, a key bundle checked against the trusted
//! key, and a local edit. The push side adds the mapper's records (`local-records`), which are merged in
//! and marked dirty. Each step decides before it changes the state, so a refusal changes nothing.

use std::collections::BTreeMap;

use serde_json::Value;

use super::Output;
use super::Request;
use super::convert::to_serde;
use super::keyring::{EpochKeys, Keyring};
use super::push::encodable;
use super::state::{
    Candidate, EngineState, EnvelopeWire, RecordKey, RecordOrigin, RecordWire, envelope_wire,
    heads_of,
};
use crate::sync::core::base64url::{from_base64url, to_base64url};
use crate::sync::core::bundle::{BundleExpectation, verify_key_bundle};
use crate::sync::core::bytes::{from_hex, to_hex};
use crate::sync::core::clock::{Receive, receive, tick};
use crate::sync::core::deletion::{DeletionCheck, check_deletion_notice};
use crate::sync::core::envelope::open_envelope;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_envelopes::{Envelope, envelopes_hash};
use crate::sync::core::log_replay::{Remembered, ReplayOptions, replay_log};
use crate::sync::core::log_shape::entry_shape;
use crate::sync::core::log_state::ReplayProblem;
use crate::sync::core::merge::{RecordState, checked_fields, merge_records, set_field};
use crate::sync::core::record_plaintext::from_serde;

/// Adopts a membership log when it replays and holds the head the device remembers. A log that forks
/// from that head is a warning, and the device keeps its own; any other failure is a refusal. After a new
/// storage generation (`log_due`), a relay log that is a strict prefix of the device's gets the entries it lacks
/// appended again, in order (root ADR 0002, decision 11). `log_due` stays set until a log shows the relay at this
/// device's head: an append the relay refused leaves the device to ask again (F3c).
pub(super) fn adopt_log(state: &mut EngineState, entries: &Value) -> Vec<Output> {
    let Value::Array(items) = entries else {
        return vec![Output::refused(None, "bad-shape")];
    };
    let log: Vec<JsonValue> = items.iter().map(from_serde).collect();
    if state.log_due {
        match reappend(state, &log) {
            Ok(Some(outputs)) => return outputs,
            Ok(None) => {}
            Err(problem) => return vec![Output::refused(None, problem)],
        }
    }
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
                // The relay's log is this device's log now, so nothing is left to append (F3c).
                state.log_due = false;
                keep_verified_envelopes(state);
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

/// The log entries a relay that lacks them needs again, after a new storage generation: when the relay's log is a
/// strict prefix of the device's, each entry past it is appended in order, with the envelopes the entry carries
/// (`Ok(Some)`). The appends stop at the first entry this device holds no envelopes for: the relay would refuse it, and
/// every later entry depends on it (F3b). Once every entry is sent, the adapter is asked to fetch the whole log, so the
/// log it reads back can clear `log_due` when the relay shows this device's head. A stop asks for no
/// fetch: the device waits for the envelope it lacks, and a fetch would only read the same log again. A log that is not
/// such a prefix is `Ok(None)`, and the ordinary adoption decides it.
fn reappend(state: &EngineState, log: &[JsonValue]) -> Result<Option<Vec<Output>>, &'static str> {
    let relay = heads_of(log).map_err(|_| "bad-shape")?;
    let ours = &state.known_heads;
    if relay.len() >= ours.len() || !ours.starts_with(&relay) {
        return Ok(None);
    }
    let mut outputs = Vec::with_capacity(ours.len() - relay.len() + 2);
    for index in relay.len()..ours.len() {
        let Some(envelopes) = appendable_envelopes(state, index) else {
            outputs.push(Output::problem("log-not-appended"));
            return Ok(Some(outputs));
        };
        outputs.push(Output::request(Request::AppendLog {
            entry: to_serde(&state.log[index]),
            envelopes,
        }));
    }
    outputs.push(Output::request(Request::FetchLog));
    outputs.push(Output::applied(None));
    Ok(Some(outputs))
}

/// The envelopes log entry `index` is appended with: the ones it was written with, or none when it has no
/// `envelopes_hash`. `None` when the device holds neither, so the entry cannot be sent.
fn appendable_envelopes(state: &EngineState, index: usize) -> Option<Vec<EnvelopeWire>> {
    if let Some(written) = state.written_envelopes.get(&(index as i64)) {
        return Some(written.iter().map(envelope_wire).collect());
    }
    let entry = entry_shape(&state.log[index])?;
    entry.unsigned.envelopes_hash.is_none().then(Vec::new)
}

/// Keeps the envelopes of each log entry this device can verify (OpenJot ADR 0024, decision 6; root ADR 0002,
/// decision 11). An entry with an `envelopes_hash` whose envelope is this account's own envelope for the entry's
/// epoch keeps that envelope in `written_envelopes`, once it hashes to the entry's `envelopes_hash`. So a device that
/// joined after the entry was written can append it again after a relay restore, as the device that wrote it can (F3a).
pub(super) fn keep_verified_envelopes(state: &mut EngineState) {
    for index in 0..state.log.len() {
        let key = index as i64;
        if state.written_envelopes.contains_key(&key) {
            continue;
        }
        let Some(entry) = entry_shape(&state.log[index]) else {
            continue;
        };
        let Some(expected) = entry.unsigned.envelopes_hash.as_deref() else {
            continue;
        };
        let epoch = entry.unsigned.epoch;
        let Some(sealed) = state
            .envelopes
            .get(&epoch)
            .and_then(|text| from_base64url(text))
        else {
            continue;
        };
        let envelope = Envelope {
            recipient: state.me.clone(),
            epoch,
            sealed,
        };
        if envelopes_hash(std::slice::from_ref(&envelope))
            .is_ok_and(|hash| to_hex(&hash) == expected)
        {
            state.written_envelopes.insert(key, vec![envelope]);
        }
    }
}

/// A deletion notice. The owner's, over the log's current head, clears the space's records, its held
/// and quarantined changes, its waiting changes, its open sync, its push marks, its batch in flight and
/// its unpushed edits. Anything else is refused and changes nothing.
pub(super) fn deletion(state: &mut EngineState, notice: &Value) -> Output {
    let notice = from_serde(notice);
    let options = ReplayOptions {
        space_id: state.space_id.clone(),
        remembered: Some(state.remembered.clone()),
    };
    match check_deletion_notice(&notice, Some(state.log.as_slice()), &options) {
        DeletionCheck::Accepted(_) => {
            state.records.clear();
            state.origins.clear();
            state.held.clear();
            state.held_changes.clear();
            state.pending.clear();
            state.quarantined.clear();
            state.quarantined_changes.clear();
            state.waiting.clear();
            state.sync_from = None;
            state.sync_point = None;
            state.sync_seqs.clear();
            state.dirty.clear();
            state.push_marks.clear();
            state.in_flight.clear();
            state.deleted = true;
            Output::applied(None)
        }
        DeletionCheck::Refused { problem, .. } => Output::refused(None, problem.as_str()),
    }
}

/// An envelope. Its epoch must have a commitment the log signed, and its keys must open against that
/// commitment. On success the device holds the epoch's keys; a failure keeps what it had.
pub(super) fn envelope(
    state: &mut EngineState,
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
            // The account's own envelope for the epoch is kept beside the keys, so the entry it came with can be
            // verified and appended again (F3a).
            state.envelopes.insert(epoch, to_base64url(&sealed));
            keep_verified_envelopes(state);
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
/// The record is created when the device does not hold it, and it is marked dirty, so the next push
/// sends it. Any quarantined copy of the record is dropped (ADR 0095 §8). A failure changes nothing.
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
            // A value that cannot be encrypted never becomes dirty, so the edit is refused and changes nothing (rule 4c).
            if let Err(problem) = encodable(&record) {
                return Output::refused(None, &problem);
            }
            let key = RecordKey::of(&record);
            state.put_record(record);
            state.origins.insert(
                key.clone(),
                RecordOrigin {
                    author: state.me.clone(),
                    head_n: state.log_state.n,
                },
            );
            state.clock = clock;
            drop_quarantined(state, &key);
            mark_dirty(state, key);
            Output::applied(None)
        }
        Err(error) => Output::refused(None, error.code.as_str()),
    }
}

/// The records the mapper reads from the database, each with its clocks (`local-records`). Each record is taken on its
/// own, so a bad one changes nothing and the others in the batch still apply (rule 4b). For each record:
/// - the device does not hold it: it is added and marked dirty;
/// - the device holds it and the merge would change its fields: the merge is kept, marked dirty, and any
///   quarantined copy is dropped. The merge, not a plain overwrite, keeps a pulled field the mapper has not
///   written yet;
/// - the merge would leave the device's copy as it is: nothing happens.
///
/// A record is refused, with a `localRefused` output that names it, when its fields are bad, its merge fails, its
/// clock is more than a day ahead, or it cannot be encoded for a push. The device clock moves past every clock a
/// taken record carries, so later edits tick past them. The outputs are the refusals in input order, then the
/// applied verdict.
pub(super) fn local_records(
    state: &mut EngineState,
    now_ms: u64,
    records: &[RecordWire],
) -> Vec<Output> {
    let mut outputs = Vec::with_capacity(records.len() + 1);
    for wire in records {
        if let Err(problem) = take_local_record(state, now_ms, &wire.clone().into_record()) {
            outputs.push(Output::LocalRefused {
                record_type: wire.record_type.clone(),
                id: wire.id.clone(),
                problem,
            });
        }
    }
    outputs.push(Output::applied(None));
    outputs
}

/// Takes one record of a `local-records` batch. It is merged and marked dirty, or it is refused and the state is left
/// as it was: the clock moves on a copy until the record is through every check.
fn take_local_record(
    state: &mut EngineState,
    now_ms: u64,
    incoming: &RecordState,
) -> Result<(), String> {
    if checked_fields(incoming).is_err() {
        return Err("invalid-input".to_string());
    }
    let key = RecordKey::of(incoming);
    let changed = match state.record(&key.record_type, &key.id) {
        None => incoming.clone(),
        Some(local) => match merge_records(local, incoming) {
            Ok(merged) if merged.state.fields != local.fields => merged.state,
            Ok(_) => return Ok(()),
            Err(error) => return Err(error.code.as_str().to_string()),
        },
    };
    encodable(&changed)?;
    let mut clock = state.clock.clone();
    for (_, (_, remote)) in &incoming.fields {
        match receive(&clock, remote, now_ms as f64) {
            Ok(Receive::Accepted { local }) => clock = local,
            Ok(Receive::Refused { reason }) => return Err(reason.as_str().to_string()),
            Err(error) => return Err(error.code.as_str().to_string()),
        }
    }
    state.clock = clock;
    state.put_record(changed);
    state.origins.insert(
        key.clone(),
        RecordOrigin {
            author: state.me.clone(),
            head_n: state.log_state.n,
        },
    );
    drop_quarantined(state, &key);
    mark_dirty(state, key);
    Ok(())
}

/// Marks a record dirty at a version no earlier mark had. Versions come from one counter, so a version an
/// in-flight batch carries never matches a later edit, even after the record was clean in between.
pub(super) fn mark_dirty(state: &mut EngineState, key: RecordKey) {
    state.dirty_versions += 1;
    state.dirty.insert(key, state.dirty_versions);
}

/// Drops every quarantined copy of a record. A local edit replaces it, so no later release can apply over
/// the edit, and the edit is pushed in its place (ADR 0095 §8).
pub(super) fn drop_quarantined(state: &mut EngineState, key: &RecordKey) {
    drop_quarantined_where(state, |candidate| RecordKey::of(&candidate.record) == *key);
}

/// Drops the quarantined copies of a record that are older than `seq`, the seq the relay gave a push of that record.
/// A copy at or above it is newer than the relay's version, so it stays (the CLI's `push-result`).
pub(super) fn drop_quarantined_below(state: &mut EngineState, key: &RecordKey, seq: i64) {
    drop_quarantined_where(state, |candidate| {
        candidate.seq < seq && RecordKey::of(&candidate.record) == *key
    });
}

/// Removes the quarantined changes that `drops` selects, and their seqs from the quarantine list.
fn drop_quarantined_where(state: &mut EngineState, drops: impl Fn(&Candidate) -> bool) {
    let dropped: Vec<i64> = state
        .quarantined_changes
        .iter()
        .filter(|candidate| drops(candidate))
        .map(|candidate| candidate.seq)
        .collect();
    if dropped.is_empty() {
        return;
    }
    state
        .quarantined_changes
        .retain(|candidate| !drops(candidate));
    state.quarantined.retain(|seq| !dropped.contains(seq));
}
