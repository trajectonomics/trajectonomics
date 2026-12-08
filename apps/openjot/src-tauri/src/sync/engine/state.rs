//! What a device keeps between steps (ported from `scenario-state.ts`'s `Device`, without its keys;
//! OpenJot ADR 0024, decision 1). It holds no secret: the keys are in `keyring.rs`, which has no serde
//! form, so a state's JSON can never carry one. The push side adds what a device must remember to send
//! its records and to settle the relay's answers: the relay's seq for each blind id, the records that
//! need pushing, the batch in flight, and the envelopes of this account and of the entries it wrote.
//!
//! The JSON form is [`EngineStateWire`]. Loading one goes through [`EngineState::from_parts`], which
//! replays the log from the head the device remembers, as `adoptLog` does, and derives the rest: the
//! replayed log state is rebuilt on load and never serialised. The known heads are the hashes of the
//! log's entries, and a stored list that disagrees with them is refused.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::convert::to_serde;
use crate::sync::core::base64url::{from_base64url, to_base64url};
use crate::sync::core::bytes::{from_hex, to_hex};
use crate::sync::core::clock::is_clock;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_entry::entry_hash;
use crate::sync::core::log_envelopes::{Envelope, SEALED_BYTES};
use crate::sync::core::log_replay::{Remembered, ReplayOptions, replay_log};
use crate::sync::core::log_shape::entry_shape;
use crate::sync::core::log_state::LogState;
use crate::sync::core::merge::{RecordState, checked_fields};
use crate::sync::core::order::compare_utf8;
use crate::sync::core::record::SPACE_ID_BYTES;
use crate::sync::core::record_plaintext::from_serde;

/// The key an account's bundle must be trusted under, and the version the device has seen last.
#[derive(Clone, Debug, PartialEq)]
pub struct BundleState {
    pub account_id: String,
    pub trusted_signing_key: Vec<u8>,
    pub last_seen_version: i64,
}

/// How a pending change writes its record (`Kind` in `scenario-check.ts`).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ChangeKind {
    Create,
    Change,
    Delete,
}

impl ChangeKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Create => "create",
            Self::Change => "change",
            Self::Delete => "delete",
        }
    }
}

/// A change the open sync holds until its page with `more: false` settles it (`Candidate` in
/// `scenario-check.ts`). Its record is decrypted and checked. A held or quarantined change keeps
/// only its seq for now, as the reference device does; PR 4b keeps their records, so approve,
/// deny and the quarantine release have something to apply (OpenJot ADR 0024, decision 6).
#[derive(Clone, Debug, PartialEq)]
pub struct Candidate {
    pub seq: i64,
    pub author: String,
    pub kind: ChangeKind,
    pub record: RecordState,
}

/// A record's identity: its type and its id. Dirty records and the in-flight batch are keyed by it, and
/// the order is UTF-8, the order the push batch is built in.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct RecordKey {
    pub record_type: String,
    pub id: String,
}

impl RecordKey {
    pub fn new(record_type: &str, id: &str) -> Self {
        Self {
            record_type: record_type.to_string(),
            id: id.to_string(),
        }
    }

    pub fn of(record: &RecordState) -> Self {
        Self {
            record_type: record.record_type.clone(),
            id: record.id.clone(),
        }
    }
}

/// One record of the batch a push sent and waits on (`BatchItem` in the CLI's `types.ts`): its blind id in
/// hex, its key, and the version of its dirty mark when the batch was sealed. A push that is accepted clears
/// the mark only while it still has that version, so an edit made meanwhile stays dirty.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct InFlight {
    pub blind_id: String,
    pub key: RecordKey,
    pub version: u64,
}

/// A pulled change that may be behind this device: its epoch's envelope has not arrived, or its author is a member
/// whose log head this device does not hold yet (the CLI's `waits`). The change is refused, as it is for good, but its
/// record is not pushed until a newer change for the blind id supersedes this one or an accepted push does. `blind`
/// is the blind id in hex.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Waiting {
    pub seq: i64,
    pub blind: String,
}

