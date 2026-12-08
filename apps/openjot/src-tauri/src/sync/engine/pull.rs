//! The pull side (ported from `scenario-pull.ts`, `scenario-check.ts` and the pull part of
//! `scenario-device.ts`). A page is validated, refused if it rolls the device back, and each change is
//! checked in the order the spec gives: author and signature at the current log, the epoch's keys,
//! decryption, fields, then the clock. A refused change gets its verdict now, and a change whose clock
//! is too far ahead is quarantined. The accepted ones wait in the open sync until the page with
//! `more: false`, which holds whole authors and settles the rest in seq order.
//!
//! The push side reads the same page: every change the page validates sets the relay's seq for its blind
//! id, which the next push is based on. A settled sync reports the records it changed (`apply`) and asks for
//! a push when some records still need one (`push-ready`). A page that says `more` asks for the next one.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use super::Output;
use super::Request;
use super::keyring::Keyring;
use super::state::{Candidate, ChangeKind, EngineState, RecordKey, RecordWire, Waiting};
use super::steps::mark_dirty;
use crate::sync::core::bytes::to_hex;
use crate::sync::core::change::{ChangeFields, verify_change};
use crate::sync::core::clock::{Receive, is_clock, receive};
use crate::sync::core::errors::SyncError;
use crate::sync::core::hold::{Incoming, PullState, should_hold};
use crate::sync::core::jcs::{JsonObject, JsonValue, canonicalize};
use crate::sync::core::merge::{FieldValue, RecordState, merge_records};
use crate::sync::core::record::{DecryptInput, decrypt_record};
use crate::sync::core::record_plaintext::{RecordPlaintext, from_serde};
use crate::sync::core::validity::{ChangeClaim, check_change, current_key_of};
use crate::sync::core::wire_pull_response::{PullResponse, PulledChange, validate_pull_response};

/// The fields of a record, as the decrypted plaintext gives them, each a `[value, clock]` pair.
type Fields = BTreeMap<String, FieldValue>;

const CLOCK_AHEAD: &str = "clock-ahead";
const UNKNOWN_EPOCH: &str = "unknown-epoch";
const NOT_A_WRITER: &str = "not-a-writer";

/// The most changes that may wait at once (the CLI's `MAX_WAITING`). Past it, a waiting refusal is a refusal for good.
pub(super) const MAX_WAITING: usize = 1000;

