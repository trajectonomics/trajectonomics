//! The push side (OpenJot ADR 0024, decision 6; root ADR 0002, decision 3; root ADR 0008, decision 6; ADR
//! 0095 §§8 and 9). `prepare` builds at most one batch of the records that need pushing: each is encrypted
//! under the newest epoch with a fresh nonce, decrypted once and compared with its plaintext, and signed at
//! the current log head. A batch holds at most the wire limits' changes and bytes, and a record over the
//! per-change limit is left out and reported. `accepted` and `stale` take the relay's answer to a batch.

use std::collections::BTreeSet;

use serde_json::json;

use super::keyring::{EpochKeys, Keyring};
use super::pull::too_deep;
use super::state::{EngineState, InFlight, RecordKey};
use super::steps::drop_quarantined_below;
use super::{Env, Output, Request};
use crate::sync::core::base64url::{from_base64url, to_base64url};
use crate::sync::core::bytes::{Random, from_hex, to_hex};
use crate::sync::core::change::{Cause, ChangeFields, sign_change};
use crate::sync::core::errors::SyncError;
use crate::sync::core::jcs::{JsonObject, JsonValue, MAX_SAFE_INTEGER, canonicalize, object};
use crate::sync::core::merge::RecordState;
use crate::sync::core::record::{
    DecryptInput, EncryptedRecord, RecordInput, blind_id, decrypt_record,
};
use crate::sync::core::wire_limits::WIRE_LIMITS;