/// Everything a state is made of, before it is checked by [`EngineState::from_parts`]. `Default` gives an
/// empty device, so a caller names only what it has.
#[derive(Clone, Debug, PartialEq, Default)]
pub struct StateParts {
    pub me: String,
    pub space_id: String,
    pub log: Vec<JsonValue>,
    /// The head the device remembers. `None` takes the log's own last entry, which is how a scenario's
    /// start is built, since `startDevice` replays its log without a remembered head.
    pub remembered: Option<Remembered>,
    pub records: Vec<RecordState>,
    pub clock: String,
    pub highest_seq: i64,
    pub first_pull: bool,
    pub bundle: Option<BundleState>,
    pub held: Vec<i64>,
    pub quarantined: Vec<i64>,
    pub pending: Vec<Candidate>,
    /// The held changes in full, so a push leaves their records alone until the person decides.
    pub held_changes: Vec<Candidate>,
    /// The quarantined changes in full, so a push leaves their records alone until they are released.
    pub quarantined_changes: Vec<Candidate>,
    /// The changes that may be behind this device. A record whose blind id one of them holds is not pushed.
    pub waiting: Vec<Waiting>,
    /// The relay's current seq for each blind id this device has seen (hex). A push's `base_seq` is this
    /// value, or 0 for a blind id it has not seen.
    pub seqs: BTreeMap<String, i64>,
    /// The records that need pushing, each with the version of its newest unpushed edit.
    pub dirty: BTreeMap<RecordKey, u64>,
    /// The last version a dirty mark was given. Every mark takes a new one, so no two marks share a version.
    pub dirty_versions: u64,
    /// The batch the last prepare sent, waiting for the relay's answer.
    pub in_flight: Vec<InFlight>,
    /// This account's sealed envelope for each epoch it holds, as unpadded base64url. It is not a secret.
    pub envelopes: BTreeMap<i64, String>,
    /// The envelopes that travelled with each log entry this device wrote, by entry number: it appends
    /// them again after a relay restore (root ADR 0002, decision 11).
    pub written_envelopes: BTreeMap<i64, Vec<Envelope>>,
    /// The device's id, which is the device part of its clock and goes into each record's plaintext.
    pub device_id: Option<String>,
}

/// The device's state. Its records are kept sorted by type, then id, in UTF-8 order, so a record's
/// position is found by binary search and the end state lists them in the order the vectors use.
#[derive(Clone, Debug, PartialEq)]
pub struct EngineState {
    pub me: String,
    pub space_id: String,
    /// The membership log the device has adopted, as the core reads it.
    pub log: Vec<JsonValue>,
    /// The log replayed: its members, commitments, head and entry count. Rebuilt on load.
    pub log_state: LogState,
    pub remembered: Remembered,
    pub known_heads: Vec<String>,
    pub records: Vec<RecordState>,
    pub clock: String,
    pub highest_seq: i64,
    pub first_pull: bool,
    pub bundle: Option<BundleState>,
    pub held: Vec<i64>,
    pub quarantined: Vec<i64>,
    pub pending: Vec<Candidate>,
    pub held_changes: Vec<Candidate>,
    pub quarantined_changes: Vec<Candidate>,
    pub waiting: Vec<Waiting>,
    pub seqs: BTreeMap<String, i64>,
    pub dirty: BTreeMap<RecordKey, u64>,
    pub dirty_versions: u64,
    pub in_flight: Vec<InFlight>,
    pub envelopes: BTreeMap<i64, String>,
    pub written_envelopes: BTreeMap<i64, Vec<Envelope>>,
    pub device_id: Option<String>,
}

