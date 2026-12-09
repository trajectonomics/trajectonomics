//! The pure re-sign checks (ADR 0004, decision 3; cli ADR 0095, section 10, D2/D4/D5): which scanned
//! changes an entry makes this device re-sign, whether each may be vouched for, and how a vouched-for
//! change is re-encrypted and signed under the current epoch with the entry as its cause. No I/O: the
//! adapter scans and pushes, this module decides and seals. Time and randomness come in through
//! [`Env`](crate::sync::engine::Env), as everywhere in the engine.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use super::sync_failure;
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::bytes::{from_hex, to_hex};
use crate::sync::core::change::{Cause, ChangeFields, sign_change, verify_change};
use crate::sync::core::clock::is_clock;
use crate::sync::core::jcs::{JsonObject, JsonValue, canonicalize, object};
use crate::sync::core::log_replay::{ReplayOptions, apply_entry, replay_log};
use crate::sync::core::log_resign::resign_targets;
use crate::sync::core::log_shape::entry_shape;
use crate::sync::core::log_state::member_of;
use crate::sync::core::merge::{FieldValue, RecordState, checked_fields};
use crate::sync::core::record::{DecryptInput, RecordInput, decrypt_record, encrypt_record};
use crate::sync::core::record_plaintext::RecordPlaintext;
use crate::sync::core::wire_pull_response::PulledChange;
use crate::sync::engine::Env;
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::keyring::Keyring;
use crate::sync::engine::state::EngineState;

/// One loading of a space for a re-sign under entry `n`: the members whose changes it vouches for, and
/// each target's Ed25519 key as it stood before that entry.
#[derive(Clone, Debug, PartialEq)]
pub struct Round {
    /// The entry the re-sign is made under.
    pub n: i64,
    /// The members whose records must be re-signed after entry `n`, each once, in UTF-8 order.
    pub targets: Vec<String>,
    /// Each target's Ed25519 public key in the last replayed prefix state that listed it, by account id.
    pub former_keys: BTreeMap<String, Vec<u8>>,
}

/// The round entry `n` of `state`'s log makes: its re-sign targets (the replay of the prefix before it,
/// with the entry applied to that state) and their former keys. A log with no entry `n` (or an entry of
/// the wrong shape or number) is `entry-missing`.
pub fn round_of(state: &EngineState, n: i64) -> Result<Round, &'static str> {
    if n < 0 {
        return Err("entry-missing");
    }
    let index = usize::try_from(n).map_err(|_| "entry-missing")?;
    let raw = state.log.get(index).ok_or("entry-missing")?;
    let entry = entry_shape(raw).ok_or("entry-missing")?;
    if entry.n != n {
        return Err("entry-missing");
    }
    let prefix = &state.log[..index];
    let before = replay_log(
        prefix,
        &ReplayOptions {
            space_id: state.space_id.clone(),
            remembered: None,
        },
    )
    .map_err(|_| "entry-missing")?;
    let targets = resign_targets(&before, &entry);
    let former = former_keys(prefix, &state.space_id, &targets);
    Ok(Round {
        n,
        targets,
        former_keys: former,
    })
}

/// Each target's Ed25519 key in the latest state of `entries` that lists it: the entries are applied one
/// at a time and the members recorded after each, so a leaver (gone from the state an epoch-starting
/// entry leaves) keeps the key the state before it listed. The walk stops at the first entry that does
/// not apply, keeping what was recorded so far.
pub fn former_keys(
    entries: &[JsonValue],
    space_id: &str,
    targets: &[String],
) -> BTreeMap<String, Vec<u8>> {
    let mut keys: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let mut state: Option<crate::sync::core::log_state::LogState> = None;
    for raw in entries {
        match apply_entry(state.as_ref(), raw, space_id) {
            Ok(next) => {
                state = Some(next);
                let current = state.as_ref().expect("the state just applied");
                for target in targets {
                    if let Some(member) = member_of(current, target)
                        && let Ok(bytes) = from_hex(&member.public_keys.ed25519)
                    {
                        keys.insert(target.clone(), bytes);
                    }
                }
            }
            Err(_) => break,
        }
    }
    keys
}

/// The scanned changes a re-sign vouches for (D2): a target author's changes at or before `cutoff`, in
/// `seq` order.
pub fn select(changes: &[PulledChange], targets: &[String], cutoff: i64) -> Vec<PulledChange> {
    let wanted: BTreeSet<&str> = targets.iter().map(String::as_str).collect();
    let mut picked: Vec<PulledChange> = changes
        .iter()
        .filter(|change| wanted.contains(change.author.as_str()) && change.seq <= cutoff)
        .cloned()
        .collect();
    picked.sort_by_key(|change| change.seq);
    picked
}

