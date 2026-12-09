//! The duties a run performs in a non-personal space after its pull (section 3, step 6): the rotate
//! owed after a leave, the owed re-signs, and the month summaries. This step runs only the owed
//! re-signs; the other two duties land in their own steps (named below) and are not written here. A
//! finished re-sign is dropped from the space's owed list and reported; an item that no longer runs
//! (its post never landed, or this account no longer administers the space) is dropped without one. A
//! `relay-unreachable` or `store-failed` duty failure stops the run; every other failure is the run
//! warning `resign-incomplete` and the item stays owed for the next run.

use std::sync::Mutex;

use rusqlite::Connection;

use super::owed::{self, Owed};
use super::resign::{owed_runs, resign_entry};
use crate::sync::adapter::driver::Stop;
use crate::sync::adapter::relay::RelayPort;
use crate::sync::adapter::{Resigned, Session};

const STORE_FAILED: &str = "store-failed";

fn stop(code: &str) -> Stop {
    Stop::Problem(code.to_string())
}

/// Drops one owed item, in its own transaction.
fn drop_item(db: &Mutex<Connection>, space: &str, n: i64) -> Result<(), Stop> {
    let conn = db.lock().map_err(|_| stop(STORE_FAILED))?;
    owed::drop_owed(&conn, space, n).map_err(|_| stop(STORE_FAILED))
}

/// Runs a non-personal space's duties after its pull, over one relay and session: the owed re-signs in
/// ascending `n`, each dropped when it finishes or no longer runs (provided `log_fresh` is true; a
/// stale local log never drops an owed item and warns `resign-incomplete` instead). Gives whether
/// anything was pushed, so the run sends one more pull to book the re-signed seqs.
pub async fn run_duties<R: RelayPort>(
    db: &Mutex<Connection>,
    relay: &R,
    session: &mut Session,
    space: &str,
    log_fresh: bool,
) -> Result<bool, Stop> {
    // Duty 1, the rotate owed after a leave (E2c-3), runs here, before the re-signs. Not in this step.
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
    // Duty 3, the month summaries (E2c-5), runs here, after the re-signs. Not in this step.
    Ok(pushed)
}