impl EngineState {
    /// Checks the parts and builds the state. The log must replay, from the remembered head when there is
    /// one, and every record and candidate must have well-formed fields. An error is a broken state, never
    /// a relay's message: the engine refuses to run on it.
    pub fn from_parts(parts: StateParts) -> Result<Self, String> {
        let space = from_hex(&parts.space_id).map_err(|error| error.message)?;
        if space.len() != SPACE_ID_BYTES {
            return Err("the space id is 16 bytes of hex".to_string());
        }
        if !is_clock(&parts.clock) {
            return Err("the clock is not a clock".to_string());
        }
        if parts
            .bundle
            .as_ref()
            .is_some_and(|bundle| bundle.trusted_signing_key.len() != 32)
        {
            return Err("the trusted signing key is 32 bytes".to_string());
        }
        let options = ReplayOptions {
            space_id: parts.space_id.clone(),
            remembered: parts.remembered.clone(),
        };
        let log_state = replay_log(&parts.log, &options)
            .map_err(|failure| format!("the log does not replay: {}", failure.problem.as_str()))?;
        let replayed = Remembered {
            n: log_state.n as f64,
            head: log_state.head.clone(),
        };
        // The device remembers the head of the log it holds. An older head would let a later log
        // that forks after it be adopted instead of warned, so a state that claims one is refused.
        if parts.remembered.as_ref().is_some_and(|remembered| {
            remembered.n != replayed.n || remembered.head != replayed.head
        }) {
            return Err(
                "the remembered head is not the head of the log the state holds".to_string(),
            );
        }
        let remembered = replayed;
        let known_heads = heads_of(&parts.log)?;
        for candidate in parts
            .pending
            .iter()
            .chain(&parts.held_changes)
            .chain(&parts.quarantined_changes)
        {
            checked_fields(&candidate.record).map_err(|error| error.message)?;
        }
        if parts.seqs.keys().any(|blind| !is_blind_hex(blind)) {
            return Err("a blind id is 16 bytes of hex".to_string());
        }
        if parts
            .in_flight
            .iter()
            .any(|item| !is_blind_hex(&item.blind_id))
        {
            return Err("an in-flight blind id is 16 bytes of hex".to_string());
        }
        if parts.waiting.iter().any(|item| !is_blind_hex(&item.blind)) {
            return Err("a waiting blind id is 16 bytes of hex".to_string());
        }
        if parts
            .dirty
            .values()
            .any(|version| *version > parts.dirty_versions)
        {
            return Err("a dirty version is past the last one given".to_string());
        }
        for sealed in parts.envelopes.values() {
            sealed_of(sealed)?;
        }
        for envelope in parts.written_envelopes.values().flatten() {
            if envelope.sealed.len() != SEALED_BYTES {
                return Err("a written envelope is 113 bytes".to_string());
            }
        }
        if parts
            .device_id
            .as_deref()
            .is_some_and(|device| !is_device_hex(device))
        {
            return Err("the device id is 16 lowercase hex digits".to_string());
        }
        Ok(Self {
            me: parts.me,
            space_id: parts.space_id,
            log: parts.log,
            log_state,
            remembered,
            known_heads,
            records: sorted_records(parts.records)?,
            clock: parts.clock,
            highest_seq: parts.highest_seq,
            first_pull: parts.first_pull,
            bundle: parts.bundle,
            held: parts.held,
            quarantined: parts.quarantined,
            pending: parts.pending,
            held_changes: parts.held_changes,
            quarantined_changes: parts.quarantined_changes,
            waiting: parts.waiting,
            seqs: parts.seqs,
            dirty: parts.dirty,
            dirty_versions: parts.dirty_versions,
            in_flight: parts.in_flight,
            envelopes: parts.envelopes,
            written_envelopes: parts.written_envelopes,
            device_id: parts.device_id,
        })
    }

    /// The space id as bytes. A state checked by [`EngineState::from_parts`] always has 16.
    pub fn space_bytes(&self) -> Vec<u8> {
        from_hex(&self.space_id).unwrap_or_default()
    }

    /// The record `(record_type, id)`, when the device holds it.
    pub fn record(&self, record_type: &str, id: &str) -> Option<&RecordState> {
        self.position(record_type, id)
            .ok()
            .map(|at| &self.records[at])
    }

    /// Stores a record in its place, replacing the one it names.
    pub fn put_record(&mut self, record: RecordState) {
        match self.position(&record.record_type, &record.id) {
            Ok(at) => self.records[at] = record,
            Err(at) => self.records.insert(at, record),
        }
    }

    fn position(&self, record_type: &str, id: &str) -> Result<usize, usize> {
        self.records.binary_search_by(|held| {
            compare_utf8(&held.record_type, record_type).then_with(|| compare_utf8(&held.id, id))
        })
    }
}