/// What checking one change of a page gives: a refusal now, a change quarantined for its clock, or a
/// candidate for the open sync.
enum Checked {
    Refused { seq: i64, problem: &'static str },
    Quarantined(Candidate),
    Candidate(Candidate),
}

/// Handles a pull page. A page that rolls the device back changes nothing and warns; otherwise every
/// change gets its check. A page with `more` asks for the next page; the page with `more: false` settles
/// the open sync, reports what it applied, and asks for a push when records still need one.
pub(super) fn pull(
    state: &mut EngineState,
    keys: &Keyring,
    response: &Value,
    now_ms: u64,
) -> Vec<Output> {
    let page = match validate_pull_response(&from_serde(response)) {
        Ok(page) => page,
        Err(failure) => return vec![Output::refused(None, failure.code.as_str())],
    };
    if rolled_back(state, &page) {
        return vec![Output::warned("rolled-back")];
    }
    let before = state.highest_seq;
    let checked: Vec<Checked> = {
        let view: &EngineState = state;
        page.changes
            .iter()
            .map(|change| check_one(view, keys, change, now_ms))
            .collect()
    };
    let mut verdicts = Vec::with_capacity(checked.len());
    // Each change is booked in page order. Every change the page validates is the relay's current version of its
    // record, refused or not, so the next push is based on the seq the relay holds (ADR 0002, decision 3), and a
    // seq only moves forward. A newer change supersedes an older waiting one for its blind id before its own
    // verdict is booked (the CLI's `supersede`). The checks read none of what booking changes, so they ran first.
    for (change, item) in page.changes.iter().zip(checked) {
        let blind = to_hex(&change.blind_id);
        let known = state.seqs.entry(blind.clone()).or_insert(0);
        *known = (*known).max(change.seq);
        supersede(state, &blind, change.seq);
        match item {
            Checked::Refused { seq, problem } => {
                if waits(state, change, problem) {
                    wait(state, seq, blind);
                }
                verdicts.push(Output::refused(Some(seq), problem));
            }
            Checked::Quarantined(candidate) => {
                verdicts.push(Output::refused(Some(candidate.seq), CLOCK_AHEAD));
                state.quarantined.push(candidate.seq);
                state.quarantined_changes.push(candidate);
            }
            Checked::Candidate(candidate) => state.pending.push(candidate),
        }
    }
    state.highest_seq = page.cursor;
    if page.more {
        if page.cursor > before {
            verdicts.push(Output::request(Request::Pull {
                cursor: state.highest_seq,
            }));
        } else {
            verdicts.push(Output::problem("no-progress"));
        }
        return verdicts;
    }
    let (settled, changed) = settle_sync(state, now_ms);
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

/// A page rolls the device back when its cursor is behind the highest seq the device has seen, or when its
/// first change is not past it. Either way the device changes nothing.
fn rolled_back(state: &EngineState, page: &PullResponse) -> bool {
    page.cursor < state.highest_seq
        || page
            .changes
            .first()
            .is_some_and(|change| change.seq <= state.highest_seq)
}

/// A refusal that waits rather than fails for good (the CLI's `waits`): the epoch's keys may not have arrived yet, or
/// the author is a member of this device's log whose log head the change names is one the device does not hold. Any
/// other refusal is for good, so a relay cannot park a record behind a change it invented.
fn waits(state: &EngineState, change: &PulledChange, problem: &str) -> bool {
    if problem == UNKNOWN_EPOCH {
        return true;
    }
    problem == NOT_A_WRITER
        && current_key_of(&state.log_state, &change.author).is_some()
        && !state.known_heads.contains(&to_hex(&change.log_head))
}

/// Parks a waiting change, unless the list is full: past [`MAX_WAITING`] it is only refused.
fn wait(state: &mut EngineState, seq: i64, blind: String) {
    if state.waiting.len() < MAX_WAITING {
        state.waiting.push(Waiting { seq, blind });
    }
}

/// A newer change for a blind id replaces the older one at the relay, which keeps only the latest, so an older
/// waiting copy of it can never be released and is dropped (the CLI's `supersede`).
fn supersede(state: &mut EngineState, blind: &str, seq: i64) {
    state
        .waiting
        .retain(|item| item.blind != blind || item.seq >= seq);
}

/// Checks one change in the order the spec gives. The first failure is the refusal.
fn check_one(state: &EngineState, keys: &Keyring, change: &PulledChange, now_ms: u64) -> Checked {
    let refuse = |problem: &'static str| Checked::Refused {
        seq: change.seq,
        problem,
    };
    if let Some(problem) = author_problem(state, change) {
        return refuse(problem);
    }
    let Some(epoch_keys) = keys.epoch(change.epoch) else {
        return refuse(UNKNOWN_EPOCH);
    };
    let space = state.space_bytes();
    let plaintext = match decrypt_record(&DecryptInput {
        space_key: &epoch_keys.space_key,
        index_key: &epoch_keys.index_key,
        space_id: &space,
        epoch: change.epoch,
        blind_id: &change.blind_id,
        ciphertext: &change.ciphertext,
    }) {
        Ok(plaintext) => plaintext,
        Err(error) => return refuse(error.code.as_str()),
    };
    inspect(state, change.seq, &change.author, plaintext, now_ms)
}

/// The refusal of a change whose author is not a writer at the current log, or whose signature does not
/// verify under the author's current key. `None` when the author may write.
fn author_problem(state: &EngineState, change: &PulledChange) -> Option<&'static str> {
    let key = current_key_of(&state.log_state, &change.author);
    let space = state.space_bytes();
    let verified = key.as_deref().is_some_and(|public_key| {
        verify_change(
            public_key,
            &change.signature,
            &ChangeFields {
                space_id: &space,
                author: &change.author,
                epoch: change.epoch,
                log_head: &change.log_head,
                blind_id: &change.blind_id,
                ciphertext: &change.ciphertext,
                cause: change.cause,
            },
        )
        .unwrap_or(false)
    });
    let claim = ChangeClaim {
        author: change.author.clone(),
        log_head: to_hex(&change.log_head),
        verified,
    };
    let valid = check_change(&claim, &state.log_state, &state.known_heads)
        .is_ok_and(|validity| validity.valid);
    if valid {
        return None;
    }
    Some(if key.is_some() && !verified {
        "bad-signature"
    } else {
        NOT_A_WRITER
    })
}

