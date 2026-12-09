use std::sync::Mutex;

use rusqlite::Connection;
use serde_json::Value;

use super::*;
use crate::sync::adapter::driver::{code_of, pull_settled, read_whole_log};
use crate::sync::adapter::relay_invites::InviteRelay;
use crate::sync::adapter::store::{self, JoinRow};
use crate::sync::adapter::{OsRandom, Session, now_ms};
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_envelopes::Envelope;
use crate::sync::core::share_name::normalize_share_name;
use crate::sync::engine::share::accept::accept as share_accept;
use crate::sync::engine::share::join_request::{PendingJoin, join_request as share_join_request};
use crate::sync::engine::{Env, Keyring};

/// Sends a join request for the invite a link names (`sync_join_space`) and remembers the pending join. A link to
/// another relay is `relay-mismatch`, refused by the pure operation before anything is sent (ADR 0010, decision 2).
pub async fn join_space<R: InviteRelay>(
    db: &Mutex<Connection>,
    session: &mut Session,
    relay: &R,
    link: &str,
    my_name: &str,
) -> Result<JoinReply, &'static str> {
    let keys = session_public_keys(session)?;
    let start = {
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: now_ms(),
            random: &mut random,
        };
        share_join_request(
            link,
            &session.origin.clone(),
            &session.account_id.clone(),
            &keys,
            my_name,
            &mut env,
        )
        .map_err(|error| error.code)?
    };
    relay
        .post_join(&start.join.space_id, &start.join.invite_id, &start.body)
        .await
        .map_err(|failure| code_of(&failure))?;
    let row = JoinRow {
        space_id: start.join.space_id.clone(),
        invite_id: Some(start.join.invite_id.clone()),
        genesis: Some(start.join.genesis.clone()),
        inviter: Some(start.join.inviter.clone()),
        my_name: Some(normalize_share_name(my_name)),
        requested_at: Some(start.join.requested_at),
        waiting_json: None,
    };
    {
        let conn = db.lock().map_err(|_| STORE_FAILED)?;
        store::put_join(&conn, &row).map_err(|_| STORE_FAILED)?;
    }
    Ok(JoinReply {
        space_id: start.join.space_id,
        status: "pending",
        safety_code: start.safety_code,
    })
}

