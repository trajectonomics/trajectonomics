//! The duties a run performs in a non-personal space after its pull (section 3, step 6): the automatic rotate a leave
//! owes, the owed re-signs, and the month summaries. The rotate posts first, when this account administers the space and
//! leavers wait in its `rotation_pending`; the re-signs it records then run in the same pass. The month summaries (Duty 3,
//! E2c-5) run last, in `summaries::month_summary_duty`, and their records are pushed by the pass's push phase. A finished
//! re-sign is dropped from the space's owed list and reported; an item that no longer runs (its post never landed, or this
//! account no longer administers the space) is dropped without one. A `relay-unreachable` or `store-failed` duty failure stops
//! the run; every other failure is the run warning `resign-incomplete` (or `rotate-incomplete` for the rotate) and the item
//! stays owed for the next run.

use std::sync::Mutex;

use rusqlite::Connection;

use super::entry::{Append, append_entry};
use super::owed::{self, Owed};
use super::resign::{owed_runs, resign_entry};
use super::summaries;
use crate::sync::adapter::driver::Stop;
use crate::sync::adapter::relay::RelayPort;
use crate::sync::adapter::{Resigned, Rotated, Session};
use crate::sync::core::jcs::JsonObject;
use crate::sync::core::log_rules::{Kind, is_administrator};
use crate::sync::core::log_state::{LogState, member_of};
use crate::sync::engine::share::depart::needs_rotate;

const STORE_FAILED: &str = "store-failed";

fn stop(code: &str) -> Stop {
    Stop::Problem(code.to_string())
}

/// Drops one owed item, in its own transaction.
fn drop_item(db: &Mutex<Connection>, space: &str, n: i64) -> Result<(), Stop> {
    let conn = db.lock().map_err(|_| stop(STORE_FAILED))?;
    owed::drop_owed(&conn, space, n).map_err(|_| stop(STORE_FAILED))
}

/// Runs a non-personal space's duties after its pull, over one relay and session: the automatic rotate first (Duty 1, when the log
/// is fresh), then the owed re-signs in ascending `n`, each dropped when it finishes or no longer runs (provided `log_fresh` is true;
/// a stale local log never drops an owed item and warns `resign-incomplete` instead). Gives whether anything was pushed, so the run
/// sends one more pull to book the re-signed seqs.
pub async fn run_duties<R: RelayPort>(
    db: &Mutex<Connection>,
    relay: &R,
    session: &mut Session,
    space: &str,
    log_fresh: bool,
) -> Result<bool, Stop> {
    // Duty 1, the rotate a leave owes (cli ADR 0095, section 10). It runs before the owed list is read, so the re-sign it records
    // runs in this same pass. A stale log posts nothing.
    if log_fresh {
        rotate_in_space(db, relay, session, space).await?;
    }
    let mut pushed = false;
    let items: Vec<Owed> = {
        let conn = db.lock().map_err(|_| stop(STORE_FAILED))?;
        owed::read_owed(&conn, space).map_err(|_| stop(STORE_FAILED))?
    };
    let me = session.account_id.clone();
    for item in &items {
        let runs = session
            .space(space)
            .is_some_and(|synced| owed_runs(&synced.state, &me, item.n));
        if !runs {
            if log_fresh {
                drop_item(db, space, item.n)?;
            } else {
                session.warn("resign-incomplete");
            }
            continue;
        }
        match resign_entry(db, session, relay, space, item).await {
            Ok(summary) => {
                drop_item(db, space, item.n)?;
                if summary.resigned > 0 {
                    pushed = true;
                }
                session.report.resigned.push(Resigned {
                    space_id: space.to_string(),
                    entry: summary.entry,
                    resigned: summary.resigned,
                    skipped: summary.skipped,
                    unreadable: summary.unreadable,
                });
            }
            Err(code) if code == "relay-unreachable" || code == STORE_FAILED => {
                return Err(stop(code));
            }
            Err(_) => {
                session.warn("resign-incomplete");
            }
        }
    }
    // Duty 3, the month summaries (E2c-5), after the re-signs. Its records are written dirty, so the pass's push phase sends
    // them; nothing here needs another pull, so `pushed` does not change.
    if log_fresh {
        summaries::month_summary_duty(db, session, space)?;
    }
    Ok(pushed)
}

/// Posts the automatic `rotate` in a space this account administers, while leavers wait in its `rotation_pending` (Duty 1). The entry
/// records the re-sign its leavers are owed before it is posted (`append_entry`). A deleted space posts nothing. A relay or store
/// failure stops the run; any other refusal, such as `log-busy`, warns `rotate-incomplete`, and the rotate waits for the next run.
async fn rotate_in_space<R: RelayPort>(
    db: &Mutex<Connection>,
    relay: &R,
    session: &mut Session,
    space: &str,
) -> Result<(), Stop> {
    let due = session
        .space(space)
        .is_some_and(|synced| !synced.state.deleted && needs_rotate(&synced.state));
    if !due {
        return Ok(());
    }
    let me = session.account_id.clone();
    let body: JsonObject = Vec::new();
    let wanted = move |state: &LogState| {
        !state.rotation_pending.is_empty()
            && member_of(state, &me).is_some_and(|member| is_administrator(member.role))
    };
    match append_entry(db, session, relay, space, Kind::Rotate, &body, wanted).await {
        Ok(Append::Done(appended)) => {
            session.report.rotated.push(Rotated {
                space_id: space.to_string(),
                n: appended.n,
            });
            Ok(())
        }
        // The log no longer wants a rotate: a peer administrator already posted it.
        Ok(Append::Skipped) => Ok(()),
        Err(code) if code == "relay-unreachable" || code == STORE_FAILED => Err(stop(code)),
        Err(_) => {
            session.warn("rotate-incomplete");
            Ok(())
        }
    }
}
