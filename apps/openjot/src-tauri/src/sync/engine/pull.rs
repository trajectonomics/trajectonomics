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
//! An open sync holds at most [`MAX_PENDING`] candidates; past that it ends with `pull-too-large`, applies
//! nothing, puts back the seqs and the point its pages moved ([`abort_too_large`]), and its cursor goes back to where it began. A change
//! that would leave its record as it is is applied as it arrives and never held (see `book_candidate`).

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use super::Output;
use super::Request;
use super::keyring::Keyring;
use super::state::{Candidate, ChangeKind, EngineState, RecordKey, RecordOrigin, RecordWire, Waiting};
use super::steps::mark_dirty;
use crate::sync::core::bytes::to_hex;
use crate::sync::core::cause::{CauseClaim, CauseMark, check_cause};
use crate::sync::core::change::{Cause, ChangeFields, verify_change};
use crate::sync::core::clock::{Receive, is_clock, receive};
use crate::sync::core::errors::SyncError;
use crate::sync::core::hold::{Incoming, PullState, should_hold};
use crate::sync::core::jcs::{JsonObject, JsonValue, MAX_JSON_DEPTH, canonicalize};
use crate::sync::core::log_rules::can_write;
use crate::sync::core::log_state::member_of;
use crate::sync::core::merge::{FieldValue, RecordState, merge_records};
use crate::sync::core::record::{DecryptInput, decrypt_record};
use crate::sync::core::record_plaintext::{RecordPlaintext, from_serde};
use crate::sync::core::validity::{ChangeClaim, check_change, current_key_of};
use crate::sync::core::wire_pull_response::{PullResponse, PulledChange, validate_pull_response};

/// The fields of a record, as the decrypted plaintext gives them, each a `[value, clock]` pair.
type Fields = BTreeMap<String, FieldValue>;

pub(super) const CLOCK_AHEAD: &str = "clock-ahead";
const UNKNOWN_EPOCH: &str = "unknown-epoch";
const NOT_A_WRITER: &str = "not-a-writer";

/// The most changes that may wait at once (the CLI's `MAX_WAITING`). Past it, a waiting refusal is a refusal for good.
pub(super) const MAX_WAITING: usize = 1000;

/// The most candidates an open sync may hold across its `more: true` pages. A sync past it ends with `pull-too-large`.
/// It is 50,000 because a generation restart pulls every record from seq 0: most of those changes are no-ops, which
/// are applied as they arrive and never held here (F2a), but a first pull of a large space, or a restart where the
/// device's records really differ, can still need this many records in one open sync. The owner can reverse the choice
/// (OpenJot ADR 0024, decision 6).
pub(super) const MAX_PENDING: usize = 50_000;

/// The refusal of a candidate that a later change for its blind id replaced: the relay keeps only the latest change
/// per blind id, so the earlier one can never be applied (F2b).
pub(super) const SUPERSEDED: &str = "superseded";