/// The `seq`s this device holds pending in `state`: held, quarantined, waiting and open-sync pending
/// changes. A scanned change at one of these seqs is skipped, never vouched for (D4).
pub fn pending_seqs(state: &EngineState) -> BTreeSet<i64> {
    state
        .held
        .iter()
        .copied()
        .chain(state.quarantined.iter().copied())
        .chain(state.waiting.iter().map(|item| item.seq))
        .chain(state.pending.iter().map(|candidate| candidate.seq))
        .collect()
}

/// How one scanned change falls for a re-sign (D4).
#[derive(Clone, Debug, PartialEq)]
pub enum Verdict {
    /// It checks out, with its decrypted plaintext, ready to seal.
    Ready(RecordPlaintext),
    /// This device holds its `seq` pending: skipped and counted, never vouched for.
    Skipped,
    /// Anything else that fails: counted unreadable, and the re-sign goes on without it.
    Unreadable,
}

/// Checks one scanned change exactly as this device checks any change (D4), in this order: its log head
/// must be a known head older than entry `round.n`; its `seq` must not be held here; its signature must
/// verify under its author's former key (the last one listed before that entry); and it must decrypt
/// under its epoch's keys to fields that check. The first failure decides.
pub fn classify(
    state: &EngineState,
    keyring: &Keyring,
    round: &Round,
    change: &PulledChange,
) -> Verdict {
    let head = to_hex(&change.log_head);
    let Some(index) = state.known_heads.iter().position(|known| known == &head) else {
        return Verdict::Unreadable;
    };
    if (index as i64) >= round.n {
        return Verdict::Unreadable;
    }
    if pending_seqs(state).contains(&change.seq) {
        return Verdict::Skipped;
    }
    let Some(public_key) = round.former_keys.get(&change.author) else {
        return Verdict::Unreadable;
    };
    let space = state.space_bytes();
    let verified = verify_change(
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
    .unwrap_or(false);
    if !verified {
        return Verdict::Unreadable;
    }
    let Some(keys) = keyring.epoch(change.epoch) else {
        return Verdict::Unreadable;
    };
    let plaintext = match decrypt_record(&DecryptInput {
        space_key: &keys.space_key,
        index_key: &keys.index_key,
        space_id: &space,
        epoch: change.epoch,
        blind_id: &change.blind_id,
        ciphertext: &change.ciphertext,
    }) {
        Ok(plaintext) => plaintext,
        Err(_) => return Verdict::Unreadable,
    };
    let Some(fields) = record_fields(&plaintext.fields) else {
        return Verdict::Unreadable;
    };
    let record = RecordState {
        record_type: plaintext.r#type.clone(),
        id: plaintext.id.clone(),
        fields,
    };
    if checked_fields(&record).is_err() {
        return Verdict::Unreadable;
    }
    Verdict::Ready(plaintext)
}

/// A plaintext's fields as a record holds them: each a `[value, clock]` pair whose clock is in the
/// clock format, or `None` for any other field.
fn record_fields(fields: &JsonObject) -> Option<BTreeMap<String, FieldValue>> {
    let mut out = BTreeMap::new();
    for (name, value) in fields {
        let JsonValue::Array(pair) = value else {
            return None;
        };
        let [item, JsonValue::Str(clock)] = pair.as_slice() else {
            return None;
        };
        if !is_clock(clock) {
            return None;
        }
        out.insert(name.clone(), (item.clone(), clock.clone()));
    }
    Some(out)
}

/// One ready change re-encrypted and signed (D5): its blind id in hex, its ciphertext's length (what
/// batching counts bytes by), and the push change as its JSON (`{changes: [json]}` is the wire body).
#[derive(Clone, Debug, PartialEq)]
pub struct SealedChange {
    pub blind: String,
    pub ciphertext_len: usize,
    pub json: Value,
}

/// Re-encrypts each ready change as it is (type, id, fields with their clocks and device unchanged)
/// under the current epoch, signed at the current head with `cause` entry `n` and `base_seq` the
/// scanned `seq`, for the scanned `change`s it is paired with. A change whose re-encryption reproduces
/// a different blind id is not sealed: it is counted in the returned unreadable count. With no keys
/// for the current epoch this is `missing-epoch-key`; a sealed change that does not decrypt back to
/// the same canonical plaintext is `self-check-failed`.
pub fn seal(
    state: &EngineState,
    keyring: &Keyring,
    ready: &[(PulledChange, RecordPlaintext)],
    n: i64,
    env: &mut Env<'_>,
) -> Result<(Vec<SealedChange>, usize), &'static str> {
    let epoch = state.log_state.epoch;
    let keys = keyring.epoch(epoch).ok_or("missing-epoch-key")?;
    let seed = keyring.signing_seed().ok_or("not-set-up")?.to_vec();
    let head = from_hex(&state.log_state.head).map_err(|error| sync_failure(error).code)?;
    let space = state.space_bytes();
    let mut sealed: Vec<SealedChange> = Vec::with_capacity(ready.len());
    let mut unreadable = 0usize;
    for (change, plain) in ready {
        let encrypted = encrypt_record(
            &RecordInput {
                space_key: &keys.space_key,
                index_key: &keys.index_key,
                space_id: &space,
                epoch,
                record_type: &plain.r#type,
                id: &plain.id,
                fields: &plain.fields,
                device: &plain.device,
            },
            &mut *env.random,
        )
        .map_err(|error| sync_failure(error).code)?;
        if encrypted.blind_id != change.blind_id {
            unreadable += 1;
            continue;
        }
        let signature = sign_change(
            &seed,
            &ChangeFields {
                space_id: &space,
                author: &state.me,
                epoch,
                log_head: &head,
                blind_id: &encrypted.blind_id,
                ciphertext: &encrypted.ciphertext,
                cause: Some(Cause::Entry(n)),
            },
        )
        .map_err(|error| sync_failure(error).code)?;
        if !self_check(
            &space,
            epoch,
            keys,
            &encrypted.blind_id,
            &encrypted.ciphertext,
            plain,
        ) {
            return Err("self-check-failed");
        }
        let pushed = object(vec![
            (
                "blind_id",
                JsonValue::Str(to_base64url(&encrypted.blind_id)),
            ),
            ("base_seq", JsonValue::Int(change.seq)),
            ("epoch", JsonValue::Int(epoch)),
            ("log_head", JsonValue::Str(to_base64url(&head))),
            (
                "ciphertext",
                JsonValue::Str(to_base64url(&encrypted.ciphertext)),
            ),
            ("signature", JsonValue::Str(to_base64url(&signature))),
            ("cause", JsonValue::Int(n)),
        ]);
        sealed.push(SealedChange {
            blind: to_hex(&encrypted.blind_id),
            ciphertext_len: encrypted.ciphertext.len(),
            json: to_serde(&pushed),
        });
    }
    Ok((sealed, unreadable))
}

