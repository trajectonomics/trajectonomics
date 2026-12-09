//! The re-sign a space's space owes on this phone (ADR 0004, decision 3; cli ADR 0095, section 10, D1/D2/D4/D5):
//! scan the relay's changes from seq 0, keep each blind id's current change, classify the targets'
//! changes at or before the owed cutoff, seal the ready ones under the current epoch, and push them in
//! batches signed with the owed entry as their cause. The pure checks are in `engine/share/resign.rs`;
//! this module does the I/O around them. A finished re-sign is idempotent — a re-signed change's author
//! is now this account, so a rerun's scan drops it — and resumable: the owed item stays until the
//! summary returns.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Mutex;

use rusqlite::Connection;
use serde::Serialize;
use serde_json::json;

use super::entry::refresh_log;
use super::owed::Owed;
use super::*;
use crate::sync::adapter::driver::code_of;
use crate::sync::adapter::relay::{Failure, PULL_LIMIT, RelayPort};
use crate::sync::adapter::{OsRandom, Session, now_ms};
use crate::sync::core::bytes::to_hex;
use crate::sync::core::log_shape::entry_shape;
use crate::sync::core::wire_limits::WIRE_LIMITS;
use crate::sync::core::wire_pull_response::{PulledChange, validate_pull_response};
use crate::sync::engine::Env;
use crate::sync::engine::share::resign::{
    Round, SealedChange, Verdict, batches, classify, round_of, seal, select,
};

/// What one entry's re-sign did: how many it re-signed, skipped as pending, and found unreadable.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResignSummary {
    pub entry: i64,
    pub resigned: usize,
    pub skipped: usize,
    pub unreadable: usize,
}

/// Scans a space from cursor 0 to its end (D1): the current change of each blind id, by blind id in
/// hex, a later page replacing an earlier one. Each page is checked with `validate_pull_response`; a
/// page that does not move the cursor is `relay-bad-reply`. There is no page cap.
pub async fn scan<R: RelayPort>(
    relay: &R,
    space: &str,
) -> Result<BTreeMap<String, PulledChange>, &'static str> {
    let mut by_blind: BTreeMap<String, PulledChange> = BTreeMap::new();
    let mut cursor: i64 = 0;
    loop {
        let reply = relay
            .pull(space, cursor, PULL_LIMIT)
            .await
            .map_err(|failure| code_of(&failure))?;
        let page = validate_pull_response(&reply.body).map_err(|_| "relay-bad-reply")?;
        for change in page.changes {
            by_blind.insert(to_hex(&change.blind_id), change);
        }
        if !page.more {
            return Ok(by_blind);
        }
        if page.cursor <= cursor {
            return Err("relay-bad-reply");
        }
        cursor = page.cursor;
    }
}

/// Whether the owed re-sign for entry `n` runs on this device now (§2.2): the log holds entry `n`, this
/// account wrote it, this account still administers the space at the head, and the entry still owes a
/// re-sign over the prefix before it. Anything else is dropped by the duty runner: the post never
/// landed, or the right to re-sign is gone.
pub fn owed_runs(state: &crate::sync::engine::EngineState, me: &str, n: i64) -> bool {
    if n < 0 {
        return false;
    }
    let Ok(round) = round_of(state, n) else {
        return false;
    };
    if round.targets.is_empty() {
        return false;
    }
    let Some(raw) = usize::try_from(n)
        .ok()
        .and_then(|index| state.log.get(index))
    else {
        return false;
    };
    let Some(entry) = entry_shape(raw) else {
        return false;
    };
    entry.author == me && state.administers(me)
}

/// A re-sign's progress across its rescans: what it pushed, what the relay refused for good, and the
/// retry rounds used.
struct Progress {
    resigned: usize,
    done: BTreeSet<String>,
    dead: BTreeSet<String>,
    rounds: u32,
    rest: usize,
}

/// What pushing the batches decided: done, a rescan or a reload to retry, or demoted mid-re-sign.
enum Signal {
    Done,
    Rescan,
    Reload,
    Demoted,
}