/// The hashes of a log's entries, in order (`entries.map(headOf)`). An entry of the wrong shape is an
/// error here, since a replayed log has none.
pub fn heads_of(log: &[JsonValue]) -> Result<Vec<String>, String> {
    log.iter()
        .map(|raw| {
            let entry =
                entry_shape(raw).ok_or_else(|| "a log entry has the wrong shape".to_string())?;
            let hash = entry_hash(&entry).map_err(|error| error.message)?;
            Ok(to_hex(&hash))
        })
        .collect()
}

/// The records sorted by type, then id, with a duplicate refused: the reference device's map holds one
/// record per key, so two with the same key cannot start a state.
fn sorted_records(records: Vec<RecordState>) -> Result<Vec<RecordState>, String> {
    for record in &records {
        checked_fields(record).map_err(|error| error.message)?;
    }
    let mut sorted = records;
    sorted.sort_by(|a, b| {
        compare_utf8(&a.record_type, &b.record_type).then_with(|| compare_utf8(&a.id, &b.id))
    });
    if sorted
        .windows(2)
        .any(|pair| pair[0].record_type == pair[1].record_type && pair[0].id == pair[1].id)
    {
        return Err("a record appears twice".to_string());
    }
    Ok(sorted)
}

/// A blind id as hex: 16 bytes, in lowercase.
fn is_blind_hex(text: &str) -> bool {
    text.len() == 32 && is_lower_hex(text)
}

/// A device id as hex: 8 bytes, in lowercase.
fn is_device_hex(text: &str) -> bool {
    text.len() == 16 && is_lower_hex(text)
}

fn is_lower_hex(text: &str) -> bool {
    text.bytes()
        .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

/// The bytes of a sealed envelope held as base64url: exactly one envelope's length, or an error.
fn sealed_of(text: &str) -> Result<Vec<u8>, String> {
    from_base64url(text)
        .filter(|bytes| bytes.len() == SEALED_BYTES)
        .ok_or_else(|| "an envelope is 113 bytes of base64url".to_string())
}

// ---------------------------------------------------------------------------------------------
// The JSON form.
// ---------------------------------------------------------------------------------------------

/// A record as the JSON form writes it: `{type, id, fields}`, each field a `[value, clock]` pair.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecordWire {
    #[serde(rename = "type")]
    pub record_type: String,
    pub id: String,
    pub fields: BTreeMap<String, (Value, String)>,
}

impl RecordWire {
    pub fn of(record: &RecordState) -> Self {
        Self {
            record_type: record.record_type.clone(),
            id: record.id.clone(),
            fields: record
                .fields
                .iter()
                .map(|(name, (value, clock))| (name.clone(), (to_serde(value), clock.clone())))
                .collect(),
        }
    }