/// The candidate a decrypted record makes. A clock more than a day ahead quarantines it; any other refusal of
/// its fields or clocks is a refusal now.
fn inspect(
    state: &EngineState,
    seq: i64,
    author: &str,
    plaintext: RecordPlaintext,
    now_ms: u64,
) -> Checked {
    let refuse = |problem: &'static str| Checked::Refused { seq, problem };
    let Some(fields) = fields_of(&plaintext.fields) else {
        return refuse("invalid-input");
    };
    let kind = kind_of(state.record(&plaintext.r#type, &plaintext.id), &fields);
    let candidate = Candidate {
        seq,
        author: author.to_string(),
        kind,
        record: RecordState {
            record_type: plaintext.r#type,
            id: plaintext.id,
            fields,
        },
    };
    let clocks: Vec<String> = candidate
        .record
        .fields
        .values()
        .map(|(_, clock)| clock.clone())
        .collect();
    for clock in &clocks {
        match receive(&state.clock, clock, now_ms as f64) {
            Ok(Receive::Accepted { .. }) => {}
            // A clock is refused only when it is more than a day ahead, which quarantines the change (ADR 0006,
            // decision 5). The release waits for the push side's recheck.
            Ok(Receive::Refused { .. }) => return Checked::Quarantined(candidate),
            Err(_) => return refuse("invalid-input"),
        }
    }
    Checked::Candidate(candidate)
}

/// Every field of a decrypted record as a `[value, clock]` pair whose clock is in the clock format, or
/// `None` for any other field.
fn fields_of(fields: &JsonObject) -> Option<Fields> {
    let mut out = Fields::new();
    for (name, value) in fields {
        let JsonValue::Array(pair) = value else {
            return None;
        };
        let [item, JsonValue::Str(clock)] = pair.as_slice() else {
            return None;
        };
        if !is_clock(clock) || too_deep(item) {
            return None;
        }
        out.insert(name.clone(), (item.clone(), clock.clone()));
    }
    Some(out)
}

/// The deepest a field's value may nest. The saved state wraps each value in a few more levels, and
/// serde_json reads at most 128, so a deeper value would leave a state that can't be loaded again.
/// TypeScript accepts about 15,000 levels; this refusal is tracked with the other depth limits in #1419.
pub(super) const MAX_VALUE_DEPTH: usize = 64;

/// True when `value` nests arrays or objects more than [`MAX_VALUE_DEPTH`] levels deep.
pub(super) fn too_deep(value: &JsonValue) -> bool {
    fn deeper(value: &JsonValue, budget: usize) -> bool {
        let children: Box<dyn Iterator<Item = &JsonValue>> = match value {
            JsonValue::Array(items) => Box::new(items.iter()),
            JsonValue::Object(members) => Box::new(members.iter().map(|(_, item)| item)),
            _ => return false,
        };
        match budget.checked_sub(1) {
            None => true,
            Some(left) => children.into_iter().any(|item| deeper(item, left)),
        }
    }
    deeper(value, MAX_VALUE_DEPTH)
}

/// `create` when the device has no such record, `delete` when the change sets `deleted` true and the
/// record did not, else `change`.
fn kind_of(local: Option<&RecordState>, fields: &Fields) -> ChangeKind {
    match local {
        None => ChangeKind::Create,
        Some(local) if deletes(fields) && !deletes(&local.fields) => ChangeKind::Delete,
        Some(_) => ChangeKind::Change,
    }
}

fn deletes(fields: &Fields) -> bool {
    matches!(fields.get("deleted"), Some((JsonValue::Bool(true), _)))
}

/// Settles the open sync: holds the authors whose changes are too many, applies the rest in seq order,
/// and ends the first pull. The hold counts the sync's changes per author over the whole sync, and the
/// first pull holds nothing. It returns the verdicts, and the records that applying changed, in the order
/// they were last changed.
fn settle_sync(state: &mut EngineState, now_ms: u64) -> (Vec<Output>, Vec<RecordKey>) {
    let held = held_authors(state);
    let pending = std::mem::take(&mut state.pending);
    let mut verdicts = Vec::with_capacity(pending.len());
    let mut changed = Vec::new();
    for candidate in pending {
        if held.contains(&candidate.author) {
            state.held.push(candidate.seq);
            verdicts.push(Output::held(candidate.seq));
            state.held_changes.push(candidate);
        } else {
            let (verdict, record) = apply(state, &candidate, now_ms);
            verdicts.push(verdict);
            changed.extend(record);
        }
    }
    state.first_pull = false;
    (verdicts, changed)
}

/// The authors whose changes the hold keeps, from the open sync (`shouldHold`). A candidate whose merge
/// would leave its record as it is does not count, so an echo of the device's own writes never holds
/// its author (`scenario-pull.ts`'s `isUnchanged`, pinned by `t9-own-echo-not-held`). The reference
/// device builds the rest of its incoming list from each change's author and kind only, so it passes
/// no `cause`; the port matches it, and so does the CLI engine, until #1462.
fn held_authors(state: &EngineState) -> BTreeSet<String> {
    let incoming = state
        .pending
        .iter()
        .filter(|candidate| !is_unchanged(state, candidate))
        .map(|candidate| Incoming {
            author: JsonValue::Str(candidate.author.clone()),
            kind: JsonValue::Str(candidate.kind.as_str().to_string()),
            cause: None,
        })
        .collect();
    let pull = PullState {
        held_record_count: state.records.len() as f64,
        incoming,
        first_pull: state.first_pull,
    };
    match should_hold(&pull) {
        Ok(authors) => authors
            .into_iter()
            .filter_map(|author| match author {
                JsonValue::Str(text) => Some(text),
                _ => None,
            })
            .collect(),
        // Fail safe: if the hold cannot be worked out, every author of the sync waits for the person.
        Err(_) => state
            .pending
            .iter()
            .map(|candidate| candidate.author.clone())
            .collect(),
    }
}

/// True when merging the candidate leaves its local record with the same fields at the same clocks,
/// compared as canonical JSON (`isUnchanged`). A new record, or one that cannot be merged or written as
/// canonical JSON, is a change.
fn is_unchanged(state: &EngineState, candidate: &Candidate) -> bool {
    let Some(local) = state.record(&candidate.record.record_type, &candidate.record.id) else {
        return false;
    };
    let Ok(merged) = merge_records(local, &candidate.record) else {
        return false;
    };
    match (fields_text(&merged.state), fields_text(local)) {
        (Some(merged), Some(local)) => merged == local,
        _ => false,
    }
}

/// A record's fields as the canonical JSON of `{name: [value, clock]}`.
fn fields_text(record: &RecordState) -> Option<String> {
    let members = record
        .fields
        .iter()
        .map(|(name, (value, clock))| {
            (
                name.clone(),
                JsonValue::Array(vec![value.clone(), JsonValue::Str(clock.clone())]),
            )
        })
        .collect();
    canonicalize(&JsonValue::Object(members)).ok()
}

/// Applies a candidate: merges it into the record it names, or inserts it, then moves the device clock
/// past each field's clock that the device accepts. The record's dirty mark follows the merge: a merge that
/// leaves the relay's version as it is clears the mark, since the relay holds that version, and a merge that
/// took a field the relay lacks marks the record dirty, so the next push sends it. It returns the verdict,
/// and the record's key when applying changed it. A failure leaves the state as it was.
fn apply(
    state: &mut EngineState,
    candidate: &Candidate,
    now_ms: u64,
) -> (Output, Option<RecordKey>) {
    match merged(state, candidate, now_ms) {
        Ok((record, clock)) => {
            let key = RecordKey::of(&record);
            let before = state.record(&key.record_type, &key.id).cloned();
            let relay_holds_it = record.fields == candidate.record.fields;
            state.put_record(record.clone());
            state.clock = clock;
            if relay_holds_it {
                state.dirty.remove(&key);
            } else {
                mark_dirty(state, key.clone());
            }
            let changed = (before.as_ref() != Some(&record)).then_some(key);
            (Output::applied(Some(candidate.seq)), changed)
        }
        Err(error) => (
            Output::refused(Some(candidate.seq), error.code.as_str()),
            None,
        ),
    }
}

/// The records a settled sync changed, each once, at the position of its last change, so the list is in seq
/// order. Each is the merged record as the device now holds it.
fn applied_records(state: &EngineState, changed: &[RecordKey]) -> Vec<RecordWire> {
    let mut seen: BTreeSet<&RecordKey> = BTreeSet::new();
    let mut last: Vec<&RecordKey> = Vec::new();
    for key in changed.iter().rev() {
        if seen.insert(key) {
            last.push(key);
        }
    }
    last.reverse();
    last.into_iter()
        .filter_map(|key| state.record(&key.record_type, &key.id))
        .map(RecordWire::of)
        .collect()
}

/// The record and the clock that applying a candidate gives, computed before anything changes.
fn merged(
    state: &EngineState,
    candidate: &Candidate,
    now_ms: u64,
) -> Result<(RecordState, String), SyncError> {
    let record = match state.record(&candidate.record.record_type, &candidate.record.id) {
        None => candidate.record.clone(),
        Some(local) => merge_records(local, &candidate.record)?.state,
    };
    let mut clock = state.clock.clone();
    for (_, (_, remote)) in &candidate.record.fields {
        if let Receive::Accepted { local } = receive(&clock, remote, now_ms as f64)? {
            clock = local;
        }
    }
    Ok((record, clock))
}