/// Re-signs, for one owed entry, every change its targets authored before the entry and at or before
/// the owed cutoff: scans, classifies and seals, then pushes in batches. A stale answer rescans what
/// is left and a wrong epoch refreshes the log and recomputes the round, at most three retry rounds in
/// all (`resign-conflict`); a change the relay refuses for its cause is dropped and the batch resent
/// without it, unless this account no longer administers the space, when the rest counts unreadable
/// and the re-sign is done. A push the relay refuses with no usable index, or an ordinary `422`, is
/// `resign-refused`; any other failure gives its own code.
pub async fn resign_entry<R: RelayPort>(
    db: &Mutex<Connection>,
    session: &mut Session,
    relay: &R,
    space: &str,
    owed: &Owed,
) -> Result<ResignSummary, &'static str> {
    let mut progress = Progress {
        resigned: 0,
        done: BTreeSet::new(),
        dead: BTreeSet::new(),
        rounds: 0,
        rest: 0,
    };
    let mut counts = (0usize, 0usize);
    let mut round: Option<Round> = None;
    loop {
        if round.is_none() {
            let state = session.space(space).ok_or(SPACE_UNKNOWN)?.state.clone();
            let loaded = round_of(&state, owed.n)?;
            if loaded.targets.is_empty() {
                return Ok(summary_of(owed.n, &progress, counts));
            }
            round = Some(loaded);
        }
        let current = round.clone().expect("a round was ensured");
        let (sealed, phase_skipped, phase_unreadable) = {
            let scanned = scan(relay, space).await?;
            let fresh: Vec<PulledChange> = select(
                &scanned.into_values().collect::<Vec<_>>(),
                &current.targets,
                owed.cutoff,
            )
            .into_iter()
            .filter(|change| {
                let blind = to_hex(&change.blind_id);
                !progress.done.contains(&blind) && !progress.dead.contains(&blind)
            })
            .collect();
            let synced = session.space(space).ok_or(SPACE_UNKNOWN)?;
            let mut ready: Vec<(
                PulledChange,
                crate::sync::core::record_plaintext::RecordPlaintext,
            )> = Vec::new();
            let mut skipped = 0usize;
            let mut unreadable = 0usize;
            for change in &fresh {
                match classify(&synced.state, &synced.keyring, &current, change) {
                    Verdict::Ready(plain) => ready.push((change.clone(), plain)),
                    Verdict::Skipped => skipped += 1,
                    Verdict::Unreadable => unreadable += 1,
                }
            }
            let mut random = OsRandom;
            let mut env = Env {
                now_ms: now_ms(),
                random: &mut random,
            };
            let (sealed, seal_unreadable) =
                seal(&synced.state, &synced.keyring, &ready, owed.n, &mut env)?;
            (sealed, skipped, unreadable + seal_unreadable)
        };
        counts = (phase_skipped, phase_unreadable);
        let batches = batches(sealed, WIRE_LIMITS.push_changes, WIRE_LIMITS.push_bytes);
        match push_batches(db, session, relay, space, batches, &mut progress).await? {
            Signal::Done | Signal::Demoted => {
                return Ok(summary_of(owed.n, &progress, counts));
            }
            Signal::Rescan => {}
            Signal::Reload => round = None,
        }
    }
}

/// The summary a finished re-sign reports: what the last scan counted, plus the changes the relay
/// refused for good (`dead`) and the rest a demotion left unreadable.
fn summary_of(entry: i64, progress: &Progress, counts: (usize, usize)) -> ResignSummary {
    ResignSummary {
        entry,
        resigned: progress.resigned,
        skipped: counts.0,
        unreadable: counts.1 + progress.dead.len() + progress.rest,
    }
}

/// Pushes the sealed batches in turn; a stale or wrong-epoch answer asks for a rescan or a reload
/// instead of finishing.
async fn push_batches<R: RelayPort>(
    db: &Mutex<Connection>,
    session: &mut Session,
    relay: &R,
    space: &str,
    batches: Vec<Vec<SealedChange>>,
    progress: &mut Progress,
) -> Result<Signal, &'static str> {
    let total: Vec<usize> = batches.iter().map(Vec::len).collect();
    for (at, batch) in batches.into_iter().enumerate() {
        let later: usize = total.iter().skip(at + 1).sum();
        match push_batch(db, session, relay, space, batch, progress, later).await? {
            BatchOutcome::Accepted => {}
            BatchOutcome::Signal(signal) => return Ok(signal),
        }
    }
    Ok(Signal::Done)
}

enum BatchOutcome {
    Accepted,
    Signal(Signal),
}

/// One batch: push it, and on a cause refusal resend it without the refused change. `later` is how
/// many sealed changes follow this batch, for the demoted count.
async fn push_batch<R: RelayPort>(
    db: &Mutex<Connection>,
    session: &mut Session,
    relay: &R,
    space: &str,
    first: Vec<SealedChange>,
    progress: &mut Progress,
    later: usize,
) -> Result<BatchOutcome, &'static str> {
    let mut batch = first;
    while !batch.is_empty() {
        let body = json!({
            "changes": batch.iter().map(|sealed| sealed.json.clone()).collect::<Vec<_>>(),
        });
        match relay.push(space, &body).await {
            Ok(_) => {
                for sealed in &batch {
                    progress.done.insert(sealed.blind.clone());
                }
                progress.resigned += batch.len();
                return Ok(BatchOutcome::Accepted);
            }
            Err(Failure::Stale(_)) => {
                progress.rounds += 1;
                if progress.rounds > 3 {
                    return Err("resign-conflict");
                }
                return Ok(BatchOutcome::Signal(Signal::Rescan));
            }
            Err(Failure::Rejected {
                problem: "wrong-epoch",
                ..
            }) => {
                progress.rounds += 1;
                if progress.rounds > 3 {
                    return Err("resign-conflict");
                }
                refresh_log(db, session, relay, space).await?;
                return Ok(BatchOutcome::Signal(Signal::Reload));
            }
            Err(Failure::Rejected {
                problem: "cause-refused",
                index: Some(index),
            }) => {
                if index >= batch.len() {
                    return Err("resign-refused");
                }
                refresh_log(db, session, relay, space).await?;
                let me = session.account_id.clone();
                let administers = session
                    .space(space)
                    .is_some_and(|synced| synced.state.administers(&me));
                if !administers {
                    progress.rest = batch.len() - index + later;
                    return Ok(BatchOutcome::Signal(Signal::Demoted));
                }
                progress.dead.insert(batch[index].blind.clone());
                batch.remove(index);
            }
            Err(Failure::Rejected { .. }) | Err(Failure::Refused("relay-refused")) => {
                return Err("resign-refused");
            }
            Err(failure) => return Err(code_of(&failure)),
        }
    }
    Ok(BatchOutcome::Accepted)
}
