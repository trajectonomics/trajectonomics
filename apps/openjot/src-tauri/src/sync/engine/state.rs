//! What a device keeps between steps (ported from `scenario-state.ts`'s `Device`, without its keys;
//! OpenJot ADR 0024, decision 1). It holds no secret: the keys are in `keyring.rs`, which has no serde
//! form, so a state's JSON can never carry one.
//!
//! The JSON form is [`EngineStateWire`]. Loading one goes through [`EngineState::from_parts`], which
//! replays the log from the head the device remembers, as `adoptLog` does, and derives the rest: the
//! replayed log state is rebuilt on load and never serialised. The known heads are the hashes of the
//! log's entries, and a stored list that disagrees with them is refused.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::convert::to_serde;
use crate::sync::core::bytes::{from_hex, to_hex};
use crate::sync::core::clock::is_clock;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_entry::entry_hash;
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

/// Everything a state is made of, before it is checked by [`EngineState::from_parts`].
#[derive(Clone, Debug, PartialEq)]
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
        for candidate in &parts.pending {
            checked_fields(&candidate.record).map_err(|error| error.message)?;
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

// ---------------------------------------------------------------------------------------------
// The JSON form.
// ---------------------------------------------------------------------------------------------

/// A record as the JSON form writes it: `{type, id, fields}`, each field a `[value, clock]` pair.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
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

/// The state's JSON form, the one the harness reads and writes. It carries no key. `remembered` and
/// `knownHeads` may be left out on input: they are then the log's last entry and the hashes of its entries,
/// as a scenario's start has them, so a caller need not compute a hash to start a device.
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
            pending: wire
                .pending
                .into_iter()
                .map(|candidate| Candidate {
                    seq: candidate.seq,
                    author: candidate.author,
                    kind: candidate.kind,
                    record: candidate.record.into_record(),
                })
                .collect(),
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
