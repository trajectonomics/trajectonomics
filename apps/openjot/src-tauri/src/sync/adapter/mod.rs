//! The sync adapter: the one layer of the sync client that does I/O (OpenJot ADR 0024, decision 1; `docs/sync-adapter.md`).
//! It drives the engine, writes what the engine settles through the mapper, talks to one relay, keeps the keys in memory,
//! and exposes the Tauri commands the Sync screens call.
//!
//! [`SyncService`] owns the one account's session behind one mutex, so one sync runs at a time. A session exists only
//! while the keys are open. The keys themselves are not stored in SQLite: the keystore blob (`keys.rs`) holds them.

pub mod commands;
pub mod copy;
pub mod driver;
pub mod json;
pub mod keys;
pub mod passphrase;
pub mod password;
#[cfg(any(test, feature = "sync-harness"))]
pub mod phone;
pub mod relay;
pub mod relay_invites;
pub mod share;
pub mod store;

#[cfg(test)]
mod phone_tests;
#[cfg(test)]
mod tests;

use std::collections::BTreeMap;
use std::path::PathBuf;

use rand_core::{OsRng, RngCore};
use serde::Serialize;
use zeroize::Zeroizing;

use crate::sync::core::bytes::Random;
use crate::sync::engine::{EngineState, Keyring};

/// The sync client on this phone: the open session, if any, and the folder the daily copies go into.
pub struct SyncService {
    /// `None` while no keys are open: the phone is off, locked or needs setup. A run holds this lock while it works.
    session: tauri::async_runtime::Mutex<Option<Session>>,
    /// `<app data dir>/sync-copies`, or `None` where no copy is taken (the tests).
    copies: Option<PathBuf>,
    /// The fixed code of a run whose state could not be saved or read back: its session was dropped, and the status says
    /// `locked` with this code until the keys are opened again.
    lost: std::sync::Mutex<Option<&'static str>>,
}

impl SyncService {
    pub fn new(copies: Option<PathBuf>) -> Self {
        Self {
            session: tauri::async_runtime::Mutex::new(None),
            copies,
            lost: std::sync::Mutex::new(None),
        }
    }
}

/// The open session: the account's keys, and every space the phone syncs, each with its own engine state and epoch keys.
pub struct Session {
    pub account_id: String,
    /// The relay's origin, as `relay::origin_of` checks it.
    pub origin: String,
    /// The relay's bearer token, in memory only. The keystore blob holds it.
    pub token: Option<Zeroizing<String>>,
    /// The space the ledger syncs with. Its records are the ones the mapper maps to OpenJot's tables (ADR 0010, decision 7).
    pub ledger_space: String,
    /// The account's personal space: the one `sync_turn_on` makes, which holds the account's `sync.joined`,
    /// `sync.invite` and `sync.ledger` records. It is the `personal` row of `sync_spaces`, kept here so a run and the
    /// sharing commands never have to guess it (a joined space's state looks much the same).
    pub personal_space: String,
    /// Each space this phone syncs, by space id.
    pub spaces: BTreeMap<String, SyncedSpace>,
    /// The fixed code of the last run's problem, or `None` when the last run finished.
    pub problem: Option<String>,
    /// A fixed notice the status shows, such as `copy-failed`.
    pub notice: Option<String>,
    /// The fixed codes of the warnings the last run raised (a record too large to send, for one). They do not stop a run.
    pub warnings: Vec<String>,
    /// What the last run's duties and departures did, reported on the status as the warnings are.
    pub report: RunReport,
    /// When the last run finished, in ms since the Unix epoch.
    pub last_run_at: Option<i64>,
}

/// What one run did beyond syncing: the spaces it departed, and the duties it ran in each (the rotate
/// after a leave, the owed re-signs, the month summaries). Only `resigned` is filled in this step; the
/// other vectors arrive with their duties.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunReport {
    pub departed: Vec<Departed>,
    pub rotated: Vec<Rotated>,
    pub resigned: Vec<Resigned>,
    pub summaries: Vec<SummaryWrite>,
}

/// One space a run detached this device from, and why (`removed`, `left` or `other-device`).
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Departed {
    pub space_id: String,
    pub reason: String,
}

