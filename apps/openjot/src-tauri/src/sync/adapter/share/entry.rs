//! Appending a membership entry to a space's log (ADR 0010, decision 5; cli ADR 0095, section 10): read
//! the relay's whole log and adopt it, draft the entry over the fresh head when it is still wanted,
//! record the re-sign it owes *before* the post, post it, and adopt it here. A `not-head` refusal drops
//! the owed item, re-reads the log and drafts once more; a second one is `log-busy` with nothing owed.
//! The lost-reply rule: an unreachable relay or a bad reply keeps the owed item (the entry may have
//! landed, and the next run's duty keeps it only if the log holds this account's entry at that `n`),
//! while any other refusal — a 4xx that certainly stored nothing — drops it.

use std::sync::Mutex;

use rusqlite::Connection;
use serde_json::Value;

use super::owed::{self, Owed};
use super::*;
use crate::sync::adapter::driver::{WholeLog, code_of, read_whole_log};
use crate::sync::adapter::relay::{Failure, RelayPort};
use crate::sync::adapter::store;
use crate::sync::adapter::{OsRandom, Session, now_ms};
use crate::sync::core::base64url::{from_base64url, to_base64url};
use crate::sync::core::bytes::from_hex;
use crate::sync::core::envelope::open_envelope;
use crate::sync::core::jcs::JsonObject;
use crate::sync::core::log_envelopes::Envelope;
use crate::sync::core::log_rules::Kind;
use crate::sync::core::log_state::LogState;
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::share::entry::draft_entry;
use crate::sync::engine::{Env, Input, step};

/// A membership entry this device wrote and posted: its number, its epoch, and whom its re-sign is owed for.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Appended {
    pub n: i64,
    pub epoch: i64,
    pub starts_epoch: bool,
    pub targets: Vec<String>,
}

/// What [`append_entry`] came to: the entry posted, or skipped because `wanted` said the log no longer
/// wants it (a rotate a peer already wrote, for one).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Append {
    Done(Appended),
    Skipped,
}

/// Adopts a whole log into a space's state in memory and saves it: the `Log` input with the whole log,
/// then this account's own envelopes from it. The admit retry after a `not-head` uses it, and
/// [`refresh_log`] is this over a fresh read.
pub(crate) fn adopt_whole_log(
    db: &Mutex<Connection>,
    session: &mut Session,
    space_id: &str,
    whole: &WholeLog,
) -> Result<(), &'static str> {
    let account = session.account_id.clone();
    let saved = {
        let space = session.space_mut(space_id).ok_or(SPACE_UNKNOWN)?;
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: now_ms(),
            random: &mut random,
        };
        let entries = Value::Array(whole.entries.iter().map(to_serde).collect());
        step(
            &mut space.state,
            &mut space.keyring,
            Input::Log { entries },
            &mut env,
        );
        for envelope in whole
            .envelopes
            .iter()
            .filter(|envelope| envelope.recipient == account)
        {
            step(
                &mut space.state,
                &mut space.keyring,
                Input::Envelope {
                    epoch: serde_json::json!(envelope.epoch),
                    envelope: serde_json::json!(to_base64url(&envelope.sealed)),
                },
                &mut env,
            );
        }
        serde_json::to_string(&space.state).map_err(|_| STORE_FAILED)?
    };
    let conn = db.lock().map_err(|_| STORE_FAILED)?;
    let tx = conn.unchecked_transaction().map_err(|_| STORE_FAILED)?;
    store::save_state(&tx, space_id, &saved).map_err(|_| STORE_FAILED)?;
    tx.commit().map_err(|_| STORE_FAILED)
}

/// Reads a space's whole log from the relay and adopts it, so a draft or a re-sign is made over the
/// relay's head. A failed read gives the relay call's code.
pub async fn refresh_log<R: RelayPort>(
    db: &Mutex<Connection>,
    session: &mut Session,
    relay: &R,
    space_id: &str,
) -> Result<(), &'static str> {
    let whole = read_whole_log(relay, space_id)
        .await
        .map_err(|failure| code_of(&failure))?;
    adopt_whole_log(db, session, space_id, &whole)
}

/// Opens this account's own envelope of the epoch a just-posted entry started, and adopts the entry into
/// the space's state. Writing an entry (an `add`, a `remove`) only drafts it; the author's keyring
/// learns a new epoch from the envelope the entry sealed to it, against the entry's own key commitment.
/// Without this the author could never read records under the new epoch. The state is saved with the
/// envelope it kept, as `accept` keeps its own.
pub(crate) fn adopt_own_entry(
    db: &Mutex<Connection>,
    session: &mut Session,
    space_id: &str,
    body: &Value,
) -> Result<(), &'static str> {
    let account = session.account_id.clone();
    let saved = {
        let space = session.space_mut(space_id).ok_or(SPACE_UNKNOWN)?;
        let entry = body.get("entry").ok_or(BAD_RECORD)?;
        if let (Some(epoch), Some(commit)) = (
            entry.get("epoch").and_then(Value::as_i64),
            entry.get("key_commit").and_then(Value::as_str),
        ) {
            let expected = from_hex(commit).map_err(|error| error.code.as_str())?;
            let space_bytes = space.state.space_bytes();
            if let Some(envelopes) = body.get("envelopes").and_then(Value::as_array) {
                for envelope in envelopes {
                    if envelope.get("recipient").and_then(Value::as_str) != Some(account.as_str())
                        || envelope.get("epoch").and_then(Value::as_i64) != Some(epoch)
                    {
                        continue;
                    }
                    let sealed_text = envelope
                        .get("sealed")
                        .and_then(Value::as_str)
                        .ok_or(BAD_RECORD)?;
                    let sealed = from_base64url(sealed_text).ok_or(BAD_RECORD)?;
                    let opened = open_envelope(
                        space.keyring.x25519_private(),
                        &account,
                        &space_bytes,
                        epoch,
                        &sealed,
                        &expected,
                    )
                    .map_err(|error| error.code.as_str())?;
                    space.keyring.set_epoch(
                        epoch,
                        crate::sync::engine::EpochKeys {
                            space_key: opened.space_key,
                            index_key: opened.index_key,
                        },
                    );
                    space.state.envelopes.insert(epoch, sealed_text.to_string());
                }
            }
        }
        let mut entries: Vec<Value> = space.state.log.iter().map(to_serde).collect();
        entries.push(entry.clone());
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: now_ms(),
            random: &mut random,
        };
        step(
            &mut space.state,
            &mut space.keyring,
            Input::Log {
                entries: Value::Array(entries),
            },
            &mut env,
        );
        serde_json::to_string(&space.state).map_err(|_| STORE_FAILED)?
    };
    let conn = db.lock().map_err(|_| STORE_FAILED)?;
    let tx = conn.unchecked_transaction().map_err(|_| STORE_FAILED)?;
    store::save_state(&tx, space_id, &saved).map_err(|_| STORE_FAILED)?;
    tx.commit().map_err(|_| STORE_FAILED)
}