/// Accepts a join the person confirmed (`sync_accept`): the space's whole log is read, `share::accept` runs once
/// to check it against the remembered join and the typed code, and its state and keyring are kept as a
/// `sync_spaces` row. The space's kind is read from its `sync.space` record, pulled read-only into a throwaway
/// clone (nothing is kept when the accept refuses). Joining a household with a writing role moves the ledger here,
/// which needs an empty ledger (`join-needs-empty-ledger`, and nothing is kept) and writes `sync.ledger`. A
/// writing role when the ledger is already in another household is `already-in-household`, refused before any
/// relay call when the join's learned role already says so. The steps after the checks each look at their own end
/// state — keep the space, write `sync.joined`, switch the ledger and write the pointer, drop the join last — so
/// a failure partway leaves a retry of this command that finishes the rest instead of stranding the join.
pub async fn accept<R: InviteRelay>(
    db: &Mutex<Connection>,
    session: &mut Session,
    relay: &R,
    space_id: &str,
    code: &str,
) -> Result<AcceptReply, &'static str> {
    let join_row = {
        let conn = db.lock().map_err(|_| STORE_FAILED)?;
        store::load_join(&conn, space_id).map_err(|_| STORE_FAILED)?
    }
    .ok_or(JOIN_MISSING)?;
    // A second household is refused before any relay call (ADR 0010, decision 7: one ledger space per account).
    // The role a run learned about this join (`waiting_json`) already says whether accepting would move the
    // ledger; the authoritative check below repeats this once the log itself is read.
    if session.ledger_space != session.personal_space && session.ledger_space != space_id {
        let waiting_role = join_row
            .waiting_json
            .as_deref()
            .and_then(|text| serde_json::from_str::<Value>(text).ok())
            .and_then(|value| {
                value
                    .get("role")
                    .and_then(Value::as_str)
                    .map(str::to_string)
            });
        if matches!(waiting_role.as_deref(), Some("owner" | "admin" | "writer")) {
            return Err(ALREADY_IN_HOUSEHOLD);
        }
    }
    let join = PendingJoin {
        space_id: space_id.to_string(),
        invite_id: join_row.invite_id.clone().ok_or(JOIN_MISSING)?,
        genesis: join_row.genesis.clone().ok_or(JOIN_MISSING)?,
        inviter: join_row.inviter.clone().ok_or(JOIN_MISSING)?,
        requested_at: join_row.requested_at.unwrap_or(0),
    };
    let whole = read_whole_log(relay, space_id)
        .await
        .map_err(|failure| code_of(&failure))?;
    let account = session.account_id.clone();
    let envelopes: Vec<Envelope> = whole
        .envelopes
        .iter()
        .filter(|envelope| envelope.recipient == account)
        .map(|envelope| Envelope {
            recipient: envelope.recipient.clone(),
            epoch: envelope.epoch,
            sealed: envelope.sealed.clone(),
        })
        .collect();
    let identity = session_identity(session)?;
    // `share::accept` runs once: it checks the log and the typed code, and its state is the one kept below. A
    // retry after a failure halfway reuses the space that attempt kept instead of overwriting it (step 1 below).
    let accepted = {
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: now_ms(),
            random: &mut random,
        };
        share_accept(
            &whole.entries,
            &envelopes,
            &join,
            &identity,
            &account,
            code,
            None,
            &mut env,
        )
        .map_err(|error| error.code)?
    };
    let role_text = accepted.role.as_str().to_string();
    let writes = accepted.writes;
    let personal = session.personal_space.clone();
    // The kind names the space in its `sync.space` record, which only a pull brings. On a first attempt the kind
    // is pulled read-only into a throwaway clone of the accepted state (its cursor must not move past records the
    // kept state still has to pull and apply): a kind no record gives is the household `accept` defaults to, and
    // any other spelling is `bad-kind`. A space an earlier attempt already kept names its kind in its row.
    let kept = session.spaces.contains_key(space_id);
    let kind_text = if kept {
        let conn = db.lock().map_err(|_| STORE_FAILED)?;
        let row = store::load_space(&conn, space_id).map_err(|_| STORE_FAILED)?;
        row.map(|row| row.kind)
            .unwrap_or_else(|| "household".to_string())
    } else {
        let mut probe_state = accepted.state.clone();
        let mut probe_keyring = Keyring::of_identity(&identity);
        for epoch in accepted.keyring.epochs() {
            if let Some(keys) = accepted.keyring.epoch(epoch) {
                probe_keyring.set_epoch(
                    epoch,
                    crate::sync::engine::EpochKeys {
                        space_key: keys.space_key.clone(),
                        index_key: keys.index_key.clone(),
                    },
                );
            }
        }
        let mut random = OsRandom;
        let pulled = pull_settled(
            relay,
            space_id,
            &mut probe_state,
            &mut probe_keyring,
            &mut random,
        )
        .await;
        match pulled
            .iter()
            .find(|record| record.record_type == "sync.space" && record.id == "space")
            .and_then(|record| record_text(record, "kind"))
        {
            None => "household".to_string(),
            Some(kind @ ("household" | "summary")) => kind.to_string(),
            Some(_) => return Err("bad-kind"),
        }
    };
    if kind_text == "household"
        && writes
        && session.ledger_space != session.personal_space
        && session.ledger_space != space_id
    {
        return Err(ALREADY_IN_HOUSEHOLD);
    }
    // The empty-ledger rule guards the move itself: a retry whose ledger already switched asks nothing of it.
    if kind_text == "household" && writes && session.ledger_space != space_id {
        let empty = {
            let conn = db.lock().map_err(|_| STORE_FAILED)?;
            ledger_is_empty(&conn).map_err(|_| STORE_FAILED)?
        };
        if !empty {
            return Err(JOIN_NEEDS_EMPTY_LEDGER);
        }
    }
    // Each step checks its own end state, so a failure after any step leaves a retry that finishes the rest:
    // 1. Keep the space (a retry reuses the row an earlier attempt kept, and does not overwrite its state).
    if !kept {
        keep_space(
            db,
            session,
            space_id,
            &kind_text,
            accepted.state,
            accepted.keyring,
        )?;
    }
    // 2. `sync.joined` in the personal space, only if the personal space has none for this space yet.
    let has_joined = session
        .personal()
        .and_then(|space| space.state.record("sync.joined", space_id))
        .is_some_and(|record| !is_deleted_record(record));
    if !has_joined {
        let joined = joined_record(space_id, &join.genesis, &join.inviter, &kind_text)?;
        write_share_records(db, session, &personal, &[joined], now_ms())?;
    }
    // 3. A household this account writes moves the ledger: switch only if it is not this space yet, then write
    // the pointer only if the personal space's pointer does not already name this space.
    let mut ledger = false;
    if kind_text == "household" && writes {
        if session.ledger_space != space_id {
            switch_ledger(db, session, space_id)?;
        }
        let pointed = session
            .personal()
            .and_then(|space| space.state.record("sync.ledger", "ledger"))
            .is_some_and(|record| {
                !is_deleted_record(record)
                    && matches!(
                        record.fields.get("space_id"),
                        Some((JsonValue::Str(named), _)) if named == space_id
                    )
            });
        if !pointed {
            let pointer = ledger_record(space_id, &join.genesis)?;
            write_share_records(db, session, &personal, &[pointer], now_ms())?;
        }
        ledger = true;
    }
    // 4. The join row goes last: until here a failure leaves the retry this function can resume from.
    {
        let conn = db.lock().map_err(|_| STORE_FAILED)?;
        store::drop_join(&conn, space_id).map_err(|_| STORE_FAILED)?;
    }
    Ok(AcceptReply {
        space_id: space_id.to_string(),
        kind: kind_text,
        role: role_text,
        ledger,
    })
}