    pub fn into_record(self) -> RecordState {
        RecordState {
            record_type: self.record_type,
            id: self.id,
            fields: self
                .fields
                .into_iter()
                .map(|(name, (value, clock))| (name, (from_serde(&value), clock)))
                .collect(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CandidateWire {
    pub seq: i64,
    pub author: String,
    pub kind: ChangeKind,
    pub record: RecordWire,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BundleWire {
    pub account_id: String,
    pub trusted_signing_key: String,
    pub last_seen_version: i64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct RememberedWire {
    pub n: i64,
    pub head: String,
}

/// A dirty record: its key and the version of its newest unpushed edit.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DirtyWire {
    #[serde(rename = "type")]
    pub record_type: String,
    pub id: String,
    pub version: u64,
}

/// A record of the batch in flight: its blind id in hex, its key and its version.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InFlightWire {
    pub blind_id: String,
    #[serde(rename = "type")]
    pub record_type: String,
    pub id: String,
    pub version: u64,
}

/// This account's sealed envelope for one epoch, as base64url.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EpochEnvelopeWire {
    pub epoch: i64,
    pub sealed: String,
}

/// A key envelope as the relay names it: its recipient, its epoch and its sealed bytes in base64url.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EnvelopeWire {
    pub recipient: String,
    pub epoch: i64,
    pub sealed: String,
}

/// The envelopes one log entry this device wrote carried, by its entry number.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WrittenWire {
    pub n: i64,
    pub envelopes: Vec<EnvelopeWire>,
}

/// The state's JSON form, the one the harness reads and writes. It carries no key. `remembered` and
/// `knownHeads` may be left out on input: they are then the log's last entry and the hashes of its entries,
/// as a scenario's start has them, so a caller need not compute a hash to start a device. The push fields
/// are optional on input, so a scenario's start, which has none of them, still loads.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EngineStateWire {
    pub me: String,
    pub space_id: String,
    pub log: Vec<Value>,
    #[serde(default)]
    pub remembered: Option<RememberedWire>,
    #[serde(default)]
    pub known_heads: Option<Vec<String>>,
    pub records: Vec<RecordWire>,
    pub clock: String,
    pub highest_seq: i64,
    pub first_pull: bool,
    pub bundle: Option<BundleWire>,
    pub held: Vec<i64>,
    pub quarantined: Vec<i64>,
    pub pending: Vec<CandidateWire>,
    #[serde(default)]
    pub held_changes: Vec<CandidateWire>,
    #[serde(default)]
    pub quarantined_changes: Vec<CandidateWire>,
    /// The changes that may be behind the device. A state saved before they existed has none.
    #[serde(default)]
    pub waiting: Vec<Waiting>,
    #[serde(default)]
    pub seqs: BTreeMap<String, i64>,
    #[serde(default)]
    pub dirty: Vec<DirtyWire>,
    #[serde(default)]
    pub dirty_versions: u64,
    #[serde(default)]
    pub in_flight: Vec<InFlightWire>,
    #[serde(default)]
    pub envelopes: Vec<EpochEnvelopeWire>,
    #[serde(default)]
    pub written_envelopes: Vec<WrittenWire>,
    #[serde(default)]
    pub device_id: Option<String>,
}

impl From<EngineState> for EngineStateWire {
    fn from(state: EngineState) -> Self {
        Self {
            me: state.me,
            space_id: state.space_id,
            log: state.log.iter().map(to_serde).collect(),
            remembered: Some(RememberedWire {
                n: state.remembered.n as i64,
                head: state.remembered.head,
            }),
            known_heads: Some(state.known_heads),
            records: state.records.iter().map(RecordWire::of).collect(),
            clock: state.clock,
            highest_seq: state.highest_seq,
            first_pull: state.first_pull,
            bundle: state.bundle.map(|bundle| BundleWire {
                account_id: bundle.account_id,
                trusted_signing_key: to_hex(&bundle.trusted_signing_key),
                last_seen_version: bundle.last_seen_version,
            }),
            held: state.held,
            quarantined: state.quarantined,
            pending: state.pending.iter().map(CandidateWire::of).collect(),
            held_changes: state.held_changes.iter().map(CandidateWire::of).collect(),
            quarantined_changes: state
                .quarantined_changes
                .iter()
                .map(CandidateWire::of)
                .collect(),
            waiting: state.waiting,
            seqs: state.seqs,
            dirty: state
                .dirty
                .iter()
                .map(|(key, version)| DirtyWire {
                    record_type: key.record_type.clone(),
                    id: key.id.clone(),
                    version: *version,
                })
                .collect(),
            dirty_versions: state.dirty_versions,
            in_flight: state
                .in_flight
                .iter()
                .map(|item| InFlightWire {
                    blind_id: item.blind_id.clone(),
                    record_type: item.key.record_type.clone(),
                    id: item.key.id.clone(),
                    version: item.version,
                })
                .collect(),
            envelopes: state
                .envelopes
                .iter()
                .map(|(epoch, sealed)| EpochEnvelopeWire {
                    epoch: *epoch,
                    sealed: sealed.clone(),
                })
                .collect(),
            written_envelopes: state
                .written_envelopes
                .iter()
                .map(|(n, envelopes)| WrittenWire {
                    n: *n,
                    envelopes: envelopes.iter().map(envelope_wire).collect(),
                })
                .collect(),
            device_id: state.device_id,
        }
    }
}

impl TryFrom<EngineStateWire> for EngineState {
    type Error = String;