/// Records the re-sign an entry owes, in its own transaction, before the entry is posted (D3).
fn add_owed_item(
    db: &Mutex<Connection>,
    space_id: &str,
    n: i64,
    cutoff: i64,
) -> Result<(), &'static str> {
    let conn = db.lock().map_err(|_| STORE_FAILED)?;
    owed::add_owed(&conn, space_id, Owed { n, cutoff }).map_err(|_| STORE_FAILED)
}

/// Drops the re-sign an entry owes, in its own transaction.
fn drop_owed_item(db: &Mutex<Connection>, space_id: &str, n: i64) -> Result<(), &'static str> {
    let conn = db.lock().map_err(|_| STORE_FAILED)?;
    owed::drop_owed(&conn, space_id, n).map_err(|_| STORE_FAILED)
}

/// Keeps the envelopes of an entry this device wrote with its (already adopted and saved) state, for a
/// relay restore (root ADR 0002, decision 11).
fn keep_written_envelopes(
    db: &Mutex<Connection>,
    session: &mut Session,
    space_id: &str,
    n: i64,
    envelopes: &[Envelope],
) -> Result<(), &'static str> {
    let saved = {
        let space = session.space_mut(space_id).ok_or(SPACE_UNKNOWN)?;
        space.state.written_envelopes.insert(n, envelopes.to_vec());
        serde_json::to_string(&space.state).map_err(|_| STORE_FAILED)?
    };
    let conn = db.lock().map_err(|_| STORE_FAILED)?;
    let tx = conn.unchecked_transaction().map_err(|_| STORE_FAILED)?;
    store::save_state(&tx, space_id, &saved).map_err(|_| STORE_FAILED)?;
    tx.commit().map_err(|_| STORE_FAILED)
}

/// Appends one membership entry of `kind` with `body` to a space's log, at most twice: refresh the log,
/// skip when `wanted` says the entry is no longer wanted over the fresh head, draft it (a refusal gives
/// the sharing code `draft_entry` maps to), record its owed re-sign before the post, append it, and
/// adopt it here with its envelopes kept. A `not-head` drops the owed item and retries over a fresh
/// log; a second `not-head` is `log-busy` with nothing owed. An unreachable relay or a bad reply keeps
/// the owed item (the entry may have landed); any other refusal drops it and gives its code.
pub async fn append_entry<R: RelayPort>(
    db: &Mutex<Connection>,
    session: &mut Session,
    relay: &R,
    space_id: &str,
    kind: Kind,
    body: &JsonObject,
    wanted: impl Fn(&LogState) -> bool,
) -> Result<Append, &'static str> {
    let me = session.account_id.clone();
    for attempt in 0..2 {
        refresh_log(db, session, relay, space_id).await?;
        let (drafted, cutoff) = {
            let space = session.space(space_id).ok_or(SPACE_UNKNOWN)?;
            if !wanted(&space.state.log_state) {
                return Ok(Append::Skipped);
            }
            let cutoff = space.state.highest_seq;
            let mut random = OsRandom;
            let mut env = Env {
                now_ms: now_ms(),
                random: &mut random,
            };
            let drafted = draft_entry(&space.state, &space.keyring, &me, kind, body, &mut env)?;
            (drafted, cutoff)
        };
        let owes = !drafted.targets.is_empty();
        if owes {
            add_owed_item(db, space_id, drafted.n, cutoff)?;
        }
        match relay.append_log(space_id, &drafted.body).await {
            Ok(_) => {
                adopt_own_entry(db, session, space_id, &drafted.body)?;
                keep_written_envelopes(db, session, space_id, drafted.n, &drafted.envelopes)?;
                return Ok(Append::Done(Appended {
                    n: drafted.n,
                    epoch: drafted.epoch,
                    starts_epoch: drafted.starts_epoch,
                    targets: drafted.targets,
                }));
            }
            Err(Failure::Refused("not-head")) => {
                if owes {
                    drop_owed_item(db, space_id, drafted.n)?;
                }
                if attempt == 1 {
                    return Err("log-busy");
                }
            }
            Err(failure @ Failure::Unreachable)
            | Err(failure @ Failure::Refused("relay-bad-reply")) => {
                // The entry may have landed: the item stays owed, and the next run's duty drops it
                // unless the log holds this account's entry at that n.
                return Err(code_of(&failure));
            }
            Err(failure) => {
                if owes {
                    drop_owed_item(db, space_id, drafted.n)?;
                }
                return Err(code_of(&failure));
            }
        }
    }
    Err("log-busy")
}
