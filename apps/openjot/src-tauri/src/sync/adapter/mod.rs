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
pub mod store;

#[cfg(test)]
mod phone_tests;
#[cfg(test)]
mod tests;

use std::path::PathBuf;

use rand_core::{OsRng, RngCore};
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

/// The open session: the account's keys and the engine state, once they are unlocked or turned on.
pub struct Session {
    pub account_id: String,
    /// The relay's origin, as `relay::origin_of` checks it.
    pub origin: String,
    /// The relay's bearer token, in memory only. The keystore blob holds it.
    pub token: Option<Zeroizing<String>>,
    pub state: EngineState,
    pub keyring: Keyring,
    /// The fixed code of the last run's problem, or `None` when the last run finished.
    pub problem: Option<String>,
    /// A fixed notice the status shows, such as `copy-failed`.
    pub notice: Option<String>,
    /// The fixed codes of the warnings the last run raised (a record too large to send, for one). They do not stop a run.
    pub warnings: Vec<String>,
    /// When the last run finished, in ms since the Unix epoch.
    pub last_run_at: Option<i64>,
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