/// What checking one change of a page gives: a refusal now, a change quarantined for its clock, or a
/// candidate for the open sync.
pub(super) enum Checked {
    Refused { seq: i64, problem: &'static str },
    Quarantined(Candidate),
    Candidate(Candidate),
}

/// Handles a pull page. A page that rolls the device back changes nothing and warns; after that check, a
/// page whose cursor is not the seq of its last change (or, when empty, the device's highest seq) is refused
/// as `bad-cursor` and changes nothing. Otherwise every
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
    if bad_cursor(state, &page) {
        return vec![Output::refused(None, "bad-cursor")];
    }
    let before = state.highest_seq;
    if state.sync_from.is_none() {
        state.sync_from = Some(before);
        state.sync_point = Some(state.point);
        state.sync_seqs.clear();
    }
    let checked: Vec<Checked> = {
        let view: &EngineState = state;
        page.changes
            .iter()
            .map(|change| check_one(view, keys, change, now_ms))
            .collect()
    };
    let mut verdicts = Vec::with_capacity(checked.len());
    // The open sync's candidates by blind id, so that a later one for the same blind replaces the earlier (F2b).
    let mut slots: BTreeMap<String, usize> = state
        .pending
        .iter()
        .enumerate()
        .filter(|(_, candidate)| !candidate.blind.is_empty())
        .map(|(position, candidate)| (candidate.blind.clone(), position))
        .collect();
    // The positions of candidates that a change needing no hold has superseded. They leave `pending` after the page.
    let mut dead: BTreeSet<usize> = BTreeSet::new();
    // Each change is booked in page order. Every change the page validates is the relay's current version of its
    // record, refused or not, so the next push is based on the seq the relay holds (ADR 0002, decision 3), and a
    // seq only moves forward. A newer change supersedes an older waiting or quarantined one for its blind id
    // before its own verdict is booked (the CLI's `supersede`). The checks read none of what booking changes, so
    // they ran first.
    for (index, (change, item)) in page.changes.iter().zip(checked).enumerate() {
        let blind = to_hex(&change.blind_id);
        // The first booking of a blind id in this sync keeps the seq the id had before the sync, for an abort to put back (F1).
        let before_sync = state.seqs.get(&blind).copied();
        state.sync_seqs.entry(blind.clone()).or_insert(before_sync);
        let known = state.seqs.entry(blind.clone()).or_insert(0);
        *known = (*known).max(change.seq);
        supersede(state, &blind, change.seq);
        match item {
            Checked::Refused { seq, problem } => {
                if waits(state, change, problem) {
                    wait(state, seq, blind, raw_change(response, index));
                }
                verdicts.push(Output::refused(Some(seq), problem));
            }
            Checked::Quarantined(candidate) => {
                verdicts.push(Output::refused(Some(candidate.seq), CLOCK_AHEAD));
                quarantine(state, candidate);
            }
            Checked::Candidate(candidate) => {
                book_candidate(
                    state,
                    &mut slots,
                    &mut dead,
                    candidate,
                    now_ms,
                    &mut verdicts,
                );
            }
        }
        if state.pending.len() - dead.len() > MAX_PENDING {
            return vec![abort_too_large(state)];
        }
    }
    if !dead.is_empty() {
        let mut position = 0usize;
        state.pending.retain(|_| {
            let keep = !dead.contains(&position);
            position += 1;
            keep
        });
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
    let list = std::mem::take(&mut state.pending);
    let (settled, changed) = settle(state, list, now_ms);
    state.first_pull = false;
    state.sync_from = None;
    state.sync_point = None;
    state.sync_seqs.clear();
    state.clean_since_push = true;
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

/// Ends an open sync that holds more than [`MAX_PENDING`] candidates. Nothing it holds is applied, and the cursor goes
/// back to where the sync began, so the next pull asks for the same changes again (`pull-too-large`).
///
/// What its pages booked is undone (F1). Each seq it changed goes back to the value it had when the sync began, so a
/// push is never based on a seq whose change this device never merged. The waiting and quarantined changes it booked
/// came from changes after the cursor the sync began at, and the rewound cursor pulls those again, so they are removed.
/// The point goes back to its value when the sync began. The only change an open sync applies is a no-op, and a no-op
/// moved the point to its seq, which the rewound cursor pulls again. Everything else stays as the settled actions since
/// then left it: a local edit's dirty mark, a deny's push mark, and a quarantined copy a local edit or an accepted push
/// dropped must not come back, and a no-op's dirty mark is a fact about the relay that the pull from the same cursor
/// brings back anyway. The clock never moves back, and neither does the dirty-mark counter.
fn abort_too_large(state: &mut EngineState) -> Output {
    state.pending.clear();
    if let Some(from) = state.sync_from.take() {
        state.highest_seq = from;
        state.waiting.retain(|item| item.seq <= from);
        state.quarantined_changes.retain(|item| item.seq <= from);
        state.quarantined.retain(|seq| *seq <= from);
    }
    if let Some(point) = state.sync_point.take() {
        state.point = point;
    }
    for (blind, before) in std::mem::take(&mut state.sync_seqs) {
        match before {
            Some(seq) => {
                state.seqs.insert(blind, seq);
            }
            None => {
                state.seqs.remove(&blind);
            }
        }
    }
    Output::problem("pull-too-large")
}

/// Books a candidate of a page. A change that would leave its record as it is changes nothing, so it needs no hold and
/// no place in `pending`: it is applied now, and its verdict is `applied` (F2a). Any other change waits in `pending`,
/// and a later one for the same blind id replaces the earlier, which the relay has superseded: the replaced one is
/// refused with [`SUPERSEDED`] (F2b). A no-op for a blind id that has a candidate in `pending` supersedes that candidate the same way.
fn book_candidate(
    state: &mut EngineState,
    slots: &mut BTreeMap<String, usize>,
    dead: &mut BTreeSet<usize>,
    candidate: Candidate,
    now_ms: u64,
    verdicts: &mut Vec<Output>,
) {
    let blind = candidate.blind.clone();
    // A no-op without a numeric cause never changes `origins`, so applying it immediately cannot affect `held_authors`.
    // A no-op with a numeric cause may move `origins` when `check_cause` accepts it, so it settles with `pending`
    // after `held_authors` has read the pre-sync origins.
    if is_unchanged(state, &candidate) && !matches!(candidate.cause, Some(Cause::Entry(_))) {
        if let Some(position) = slots.remove(&blind) {
            dead.insert(position);
            verdicts.push(Output::refused(
                Some(state.pending[position].seq),
                SUPERSEDED,
            ));
        }
        verdicts.push(apply(state, &candidate, now_ms).0);
        return;
    }
    match slots.get(&blind).copied() {
        Some(position) => {
            let earlier = std::mem::replace(&mut state.pending[position], candidate);
            verdicts.push(Output::refused(Some(earlier.seq), SUPERSEDED));
        }
        None => {
            slots.insert(blind, state.pending.len());
            state.pending.push(candidate);
        }
    }
}

/// True when a page's cursor is not the seq of its last change, or, when the page is empty, not the device's
/// highest seq: a cursor no honest relay sends. The rollback check runs first, so a cursor behind the device
/// still warns as `rolled-back` rather than refusing here.
fn bad_cursor(state: &EngineState, page: &PullResponse) -> bool {
    match page.changes.last() {
        Some(last) => page.cursor != last.seq,
        None => page.cursor != state.highest_seq,
    }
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
pub(super) fn waits(state: &EngineState, change: &PulledChange, problem: &str) -> bool {
    if problem == UNKNOWN_EPOCH {
        return true;
    }
    problem == NOT_A_WRITER
        && current_key_of(&state.log_state, &change.author).is_some()
        && !state.known_heads.contains(&to_hex(&change.log_head))
}

/// Parks a waiting change, unless the list is full: past [`MAX_WAITING`] it is only refused. There is no
/// duplicate check, because within one storage generation each seq is booked at most once (a page's seqs
/// strictly ascend past the highest seq, a recheck moves each entry once, and a new generation or a
/// `pull-too-large` abort drops every entry whose seq can come again), so the same seq cannot be parked twice.
pub(super) fn wait(state: &mut EngineState, seq: i64, blind: String, change: Option<Value>) {
    if state.waiting.len() < MAX_WAITING {
        state.waiting.push(Waiting { seq, blind, change });
    }
}

/// Books a quarantined change in both lists. There is no duplicate check, for the same reason as [`wait`]:
/// within one storage generation each seq is booked at most once, so it cannot be quarantined twice.
pub(super) fn quarantine(state: &mut EngineState, candidate: Candidate) {
    state.quarantined.push(candidate.seq);
    state.quarantined_changes.push(candidate);
}

/// The change at `index` of a page, as the relay sent it, so a waiting change can be checked again.
fn raw_change(response: &Value, index: usize) -> Option<Value> {
    response.get("changes")?.get(index).cloned()
}

/// A newer change for a blind id replaces the older one at the relay, which keeps only the latest, so an older
/// waiting or quarantined copy of it can never be released and is dropped (the CLI's `supersede`).
fn supersede(state: &mut EngineState, blind: &str, seq: i64) {
    state
        .waiting
        .retain(|item| item.blind != blind || item.seq >= seq);
    let stale = |item: &Candidate| item.blind == blind && item.seq < seq;
    let dropped: Vec<i64> = state
        .quarantined_changes
        .iter()
        .filter(|item| stale(item))
        .map(|item| item.seq)
        .collect();
    if dropped.is_empty() {
        return;
    }
    state.quarantined_changes.retain(|item| !stale(item));
    state
        .quarantined
        .retain(|quarantined| !dropped.contains(quarantined));
}

/// Checks one change in the order the spec gives. The first failure is the refusal.
pub(super) fn check_one(
    state: &EngineState,
    keys: &Keyring,
    change: &PulledChange,
    now_ms: u64,
) -> Checked {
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
    inspect(state, change, plaintext, now_ms)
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
    change: &PulledChange,
    plaintext: RecordPlaintext,
    now_ms: u64,
) -> Checked {
    let seq = change.seq;
    let refuse = |problem: &'static str| Checked::Refused { seq, problem };
    let Some(fields) = fields_of(&plaintext.fields) else {
        return refuse("invalid-input");
    };
    let kind = kind_of(state.record(&plaintext.r#type, &plaintext.id), &fields);
    let candidate = Candidate {
        seq,
        author: change.author.clone(),
        kind,
        record: RecordState {
            record_type: plaintext.r#type,
            id: plaintext.id,
            fields,
        },
        blind: to_hex(&change.blind_id),
        cause: change.cause,
        head_n: state
            .known_heads
            .iter()
            .position(|head| head == &to_hex(&change.log_head))
            .map(|idx| idx as i64),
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
            // decision 5). The release waits for the recheck input.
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

/// The deepest a field's value may nest. A record's `[value, clock]` pair sits three levels inside its plaintext (the
/// record, `fields`, the pair), so the value may nest at most `MAX_JSON_DEPTH − 3` levels, and the whole plaintext stays
/// within the one reading rule's limit (ADR 0011, decision 2). A deeper value is refused, as `parse_record` refuses it.
pub(super) const MAX_VALUE_DEPTH: usize = MAX_JSON_DEPTH - 3;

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
pub(super) fn kind_of(local: Option<&RecordState>, fields: &Fields) -> ChangeKind {
    match local {
        None => ChangeKind::Create,
        Some(local) if deletes(fields) && !deletes(&local.fields) => ChangeKind::Delete,
        Some(_) => ChangeKind::Change,
    }
}

fn deletes(fields: &Fields) -> bool {
    matches!(fields.get("deleted"), Some((JsonValue::Bool(true), _)))
}

/// Settles a list of candidates as one sync. A candidate whose author writes nothing at the log's current head is
/// refused for good as `not-a-writer`: a log adopted mid-sync may have removed the author since the change was checked
/// (rule 1, `scenario-pull.ts`'s `settleCandidates`), so it is neither held, applied nor counted. The authors whose
/// changes are too many are held, and each other candidate is applied or held in the order given. It returns the
/// verdicts, and the records that applying changed, in the order they were last changed. The pull's open sync and a
/// recheck both settle this way.
pub(super) fn settle(
    state: &mut EngineState,
    list: Vec<Candidate>,
    now_ms: u64,
) -> (Vec<Output>, Vec<RecordKey>) {
    let writers: Vec<Candidate> = list
        .iter()
        .filter(|candidate| writes_now(state, &candidate.author))
        .cloned()
        .collect();
    let held = held_authors(state, &writers);
    let mut verdicts = Vec::with_capacity(list.len());
    let mut changed = Vec::new();
    for candidate in list {
        if !writes_now(state, &candidate.author) {
            verdicts.push(Output::refused(Some(candidate.seq), NOT_A_WRITER));
        } else if held.contains(&candidate.author) {
            state.held.push(candidate.seq);
            verdicts.push(Output::held(candidate.seq));
            state.held_changes.push(candidate);
        } else {
            let (verdict, record) = apply(state, &candidate, now_ms);
            verdicts.push(verdict);
            changed.extend(record);
        }
    }
    (verdicts, changed)
}

/// True when the author writes at the log's current head: an owner, an admin or a writer (ADR 0004, decision 1).
pub(super) fn writes_now(state: &EngineState, author: &str) -> bool {
    member_of(&state.log_state, author).is_some_and(|member| can_write(member.role))
}

/// The authors whose changes the hold keeps, from one sync's candidates (`shouldHold`). A `sync.*` record never
/// counts, and summary records (`openjot.month-summary`, `openretire.plan-summary`) never count either (reversible
/// choice, #1593: a reader cannot judge derived summary totals and has no approval path for a non-ledger space). Neither
/// does a candidate whose merge would leave its record as it is, so an echo of the device's own writes never holds its
/// author (`scenario-pull.ts`'s `isUnchanged`, pinned by `t9-own-echo-not-held`). A verified restore is passed as one,
/// which the hold exempts (root ADR 0002, decision 4; #1462). The record count leaves out the `sync.*` records too.
fn held_authors(state: &EngineState, list: &[Candidate]) -> BTreeSet<String> {
    let incoming = list
        .iter()
        .filter(|candidate| !is_sync(&candidate.record.record_type))
        .filter(|candidate| !is_summary(&candidate.record.record_type))
        .filter(|candidate| !is_unchanged(state, candidate))
        .map(|candidate| Incoming {
            author: JsonValue::Str(candidate.author.clone()),
            kind: JsonValue::Str(candidate.kind.as_str().to_string()),
            // A restore exempts a change only while its author is an owner or admin at the log's head, so the role is read
            // when the sync settles, not when the change was pulled (F4). A deny by a member who is not an owner or admin
            // sends no restore cause (push.rs), so another device holds it in turn (F6).
            cause: cause_of(state, candidate),
        })
        .collect();
    let pull = PullState {
        held_record_count: state
            .records
            .iter()
            .filter(|record| !is_sync(&record.record_type))
            .count() as f64,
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
        Err(_) => list
            .iter()
            .map(|candidate| candidate.author.clone())
            .collect(),
    }
}

/// The cause the hold reads for one candidate (sync-core's `checkCause`, root ADR 0002, decision 4). A restore counts
/// only when its author administers the log. A log entry number counts only when the record's last applied origin is
/// known and the claim checks against the log: the previous author, the previous and the new head number. Without them
/// it counts like no cause.
fn cause_of(state: &EngineState, candidate: &Candidate) -> Option<JsonValue> {
    match candidate.cause? {
        Cause::Restore => check_cause(
            &CauseClaim {
                cause: CauseMark::Restore,
                pusher: candidate.author.clone(),
                previous_author: candidate.author.clone(),
                previous_head_n: Some(0.0),
                new_head_n: Some(0.0),
            },
            &state.log,
        )
        .then(|| JsonValue::Str("restore".to_string())),
        Cause::Entry(entry) => {
            let new_head_n = candidate.head_n?;
            let previous = state.origins.get(&RecordKey::of(&candidate.record))?;
            let claim = CauseClaim {
                cause: CauseMark::Entry(entry as f64),
                pusher: candidate.author.clone(),
                previous_author: previous.author.clone(),
                previous_head_n: Some(previous.head_n as f64),
                new_head_n: Some(new_head_n as f64),
            };
            check_cause(&claim, &state.log).then_some(JsonValue::Int(entry))
        }
    }
}

/// True for a record of the device's own bookkeeping (`sync.*`), which the hold never counts (root ADR 0002,
/// decision 4) and which does not move the device's point.
pub(super) fn is_sync(record_type: &str) -> bool {
    record_type.starts_with("sync.")
}

fn is_summary(record_type: &str) -> bool {
    matches!(
        record_type,
        "openjot.month-summary" | "openretire.plan-summary"
    )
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
/// took a field the relay lacks marks the record dirty, so the next push sends it. A candidate that is not a
/// `sync.*` record moves the device's point to its seq. It returns the verdict, and the record's key when
/// applying changed it. A failure leaves the state as it was.
pub(super) fn apply(
    state: &mut EngineState,
    candidate: &Candidate,
    now_ms: u64,
) -> (Output, Option<RecordKey>) {
    match merged(state, candidate, now_ms) {
        Ok((record, clock)) => {
            let key = RecordKey::of(&record);
            let before = state.record(&key.record_type, &key.id).cloned();
            let relay_holds_it = record.fields == candidate.record.fields;
            let changed_fields = before.as_ref() != Some(&record);
            let moves_origin = changed_fields
                || (matches!(candidate.cause, Some(Cause::Entry(_)))
                    && cause_of(state, candidate).is_some());
            state.put_record(record.clone());
            if moves_origin && let Some(head_n) = candidate.head_n {
                state.origins.insert(
                    key.clone(),
                    RecordOrigin {
                        author: candidate.author.clone(),
                        head_n,
                    },
                );
            }
            state.clock = clock;
            if relay_holds_it {
                state.dirty.remove(&key);
                state.push_marks.remove(&key);
            } else {
                mark_dirty(state, key.clone());
            }
            if !is_sync(&key.record_type) {
                state.point = state.point.max(candidate.seq);
                // An open sync that aborts puts the point back to the value it had when the sync began (`abort_too_large`).
                // A change at or below the sync's cursor is not pulled again after that rewind, so its point must
                // survive it: the journalled value moves with it (an approve or recheck inside an open sync).
                if let (Some(from), Some(journal)) = (state.sync_from, state.sync_point.as_mut())
                    && candidate.seq <= from
                {
                    *journal = (*journal).max(candidate.seq);
                }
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
pub(super) fn applied_records(state: &EngineState, changed: &[RecordKey]) -> Vec<RecordWire> {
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
