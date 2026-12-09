//! Detaching a space this phone no longer belongs to (cli ADR 0095, section 11): the personal space takes the tombstones of this
//! account's `sync.joined`, `sync.ledger` (when it names the space) and `sync.invite` records for the space; the ledger moves home
//! when the space held it; and the space's rows go. Each step checks its own end state, so a crash at any step is redone by the
//! next run. A space the personal space no longer names (another device left it or detached it) is detached the same way.

use std::collections::BTreeSet;
use std::sync::Mutex;

use rusqlite::Connection;

use super::{
    NOT_SET_UP, PERSONAL_SPACE, SPACE_UNKNOWN, STORE_FAILED, is_deleted_record, record_text,
};
use crate::sync::adapter::store;
use crate::sync::adapter::{Departed, Session, now_ms};
use crate::sync::core::log_rules::can_write;
use crate::sync::core::log_state::member_of;
use crate::sync::core::merge::RecordState;
use crate::sync::engine::RecordKey;

/// Detaches one space this phone holds (cli ADR 0095, section 11): the personal space takes the tombstones for it, the ledger moves
/// home when the space held it, the space's rows are dropped, and the space is reported departed for `reason`, once per run.
pub fn detach_space(
    db: &Mutex<Connection>,
    session: &mut Session,
    space_id: &str,
    reason: &'static str,
) -> Result<(), &'static str> {
    let personal = session.personal_space.clone();
    if space_id == personal {
        return Err(PERSONAL_SPACE);
    }
    if session.space(&personal).is_none() {
        return Err(NOT_SET_UP);
    }
    for (record_type, id) in detach_tombstones(session, &personal, space_id) {
        super::delete_share_record(db, session, &personal, &record_type, &id, now_ms())?;
    }
    if session.ledger_space == space_id {
        move_ledger_home(db, session, space_id, &personal)?;
    }
    drop_space(db, session, space_id)?;
    report_departed(session, space_id, reason);
    Ok(())
}

/// The records the personal space must tombstone for a space being detached: its live `sync.joined`, the `sync.ledger` pointer when
/// it names the space, and every live `sync.invite` for it. Only live records are listed, so a detach that is redone writes nothing
/// it already wrote.
fn detach_tombstones(session: &Session, personal: &str, space_id: &str) -> Vec<(String, String)> {
    let Some(space) = session.space(personal) else {
        return Vec::new();
    };
    let state = &space.state;
    let mut tombstones = Vec::new();
    if state
        .record("sync.joined", space_id)
        .is_some_and(|record| !is_deleted_record(record))
    {
        tombstones.push(("sync.joined".to_string(), space_id.to_string()));
    }
    let pointer_names_space = state
        .record("sync.ledger", "ledger")
        .is_some_and(|record| record_text(record, "space_id") == Some(space_id));
    if pointer_names_space {
        tombstones.push(("sync.ledger".to_string(), "ledger".to_string()));
    }
    for record in state
        .records
        .iter()
        .filter(|record| record.record_type == "sync.invite")
    {
        if record_text(record, "space_id") == Some(space_id) {
            tombstones.push(("sync.invite".to_string(), record.id.clone()));
        }
    }
    tombstones
}

/// Moves the ledger to the personal space (cli ADR 0095, section 11; ADR 0010, decision 7), in one database transaction. The personal
/// state takes a copy of every non-`sync.*` record of `from`, each marked dirty so the next push sends it to the personal space; its
/// cursor starts over (`highest_seq` 0, and `first_pull` so a first pull holds nothing); its pending changes go; and the device's row
/// names `to` as the ledger's space. The session follows once the transaction has committed.
pub fn move_ledger_home(
    db: &Mutex<Connection>,
    session: &mut Session,
    from: &str,
    to: &str,
) -> Result<(), &'static str> {
    let copies: Vec<RecordState> = session
        .space(from)
        .ok_or(SPACE_UNKNOWN)?
        .state
        .records
        .iter()
        .filter(|record| !record.record_type.starts_with("sync."))
        .cloned()
        .collect();
    let mut state = session.space(to).ok_or(SPACE_UNKNOWN)?.state.clone();
    for record in copies {
        let key = RecordKey::of(&record);
        state.put_record(record);
        // The engine marks a record dirty with a fresh version of its own counter (`engine::steps::mark_dirty`).
        state.dirty_versions += 1;
        state.dirty.insert(key, state.dirty_versions);
    }
    state.highest_seq = 0;
    state.first_pull = true;
    state.pending.clear();
    let saved = serde_json::to_string(&state).map_err(|_| STORE_FAILED)?;
    {
        let conn = db.lock().map_err(|_| STORE_FAILED)?;
        let tx = conn.unchecked_transaction().map_err(|_| STORE_FAILED)?;
        store::save_state(&tx, to, &saved).map_err(|_| STORE_FAILED)?;
        store::set_ledger_space(&tx, to).map_err(|_| STORE_FAILED)?;
        tx.commit().map_err(|_| STORE_FAILED)?;
    }
    if let Some(target) = session.space_mut(to) {
        target.state = state;
    }
    session.ledger_space = to.to_string();
    Ok(())
}