/// The encryption a push uses. The real one is `encrypt_record`. A test passes its own to check that a bad
/// one is caught, as the CLI's `prepare(…, encrypt)` does.
pub(super) type Encrypt =
    dyn Fn(&RecordInput<'_>, &mut dyn Random) -> Result<EncryptedRecord, SyncError>;

/// One record of a batch, sealed: its key and the version of its dirty mark, its blind id, its ciphertext
/// and the record it came from.
struct Sealed {
    key: RecordKey,
    version: u64,
    blind: Vec<u8>,
    ciphertext: Vec<u8>,
    record: RecordState,
}

/// Builds the push of the dirty records, in type and id order, as one batch. A record that is held, quarantined
/// or pending in an open sync waits, and so does one whose blind id a waiting change holds, and any record the
/// device cannot send under the wire limits. A record that fails to encrypt stays dirty, the batch goes on without
/// it, and the first such failure is reported once. The batch stops at the relay's count or byte limit, and the
/// rest waits for the next prepare. A failed self-check sends nothing. The batch is kept as `in_flight` until the
/// relay answers, so a prepare while one is in flight changes nothing. With nothing to send, it outputs nothing.
pub(super) fn prepare(
    state: &mut EngineState,
    keys: &Keyring,
    env: &mut Env<'_>,
    encrypt: &Encrypt,
) -> Vec<Output> {
    if !state.in_flight.is_empty() {
        return vec![Output::problem("push-in-flight")];
    }
    let (Some(device), Some(seed)) = (state.device_id.clone(), keys.signing_seed()) else {
        return vec![Output::problem("not-set-up")];
    };
    // The newest epoch the device holds keys for. It must be the log's current epoch: a push under an older
    // one is refused by the relay, so the device asks for the keys it lacks instead.
    let Some(epoch) = keys.epochs().last().copied() else {
        return vec![Output::problem("no-epoch-key")];
    };
    if epoch != state.log_state.epoch {
        return vec![Output::problem("no-epoch-key")];
    }
    let Some(epoch_keys) = keys.epoch(epoch) else {
        return vec![Output::problem("no-epoch-key")];
    };
    let Ok(head) = from_hex(&state.log_state.head) else {
        return vec![Output::problem("invalid-input")];
    };
    let space = state.space_bytes();
    let held: BTreeSet<RecordKey> = state
        .held_changes
        .iter()
        .map(|candidate| RecordKey::of(&candidate.record))
        .collect();
    let quarantined: BTreeSet<RecordKey> = state
        .quarantined_changes
        .iter()
        .map(|candidate| RecordKey::of(&candidate.record))
        .collect();
    let pending: BTreeSet<RecordKey> = state
        .pending
        .iter()
        .map(|candidate| RecordKey::of(&candidate.record))
        .collect();
    let dirty: Vec<(RecordKey, u64)> = state
        .dirty
        .iter()
        .map(|(key, version)| (key.clone(), *version))
        .collect();

    let waiting: BTreeSet<String> = state
        .waiting
        .iter()
        .map(|item| item.blind.clone())
        .collect();
    let mut batch: Vec<Sealed> = Vec::new();
    let mut bytes = 0usize;
    let mut too_large = false;
    let mut encrypt_failure: Option<String> = None;
    for (key, version) in dirty {
        if held.contains(&key) || quarantined.contains(&key) || pending.contains(&key) {
            continue;
        }
        let Some(record) = state.record(&key.record_type, &key.id).cloned() else {
            continue;
        };
        let fields = fields_json(&record);
        let encrypted = match encrypt(
            &RecordInput {
                space_key: epoch_keys.space_key.as_slice(),
                index_key: epoch_keys.index_key.as_slice(),
                space_id: &space,
                epoch,
                record_type: &key.record_type,
                id: &key.id,
                fields: &fields,
                device: &device,
            },
            &mut *env.random,
        ) {
            Ok(encrypted) => encrypted,
            // The record stays dirty, and the batch goes on without it (rule 4d).
            Err(error) => {
                if encrypt_failure.is_none() {
                    encrypt_failure = Some(error.code.as_str().to_string());
                }
                continue;
            }
        };
        if waiting.contains(&to_hex(&encrypted.blind_id)) {
            continue;
        }
        let size = encrypted.ciphertext.len();
        if size > WIRE_LIMITS.ciphertext_bytes {
            too_large = true;
            continue;
        }
        if batch.len() >= WIRE_LIMITS.push_changes || bytes + size > WIRE_LIMITS.push_bytes {
            break;
        }
        let sealed = Sealed {
            key,
            version,
            blind: encrypted.blind_id,
            ciphertext: encrypted.ciphertext,
            record,
        };
        if !self_check(&space, epoch, epoch_keys, &sealed) {
            return vec![Output::problem("self-check-failed")];
        }
        bytes += size;
        batch.push(sealed);
    }

    let mut outputs = Vec::with_capacity(3);
    if too_large {
        outputs.push(Output::problem("too-large"));
    }
    if let Some(code) = &encrypt_failure {
        outputs.push(Output::problem(code));
    }
    if batch.is_empty() {
        return outputs;
    }
    let mut changes = Vec::with_capacity(batch.len());
    let mut in_flight = Vec::with_capacity(batch.len());
    let administers = state.is_administrator();
    for sealed in &batch {
        // A push marked as a restore (by a deny) carries `cause: "restore"` only while this account is an owner or
        // admin at the log's head, and it is based on the mark's seq when the mark gives one (ADR 0002, decision 4).
        let mark = state.push_marks.get(&sealed.key);
        let restore = administers && mark.is_some_and(|mark| mark.restore);
        let signature = match sign_change(
            seed,
            &ChangeFields {
                space_id: &space,
                author: &state.me,
                epoch,
                log_head: &head,
                blind_id: &sealed.blind,
                ciphertext: &sealed.ciphertext,
                cause: restore.then_some(Cause::Restore),
            },
        ) {
            Ok(signature) => signature,
            Err(error) => return vec![Output::problem(error.code.as_str())],
        };
        let base_seq = mark
            .and_then(|mark| mark.base_seq)
            .unwrap_or_else(|| state.seqs.get(&to_hex(&sealed.blind)).copied().unwrap_or(0));
        let mut change = json!({
            "blind_id": to_base64url(&sealed.blind),
            "base_seq": base_seq,
            "epoch": epoch,
            "log_head": to_base64url(&head),
            "ciphertext": to_base64url(&sealed.ciphertext),
            "signature": to_base64url(&signature),
        });
        if restore {
            change["cause"] = json!("restore");
        }
        changes.push(change);
        in_flight.push(InFlight {
            blind_id: to_hex(&sealed.blind),
            key: sealed.key.clone(),
            version: sealed.version,
        });
    }
    state.in_flight = in_flight;
    outputs.push(Output::request(Request::Push {
        body: json!({ "changes": changes }),
    }));
    outputs
}

/// The relay took the batch, one seq for each change, in order. Each record's seq becomes the base of its next
/// push, but a seq only moves forward, so a reply that arrives after a pull which saw a later version keeps that
/// one. A record still at the version it was sealed at is clean; one edited since stays dirty. A quarantined change
/// for a record just pushed, and a waiting change for a blind id just pushed, are superseded at the relay by the
/// seq it gave, so they are dropped when their seq is below it. A reply that does not match the batch changes no
/// record: it keeps every mark, and the next prepare sends them again. When a dirty record is left that a push can
/// send, the answer asks for one.
pub(super) fn accepted(state: &mut EngineState, keys: &Keyring, seqs: &[i64]) -> Vec<Output> {
    let batch = std::mem::take(&mut state.in_flight);
    let valid = seqs.iter().all(|seq| (0..=MAX_SAFE_INTEGER).contains(seq));
    if batch.len() != seqs.len() || !valid {
        return vec![Output::problem("push-reply-mismatch")];
    }
    state.clean_since_push = false;
    for (item, seq) in batch.iter().zip(seqs) {
        let known = state.seqs.entry(item.blind_id.clone()).or_insert(0);
        *known = (*known).max(*seq);
        if state.dirty.get(&item.key) == Some(&item.version) {
            state.dirty.remove(&item.key);
            state.push_marks.remove(&item.key);
        }
        drop_quarantined_below(state, &item.key, *seq);
        state
            .waiting
            .retain(|waiting| waiting.blind != item.blind_id || waiting.seq >= *seq);
    }
    if push_ready(state, keys) {
        vec![Output::request(Request::PushReady)]
    } else {
        Vec::new()
    }
}

/// True when a dirty record is left that a push can send: one that is not held, quarantined or pending in an open
/// sync, and whose blind id no waiting change holds. The blind id is taken under the log's current epoch, the one a
/// push is sealed under. Without that epoch's keys nothing can be waiting for a push, so only the first test applies.
fn push_ready(state: &EngineState, keys: &Keyring) -> bool {
    let epoch = keys.epoch(state.log_state.epoch);
    state.dirty.keys().any(|key| {
        let blocked = state
            .held_changes
            .iter()
            .chain(&state.quarantined_changes)
            .chain(&state.pending)
            .any(|candidate| RecordKey::of(&candidate.record) == *key);
        let waiting = epoch.is_some_and(|epoch| {
            blind_id(&epoch.index_key, &key.record_type, &key.id).is_ok_and(|blind| {
                state
                    .waiting
                    .iter()
                    .any(|item| item.blind == to_hex(&blind))
            })
        });
        !blocked && !waiting
    })
}

/// The adapter's push failed in transport. The batch is dropped and every dirty mark stays, so the next prepare sends
/// those records again. Nothing is output.
pub(super) fn abort(state: &mut EngineState) -> Vec<Output> {
    state.in_flight.clear();
    Vec::new()
}

/// The checks a record's plaintext must pass before it may become dirty, run without keys: the record type has no NUL
/// byte, no value nests deeper than a pull accepts, and the fields canonicalise, which `encrypt_record` requires
/// whatever the keys are. The problem is the code the failing check gives. `local-records` and `edit` refuse a record
/// that fails, so a push never meets one (rule 4c).
pub(super) fn encodable(record: &RecordState) -> Result<(), String> {
    if record.record_type.contains('\u{0}')
        || record.fields.values().any(|(value, _)| too_deep(value))
    {
        return Err("invalid-input".to_string());
    }
    canonicalize(&JsonValue::Object(fields_json(record)))
        .map(|_| ())
        .map_err(|error| error.code.as_str().to_string())
}

/// The relay refused the batch as stale (`409`). Every record of the batch stays dirty, and a pull follows so
/// that the next push is based on the seqs the relay holds now. A stale id that is not in the batch is a reply
/// that does not match, and says so.
pub(super) fn stale(state: &mut EngineState, stale: &[String]) -> Vec<Output> {
    let batch = std::mem::take(&mut state.in_flight);
    let consistent = stale.iter().all(|text| {
        from_base64url(text).is_some_and(|bytes| {
            let blind = to_hex(&bytes);
            batch.iter().any(|item| item.blind_id == blind)
        })
    });
    // A push mark's base seq was the seq the batch was sent with, which the relay has now refused: the next push
    // takes the seq the pull brings. The restore flag stays.
    for item in &batch {
        if let Some(mark) = state.push_marks.get_mut(&item.key) {
            mark.base_seq = None;
        }
    }
    let mut outputs = Vec::with_capacity(2);
    if !consistent {
        outputs.push(Output::problem("push-reply-mismatch"));
    }
    outputs.push(Output::request(Request::Pull {
        cursor: state.highest_seq,
    }));
    outputs
}

/// A record's plaintext fields: each name with its `[value, clock]` pair, as the record is encrypted.
fn fields_json(record: &RecordState) -> JsonObject {
    record
        .fields
        .iter()
        .map(|(name, (value, clock))| {
            (
                name.clone(),
                JsonValue::Array(vec![value.clone(), JsonValue::Str(clock.clone())]),
            )
        })
        .collect()
}

/// Decrypts a sealed record once and compares it, canonically, with the record it came from (root ADR 0008,
/// decision 6). Any failure is a mismatch.
fn self_check(space: &[u8], epoch: i64, keys: &EpochKeys, sealed: &Sealed) -> bool {
    let Ok(plain) = decrypt_record(&DecryptInput {
        space_key: keys.space_key.as_slice(),
        index_key: keys.index_key.as_slice(),
        space_id: space,
        epoch,
        blind_id: &sealed.blind,
        ciphertext: &sealed.ciphertext,
    }) else {
        return false;
    };
    let sent = record_json(
        &sealed.record.record_type,
        &sealed.record.id,
        JsonValue::Object(fields_json(&sealed.record)),
    );
    let got = record_json(&plain.r#type, &plain.id, JsonValue::Object(plain.fields));
    match (canonicalize(&sent), canonicalize(&got)) {
        (Ok(sent), Ok(got)) => sent == got,
        _ => false,
    }
}

fn record_json(record_type: &str, id: &str, fields: JsonValue) -> JsonValue {
    object(vec![
        ("type", JsonValue::Str(record_type.to_string())),
        ("id", JsonValue::Str(id.to_string())),
        ("fields", fields),
    ])
}
