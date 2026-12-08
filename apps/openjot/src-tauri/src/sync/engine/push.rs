//! The push side (OpenJot ADR 0024, decision 6; root ADR 0002, decision 3; root ADR 0008, decision 6; ADR
//! 0095 §§8 and 9). `prepare` builds at most one batch of the records that need pushing: each is encrypted
//! under the newest epoch with a fresh nonce, decrypted once and compared with its plaintext, and signed at
//! the current log head. A batch holds at most the wire limits' changes and bytes, and a record over the
//! per-change limit is left out and reported. `accepted` and `stale` take the relay's answer to a batch.

use std::collections::BTreeSet;

use serde_json::json;

use super::keyring::{EpochKeys, Keyring};
use super::state::{EngineState, InFlight, RecordKey};
use super::steps::drop_quarantined;
use super::{Env, Output, Request};
use crate::sync::core::base64url::{from_base64url, to_base64url};
use crate::sync::core::bytes::{Random, from_hex, to_hex};
use crate::sync::core::change::{ChangeFields, sign_change};
use crate::sync::core::errors::SyncError;
use crate::sync::core::jcs::{JsonObject, JsonValue, MAX_SAFE_INTEGER, canonicalize, object};
use crate::sync::core::merge::RecordState;
use crate::sync::core::record::{DecryptInput, EncryptedRecord, RecordInput, decrypt_record};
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
/// or pending in an open sync waits, and so does any record the device cannot send under the wire limits. The
/// batch stops at the relay's count or byte limit, and the rest waits for the next prepare. A failed self-check
/// sends nothing. The batch is kept as `in_flight` until the relay answers. With nothing to send, it outputs
/// nothing.
pub(super) fn prepare(
    state: &mut EngineState,
    keys: &Keyring,
    env: &mut Env<'_>,
    encrypt: &Encrypt,
) -> Vec<Output> {
    state.in_flight.clear();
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

    let mut batch: Vec<Sealed> = Vec::new();
    let mut bytes = 0usize;
    let mut too_large = false;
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
            Err(error) => return vec![Output::problem(error.code.as_str())],
        };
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

    if batch.is_empty() {
        return if too_large {
            vec![Output::problem("too-large")]
        } else {
            Vec::new()
        };
    }
    let mut changes = Vec::with_capacity(batch.len());
    let mut in_flight = Vec::with_capacity(batch.len());
    for sealed in &batch {
        let signature = match sign_change(
            seed,
            &ChangeFields {
                space_id: &space,
                author: &state.me,
                epoch,
                log_head: &head,
                blind_id: &sealed.blind,
                ciphertext: &sealed.ciphertext,
                cause: None,
            },
        ) {
            Ok(signature) => signature,
            Err(error) => return vec![Output::problem(error.code.as_str())],
        };
        let base_seq = state.seqs.get(&to_hex(&sealed.blind)).copied().unwrap_or(0);
        changes.push(json!({
            "blind_id": to_base64url(&sealed.blind),
            "base_seq": base_seq,
            "epoch": epoch,
            "log_head": to_base64url(&head),
            "ciphertext": to_base64url(&sealed.ciphertext),
            "signature": to_base64url(&signature),
        }));
        in_flight.push(InFlight {
            blind_id: to_hex(&sealed.blind),
            key: sealed.key.clone(),
            version: sealed.version,
        });
    }
    state.in_flight = in_flight;
    let mut outputs = Vec::with_capacity(2);
    if too_large {
        outputs.push(Output::problem("too-large"));
    }
    outputs.push(Output::request(Request::Push {
        body: json!({ "changes": changes }),
    }));
    outputs
}

/// The relay took the batch, one seq for each change, in order. Each record's seq becomes the base of its next
/// push. A record still at the version it was sealed at is clean; one edited since stays dirty. A quarantined
/// change for a record just pushed is superseded at the relay, so it is dropped. A reply that does not match
/// the batch changes no record: it keeps every mark, and the next prepare sends them again.
pub(super) fn accepted(state: &mut EngineState, seqs: &[i64]) -> Vec<Output> {
    let batch = std::mem::take(&mut state.in_flight);
    let valid = seqs.iter().all(|seq| (0..=MAX_SAFE_INTEGER).contains(seq));
    if batch.len() != seqs.len() || !valid {
        return vec![Output::problem("push-reply-mismatch")];
    }
    for (item, seq) in batch.iter().zip(seqs) {
        state.seqs.insert(item.blind_id.clone(), *seq);
        if state.dirty.get(&item.key) == Some(&item.version) {
            state.dirty.remove(&item.key);
        }
    }
    for item in &batch {
        drop_quarantined(state, &item.key);
    }
    Vec::new()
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