/// A demoted ledger holder goes home (cli ADR 0095, section 11a, reversible): when the ledger's space is not personal and this account
/// holds a role there that cannot write (`reader` or `emergency`), the personal space tombstones its `sync.ledger` pointer (when live
/// and naming that space) and the ledger moves home. The space stays joined, with its rows, so the person still reads it as a reader;
/// a later promotion does not move the ledger back. Answers whether the ledger moved. The check reads the ledger space's log state as
/// this run holds it, so the caller runs it after that space's own log step.
pub fn demoted_ledger_home(db: &Mutex<Connection>, session: &mut Session) -> Result<bool, &'static str> {
    let personal = session.personal_space.clone();
    let ledger = session.ledger_space.clone();
    if ledger == personal {
        return Ok(false);
    }
    let demoted = session
        .space(&ledger)
        .and_then(|space| member_of(&space.state.log_state, &session.account_id))
        .is_some_and(|member| !can_write(member.role));
    if !demoted {
        return Ok(false);
    }
    let pointer_names_ledger = session
        .space(&personal)
        .and_then(|space| space.state.record("sync.ledger", "ledger"))
        .and_then(|record| record_text(record, "space_id"))
        == Some(ledger.as_str());
    if pointer_names_ledger {
        super::delete_share_record(db, session, &personal, "sync.ledger", "ledger", now_ms())?;
    }
    move_ledger_home(db, session, &ledger, &personal)?;
    Ok(true)
}

/// Drops a detached space's rows from the database and the session: its engine state, its owed re-sign list (held in the same row),
/// and any pending join it had, in one transaction.
fn drop_space(
    db: &Mutex<Connection>,
    session: &mut Session,
    space_id: &str,
) -> Result<(), &'static str> {
    {
        let conn = db.lock().map_err(|_| STORE_FAILED)?;
        let tx = conn.unchecked_transaction().map_err(|_| STORE_FAILED)?;
        store::drop_space_rows(&tx, space_id).map_err(|_| STORE_FAILED)?;
        tx.commit().map_err(|_| STORE_FAILED)?;
    }
    session.spaces.remove(space_id);
    Ok(())
}

/// Records a departed space in the run's report, once.
fn report_departed(session: &mut Session, space_id: &str, reason: &'static str) {
    if session
        .report
        .departed
        .iter()
        .any(|gone| gone.space_id == space_id)
    {
        return;
    }
    session.report.departed.push(Departed {
        space_id: space_id.to_string(),
        reason: reason.to_string(),
    });
}

/// The spaces this phone holds that the personal space has tombstoned a `sync.joined` for (cli ADR 0095, section 11): another device of
/// the account left or detached them, and the tombstone reached this phone. Only a tombstone counts, so a space the personal space never
/// named is left alone. The personal space itself is never one of them.
pub fn tombstoned_spaces(session: &Session) -> Vec<String> {
    let Some(personal) = session.personal() else {
        return Vec::new();
    };
    let mut detached: BTreeSet<String> = BTreeSet::new();
    for record in personal
        .state
        .records
        .iter()
        .filter(|record| record.record_type == "sync.joined" && is_deleted_record(record))
    {
        if record.id != session.personal_space && session.spaces.contains_key(&record.id) {
            detached.insert(record.id.clone());
        }
    }
    detached.into_iter().collect()
}