    fn try_from(wire: EngineStateWire) -> Result<Self, String> {
        let bundle = match wire.bundle {
            None => None,
            Some(bundle) => Some(BundleState {
                account_id: bundle.account_id,
                trusted_signing_key: from_hex(&bundle.trusted_signing_key)
                    .map_err(|error| error.message)?,
                last_seen_version: bundle.last_seen_version,
            }),
        };
        let dirty_count = wire.dirty.len();
        let dirty: BTreeMap<RecordKey, u64> = wire
            .dirty
            .into_iter()
            .map(|item| {
                (
                    RecordKey {
                        record_type: item.record_type,
                        id: item.id,
                    },
                    item.version,
                )
            })
            .collect();
        if dirty.len() != dirty_count {
            return Err("a record is dirty twice".to_string());
        }
        let mut envelopes = BTreeMap::new();
        for item in wire.envelopes {
            if envelopes.insert(item.epoch, item.sealed).is_some() {
                return Err("an epoch has two envelopes".to_string());
            }
        }
        let mut written_envelopes = BTreeMap::new();
        for item in wire.written_envelopes {
            let carried = item
                .envelopes
                .into_iter()
                .map(envelope_of)
                .collect::<Result<Vec<_>, String>>()?;
            if written_envelopes.insert(item.n, carried).is_some() {
                return Err("an entry is written twice".to_string());
            }
        }
        let stored_heads = wire.known_heads;
        let state = EngineState::from_parts(StateParts {
            me: wire.me,
            space_id: wire.space_id,
            log: wire.log.iter().map(from_serde).collect(),
            remembered: wire.remembered.map(|remembered| Remembered {
                n: remembered.n as f64,
                head: remembered.head,
            }),
            records: wire
                .records
                .into_iter()
                .map(RecordWire::into_record)
                .collect(),
            clock: wire.clock,
            highest_seq: wire.highest_seq,
            first_pull: wire.first_pull,
            bundle,
            held: wire.held,
            quarantined: wire.quarantined,
            pending: wire.pending.into_iter().map(candidate_of).collect(),
            held_changes: wire.held_changes.into_iter().map(candidate_of).collect(),
            quarantined_changes: wire
                .quarantined_changes
                .into_iter()
                .map(candidate_of)
                .collect(),
            waiting: wire.waiting,
            seqs: wire.seqs,
            dirty,
            dirty_versions: wire.dirty_versions,
            in_flight: wire
                .in_flight
                .into_iter()
                .map(|item| InFlight {
                    blind_id: item.blind_id,
                    key: RecordKey {
                        record_type: item.record_type,
                        id: item.id,
                    },
                    version: item.version,
                })
                .collect(),
            envelopes,
            written_envelopes,
            device_id: wire.device_id,
        })?;
        if stored_heads.is_some_and(|stored| stored != state.known_heads) {
            return Err("knownHeads are not the hashes of the log's entries".to_string());
        }
        Ok(state)
    }
}

/// The state as its JSON form (`Serialize` goes through [`EngineStateWire`]).
impl Serialize for EngineState {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        EngineStateWire::from(self.clone()).serialize(serializer)
    }
}

impl<'de> Deserialize<'de> for EngineState {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let wire = EngineStateWire::deserialize(deserializer)?;
        EngineState::try_from(wire).map_err(serde::de::Error::custom)
    }
}

/// A pending candidate's JSON form, for the state and the tests.
impl CandidateWire {
    pub fn of(candidate: &Candidate) -> Self {
        Self {
            seq: candidate.seq,
            author: candidate.author.clone(),
            kind: candidate.kind,
            record: RecordWire::of(&candidate.record),
        }
    }
}

fn candidate_of(candidate: CandidateWire) -> Candidate {
    Candidate {
        seq: candidate.seq,
        author: candidate.author,
        kind: candidate.kind,
        record: candidate.record.into_record(),
    }
}

fn envelope_wire(envelope: &Envelope) -> EnvelopeWire {
    EnvelopeWire {
        recipient: envelope.recipient.clone(),
        epoch: envelope.epoch,
        sealed: to_base64url(&envelope.sealed),
    }
}

fn envelope_of(item: EnvelopeWire) -> Result<Envelope, String> {
    Ok(Envelope {
        recipient: item.recipient,
        epoch: item.epoch,
        sealed: sealed_of(&item.sealed)?,
    })
}