/// True when `ciphertext` under `epoch` decrypts back to `plain`, canonically (the self-check a push
/// runs, D5): any failure is a mismatch.
fn self_check(
    space: &[u8],
    epoch: i64,
    keys: &crate::sync::engine::keyring::EpochKeys,
    blind: &[u8],
    ciphertext: &[u8],
    plain: &RecordPlaintext,
) -> bool {
    let Ok(opened) = decrypt_record(&DecryptInput {
        space_key: &keys.space_key,
        index_key: &keys.index_key,
        space_id: space,
        epoch,
        blind_id: blind,
        ciphertext,
    }) else {
        return false;
    };
    match (
        canonicalize(&opened.to_json()),
        canonicalize(&plain.to_json()),
    ) {
        (Ok(opened), Ok(expected)) => opened == expected,
        _ => false,
    }
}

/// Splits sealed changes into batches in the order sealed, at the count and ciphertext-byte limits a
/// push carries (`WIRE_LIMITS.push_changes` / `push_bytes`): a batch grows until the next change would
/// pass either limit, and a single change over the byte limit goes alone.
pub fn batches(
    sealed: Vec<SealedChange>,
    push_changes: usize,
    push_bytes: usize,
) -> Vec<Vec<SealedChange>> {
    let mut out: Vec<Vec<SealedChange>> = Vec::new();
    let mut batch: Vec<SealedChange> = Vec::new();
    let mut bytes = 0usize;
    for item in sealed {
        let size = item.ciphertext_len;
        if !batch.is_empty() && (batch.len() >= push_changes || bytes + size > push_bytes) {
            out.push(std::mem::take(&mut batch));
            bytes = 0;
        }
        bytes += size;
        batch.push(item);
    }
    if !batch.is_empty() {
        out.push(batch);
    }
    out
}