/// One rotate a run posted after a leave.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Rotated {
    pub space_id: String,
    pub n: i64,
}

/// One owed re-sign a run finished: entry `n` of a space, and its counts.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Resigned {
    pub space_id: String,
    pub entry: i64,
    pub resigned: usize,
    pub skipped: usize,
    pub unreadable: usize,
}

/// The month summaries one run wrote in a space.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SummaryWrite {
    pub space_id: String,
    pub written: usize,
    pub deleted: usize,
}

/// One space this phone syncs: its engine state, and the epoch keys the phone has opened for it. Each space has its own keyring,
/// built from the account's identity (`Keyring::of_identity`), so a space's keys never mix with another's.
pub struct SyncedSpace {
    pub state: EngineState,
    pub keyring: Keyring,
}

impl Session {
    /// The spaces one run syncs, in order (ADR 0010, decisions 6 and 7): the ledger space first (whatever
    /// `ledger_space` is before this run follows any new pointer, so a device that just created a household pushes
    /// the household's records before the pointer, decision 7), then the personal space when it differs from the
    /// ledger space, then every other accepted space, by space id. A space is accepted here when a `sync.joined`
    /// record in the personal space names it and this phone has a `sync_spaces` row for it. A space named only by
    /// a pending join (`sync_joins`) is never listed: a run never syncs a pending space.
    /// A space whose saved engine state is deleted (its owner deleted it) is left out, so a run makes no relay call
    /// for it (#1554, item 7).
    pub fn spaces_to_sync(&self) -> Vec<String> {
        let mut spaces = Vec::new();
        if self.spaces.contains_key(&self.ledger_space) {
            spaces.push(self.ledger_space.clone());
        }
        if self.ledger_space != self.personal_space
            && self.spaces.contains_key(&self.personal_space)
        {
            spaces.push(self.personal_space.clone());
        }
        let mut joined: Vec<String> = Vec::new();
        if let Some(personal) = self.space(&self.personal_space) {
            for record in &personal.state.records {
                if record.record_type != "sync.joined" {
                    continue;
                }
                if matches!(
                    record.fields.get("deleted"),
                    Some((crate::sync::core::jcs::JsonValue::Bool(true), _))
                ) {
                    continue;
                }
                if self.spaces.contains_key(&record.id) && !spaces.contains(&record.id) {
                    joined.push(record.id.clone());
                }
            }
        }
        joined.sort();
        joined.dedup();
        spaces.extend(joined);
        spaces.retain(|id| !self.space(id).is_some_and(|space| space.state.deleted));
        spaces
    }

    /// The personal space's state and keys.
    pub fn personal(&self) -> Option<&SyncedSpace> {
        self.space(&self.personal_space)
    }

    /// The space's state and keys, or `None` when the phone holds no such space.
    pub fn space(&self, space_id: &str) -> Option<&SyncedSpace> {
        self.spaces.get(space_id)
    }

    /// The space's state and keys, mutably.
    pub fn space_mut(&mut self, space_id: &str) -> Option<&mut SyncedSpace> {
        self.spaces.get_mut(space_id)
    }

    /// The ledger space's state and keys.
    pub fn ledger(&self) -> Option<&SyncedSpace> {
        self.space(&self.ledger_space)
    }

    /// Adds a warning to the run's warnings, once.
    pub fn warn(&mut self, code: &str) {
        if !self.warnings.iter().any(|known| known == code) {
            self.warnings.push(code.to_string());
        }
    }
}

/// The time in ms since the Unix epoch. The engine never reads it: it gets it through `Env`.
pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_millis() as u64)
}

/// The operating system's random source, for the engine's `Env` and the setup operations.
pub struct OsRandom;

impl Random for OsRandom {
    fn bytes(&mut self, n: usize) -> Vec<u8> {
        let mut out = vec![0u8; n];
        match OsRng.try_fill_bytes(&mut out) {
            Ok(()) => out,
            // A source that cannot supply the bytes returns fewer, and the core reports `random-length`.
            Err(_) => Vec::new(),
        }
    }
}
