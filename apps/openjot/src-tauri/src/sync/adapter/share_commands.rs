//! The sharing commands of the sync adapter (ADR 0010, decisions 2, 6, 7 and 8; `docs/sync-adapter.md`, "Sharing"):
//! creating a household or summary space, inviting, joining, checking requests, admitting, declining, accepting and
//! listing members and spaces. Each operation is an `async` function over `RelayPort + InviteRelay` that the Tauri
//! command and the headless phone (`phone.rs`) both call, as `commands.rs` does for turn-on and sync-now. Each answers
//! a JSON object with camelCase keys and fails with the operation's fixed code, never a relay's text or a record.
//!
//! The pure operations are in `engine/share/`; this file only does the I/O around them: the relay calls, the
//! `sync_spaces` and `sync_joins` rows, writing the share records into a space's engine state, and moving the ledger.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Mutex;

use rusqlite::Connection;
use serde::Serialize;
use serde_json::{Value, json};
use tauri::State;

use crate::db::DbState;
use crate::sync::adapter::driver::{WholeLog, code_of, pull_settled, read_whole_log};
use crate::sync::adapter::keys::identity_of;
use crate::sync::adapter::relay::{Failure, HttpRelay};
use crate::sync::adapter::relay_invites::InviteRelay;
use crate::sync::adapter::store::{self, JoinRow, SpaceRow};
use crate::sync::adapter::{OsRandom, Session, SyncService, SyncedSpace, now_ms};
use crate::sync::clock::FLOOR_CLOCK_SQL;
use crate::sync::core::base64url::from_base64url;
use crate::sync::core::bytes::{from_hex, to_hex};
use crate::sync::core::clock::tick;
use crate::sync::core::envelope::open_envelope;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_envelopes::Envelope;
use crate::sync::core::log_state::{PublicKeys, member_of};
use crate::sync::core::share_name::normalize_share_name;
use crate::sync::core::wire_invite_fields::InviteRole;
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::share::accept::accept as share_accept;
use crate::sync::engine::share::admit::admit as share_admit;
use crate::sync::engine::share::check_requests::{RequestVerdict, check_requests};
use crate::sync::engine::share::create_space::create_space as share_create_space;
use crate::sync::engine::share::invite::invite as share_invite;
use crate::sync::engine::share::join_request::{PendingJoin, join_request as share_join_request};
use crate::sync::engine::share::members::members as share_members;
use crate::sync::engine::share::{History, ShareRecord};
use crate::sync::engine::{Env, Input, Keyring, Output, RecordWire, step};
use crate::sync::store as sync_store;

const STORE_FAILED: &str = "store-failed";
const NO_SYNC_ACCOUNT: &str = "no-sync-account";
const SPACE_UNKNOWN: &str = "space-unknown";
const JOIN_MISSING: &str = "join-missing";
const INVITE_MISSING: &str = "invite-missing";
const INVITE_EXPIRED: &str = "invite-expired";
const BAD_ROLE: &str = "bad-role";
const BAD_HISTORY: &str = "bad-history";
const BAD_RECORD: &str = "bad-record";
const NOT_SET_UP: &str = "not-set-up";
const ALREADY_IN_HOUSEHOLD: &str = "already-in-household";
const JOIN_NEEDS_EMPTY_LEDGER: &str = "join-needs-empty-ledger";

/// The text a record holds in one field, or `None` when the field is missing, not text, or the record is a tombstone.
fn record_text<'a>(
    record: &'a crate::sync::core::merge::RecordState,
    name: &str,
) -> Option<&'a str> {
    if is_deleted_record(record) {
        return None;
    }
    match record.fields.get(name) {
        Some((JsonValue::Str(text), _)) => Some(text.as_str()),
        _ => None,
    }
}

/// True when a record's `deleted` field is set: how a delete travels, as its tombstone.
pub(crate) fn is_deleted_record(record: &crate::sync::core::merge::RecordState) -> bool {
    matches!(
        record.fields.get("deleted"),
        Some((JsonValue::Bool(true), _))
    )
}

/// The text a share record holds in one field.
fn share_text(record: &ShareRecord, name: &str) -> Option<String> {
    match record.values.iter().find(|(field, _)| field == name) {
        Some((_, JsonValue::Str(text))) => Some(text.clone()),
        _ => None,
    }
}

/// The account identity a session's keyring holds, or `not-set-up` when it holds none.
fn session_identity(
    session: &Session,
) -> Result<crate::sync::core::identity::Identity, &'static str> {
    session
        .personal()
        .and_then(|space| identity_of(&space.keyring))
        .ok_or(NOT_SET_UP)
}

/// The account's public keys, as a join request names them.
fn session_public_keys(session: &Session) -> Result<PublicKeys, &'static str> {
    let (x25519, ed25519) = session
        .personal()
        .and_then(|space| space.keyring.identity_public())
        .ok_or(NOT_SET_UP)?;
    Ok(PublicKeys {
        x25519: to_hex(x25519),
        ed25519: to_hex(ed25519),
    })
}

/// Feeds `wires` to one space's engine as one `local-records` batch, then saves that space's state. The device clock
/// of the space moves past every clock the batch carries (the engine's own rule), so the next tick is newer still.
fn feed_wires(
    db: &Mutex<Connection>,
    session: &mut Session,
    space_id: &str,
    wires: Vec<RecordWire>,
    at_ms: u64,
) -> Result<(), &'static str> {
    let (outputs, saved) = {
        let space = session.space_mut(space_id).ok_or(SPACE_UNKNOWN)?;
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: at_ms,
            random: &mut random,
        };
        let outputs = step(
            &mut space.state,
            &mut space.keyring,
            Input::LocalRecords { records: wires },
            &mut env,
        );
        let saved = serde_json::to_string(&space.state).map_err(|_| STORE_FAILED)?;
        (outputs, saved)
    };
    {
        let conn = db.lock().map_err(|_| STORE_FAILED)?;
        let tx = conn.unchecked_transaction().map_err(|_| STORE_FAILED)?;
        store::save_state(&tx, space_id, &saved).map_err(|_| STORE_FAILED)?;
        tx.commit().map_err(|_| STORE_FAILED)?;
    }
    if outputs
        .iter()
        .any(|output| matches!(output, Output::LocalRefused { .. } | Output::Problem { .. }))
    {
        return Err(BAD_RECORD);
    }
    Ok(())
}

/// Writes share records into a space (ADR 0010, decision 6): each field of each record carries a fresh tick of that
/// space's device clock, the batch goes to the space's engine as one `local-records`, and the state is saved. The
/// next run pushes them. A record the engine refuses is `bad-record`; the records before it stay written.
pub fn write_share_records(
    db: &Mutex<Connection>,
    session: &mut Session,
    space_id: &str,
    records: &[ShareRecord],
    at_ms: u64,
) -> Result<(), &'static str> {
    let mut clock = session
        .space(space_id)
        .ok_or(SPACE_UNKNOWN)?
        .state
        .clock
        .clone();
    let mut wires = Vec::with_capacity(records.len());
    for record in records {
        let mut fields: BTreeMap<String, (Value, String)> = BTreeMap::new();
        for (name, value) in &record.values {
            clock = tick(&clock, at_ms as f64).map_err(|error| error.code.as_str())?;
            fields.insert(name.clone(), (to_serde(value), clock.clone()));
        }
        wires.push(RecordWire {
            record_type: record.record_type.clone(),
            id: record.id.clone(),
            fields,
        });
    }
    feed_wires(db, session, space_id, wires, at_ms)
}

/// Deletes a share record from a space: a tombstone through the same path as a write (the mapper's form: every field
/// the record holds, at a fresh tick each, and `deleted: true` at a fresh tick). A record this phone does not hold
/// still gets its tombstone, so the delete reaches a phone that does.
pub fn delete_share_record(
    db: &Mutex<Connection>,
    session: &mut Session,
    space_id: &str,
    record_type: &str,
    id: &str,
    at_ms: u64,
) -> Result<(), &'static str> {
    let (existing, mut clock) = {
        let space = session.space(space_id).ok_or(SPACE_UNKNOWN)?;
        (
            space.state.record(record_type, id).cloned(),
            space.state.clock.clone(),
        )
    };
    let mut fields: BTreeMap<String, (Value, String)> = BTreeMap::new();
    if let Some(record) = &existing {
        for (name, (value, _)) in &record.fields {
            if name == "deleted" {
                continue;
            }
            clock = tick(&clock, at_ms as f64).map_err(|error| error.code.as_str())?;
            fields.insert(name.clone(), (to_serde(value), clock.clone()));
        }
    }
    clock = tick(&clock, at_ms as f64).map_err(|error| error.code.as_str())?;
    fields.insert("deleted".to_string(), (json!(true), clock));
    feed_wires(
        db,
        session,
        space_id,
        vec![RecordWire {
            record_type: record_type.to_string(),
            id: id.to_string(),
            fields,
        }],
        at_ms,
    )
}

/// Moves the ledger to `to` (ADR 0010, decision 7): in one database transaction the stored `ledger_space` and then
/// the session's name the new space. Nothing is copied from the old space's engine state: the new space's state is
/// the one `create_space` or `accept` made, which holds no ledger records, and the next run's `local-records` hands
/// the mapper's records to it, so it takes them all as dirty and its pull merges the household's records by clock.
pub fn switch_ledger(
    db: &Mutex<Connection>,
    session: &mut Session,
    to: &str,
) -> Result<(), &'static str> {
    {
        let conn = db.lock().map_err(|_| STORE_FAILED)?;
        let tx = conn.unchecked_transaction().map_err(|_| STORE_FAILED)?;
        let changed = tx
            .execute(
                "UPDATE sync_engine SET ledger_space = ?1 WHERE id = 1",
                rusqlite::params![to],
            )
            .map_err(|_| STORE_FAILED)?;
        if changed != 1 {
            return Err(STORE_FAILED);
        }
        tx.commit().map_err(|_| STORE_FAILED)?;
    }
    session.ledger_space = to.to_string();
    Ok(())
}

/// True when the ledger is empty: no row of `sync_rows` carries a clock other than the floor (`FLOOR_CLOCK_SQL`), and
/// no field clock does either, so only seeded rows count as empty (ADR 0010, decision 7: OpenJot joins a household
/// only with an empty ledger).
pub fn ledger_is_empty(conn: &Connection) -> Result<bool, String> {
    let sql = format!(
        "SELECT EXISTS (
            SELECT 1 FROM sync_rows
             WHERE base_hlc <> {FLOOR_CLOCK_SQL}
                OR (deleted_hlc IS NOT NULL AND deleted_hlc <> {FLOOR_CLOCK_SQL})
            UNION ALL
            SELECT 1 FROM sync_field_clocks WHERE hlc <> {FLOOR_CLOCK_SQL})"
    );
    let carries: i64 = conn
        .query_row(&sql, [], |row| row.get(0))
        .map_err(|e| format!("read the ledger clocks: {e}"))?;
    Ok(carries == 0)
}

/// The `sync.joined` record a personal space holds for a space it confirmed (ADR 0010, decision 6).
fn joined_record(
    space_id: &str,
    genesis: &str,
    inviter: &str,
    kind: &str,
) -> Result<ShareRecord, &'static str> {
    ShareRecord::new(
        "sync.joined",
        space_id,
        vec![
            ("genesis".to_string(), JsonValue::Str(genesis.to_string())),
            ("inviter".to_string(), JsonValue::Str(inviter.to_string())),
            ("kind".to_string(), JsonValue::Str(kind.to_string())),
        ],
    )
    .map_err(|error| error.code)
}

/// The `sync.ledger` record a personal space holds, naming the household that holds the account's ledger.
fn ledger_record(space_id: &str, genesis: &str) -> Result<ShareRecord, &'static str> {
    ShareRecord::new(
        "sync.ledger",
        "ledger",
        vec![
            ("space_id".to_string(), JsonValue::Str(space_id.to_string())),
            ("genesis".to_string(), JsonValue::Str(genesis.to_string())),
        ],
    )
    .map_err(|error| error.code)
}

/// Puts a `sync_spaces` row in the database and the space in the session, for a space just made or accepted. The row
/// is written first, so `write_share_records` always finds the row its state save needs.
fn keep_space(
    db: &Mutex<Connection>,
    session: &mut Session,
    space_id: &str,
    kind: &str,
    state: crate::sync::engine::EngineState,
    keyring: Keyring,
) -> Result<(), &'static str> {
    let saved = serde_json::to_string(&state).map_err(|_| STORE_FAILED)?;
    {
        let conn = db.lock().map_err(|_| STORE_FAILED)?;
        store::put_space(
            &conn,
            &SpaceRow {
                space_id: space_id.to_string(),
                kind: kind.to_string(),
                engine_json: Some(saved),
            },
        )
        .map_err(|_| STORE_FAILED)?;
    }
    session
        .spaces
        .insert(space_id.to_string(), SyncedSpace { state, keyring });
    Ok(())
}

/// Adopts a whole log into a space's state in memory and saves it (the admit retry after a `409`: the local log is
/// behind the relay's, so the entry is written again over the fresh head).
fn adopt_whole_log(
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
                    epoch: json!(envelope.epoch),
                    envelope: json!(crate::sync::core::base64url::to_base64url(&envelope.sealed)),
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

/// What creating a space answers.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateReply {
    pub space_id: String,
    pub kind: String,
    pub name: String,
}

/// What inviting answers. The `link` carries the invite secret, so `Debug` leaves it out.
#[derive(Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InviteReply {
    pub link: String,
    pub invite_id: String,
    pub role: String,
    pub history: String,
    pub expires_at: i64,
}

impl std::fmt::Debug for InviteReply {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("InviteReply")
            .field("invite_id", &self.invite_id)
            .field("role", &self.role)
            .field("history", &self.history)
            .field("expires_at", &self.expires_at)
            .finish_non_exhaustive()
    }
}

/// What sending a join request answers.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JoinReply {
    pub space_id: String,
    pub status: &'static str,
    pub safety_code: String,
}

/// One checked join request, as the requests screen shows it. `status` is `ready`, `unknown`, `expired` or `cleared`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestView {
    pub invite_id: String,
    pub space_id: String,
    pub status: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub account_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub safety_code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub role: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub history: Option<String>,
}

/// What admitting answers.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdmitReply {
    pub space_id: String,
    pub invite_id: String,
    pub account_id: String,
}

/// What declining answers.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeclineReply {
    pub invite_id: String,
    pub space_id: String,
    pub deleted: bool,
}

/// What accepting answers. `ledger` says whether the account's ledger moved to the space.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AcceptReply {
    pub space_id: String,
    pub kind: String,
    pub role: String,
    pub ledger: bool,
}

/// One member, as the members screen shows it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemberView {
    pub account_id: String,
    pub role: String,
    pub name: Option<String>,
    pub safety_code: String,
    pub you: bool,
}

/// One space in the spaces list. `name` and `kind` come from the space's `sync.space` record and are `null` when it
/// is not readable yet; `waiting` is what a run learned about a pending join, or `null`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpaceView {
    pub space_id: String,
    pub kind: Option<String>,
    pub name: Option<String>,
    pub role: Option<String>,
    pub members: usize,
    pub ledger: bool,
    pub waiting: Option<Value>,
}

/// Creates a household or summary space (`sync_space_create`): the space goes to the relay, its `sync.space` and
/// creator's `sync.card` records are written into it, and `sync.joined` into the personal space. A household also
/// moves the ledger here: refused `already-in-household` when the ledger is not in the personal space, and the
/// `sync.ledger` pointer is written into the personal space last, so the account's other devices switch only to a
/// seeded space (ADR 0010, decision 7).
pub async fn create_space<R: InviteRelay>(
    db: &Mutex<Connection>,
    session: &mut Session,
    relay: &R,
    kind: &str,
    name: &str,
    my_name: &str,
    summaries: Option<Vec<String>>,
) -> Result<CreateReply, &'static str> {
    if kind == "household" && session.ledger_space != session.personal_space {
        return Err(ALREADY_IN_HOUSEHOLD);
    }
    let identity = session_identity(session)?;
    let summary_names: Option<Vec<&str>> = summaries
        .as_ref()
        .map(|names| names.iter().map(String::as_str).collect::<Vec<&str>>());
    let created = {
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: now_ms(),
            random: &mut random,
        };
        share_create_space(
            &session.account_id,
            &identity,
            kind,
            name,
            my_name,
            summary_names.as_deref(),
            &mut env,
        )
        .map_err(|error| error.code)?
    };
    relay
        .create_space(&created.body)
        .await
        .map_err(|failure| code_of(&failure))?;
    let space_id = created.space_id.clone();
    let space_record = created.records.first().ok_or(BAD_RECORD)?;
    let kind_text = share_text(space_record, "kind").ok_or(BAD_RECORD)?;
    let name_text = share_text(space_record, "name").ok_or(BAD_RECORD)?;
    let genesis = share_text(&created.joined, "genesis").ok_or(BAD_RECORD)?;
    let personal = session.personal_space.clone();
    keep_space(
        db,
        session,
        &space_id,
        &kind_text,
        created.state,
        created.keyring,
    )?;
    write_share_records(db, session, &space_id, &created.records, now_ms())?;
    write_share_records(db, session, &personal, &[created.joined], now_ms())?;
    if kind_text == "household" {
        switch_ledger(db, session, &space_id)?;
        let pointer = ledger_record(&space_id, &genesis)?;
        write_share_records(db, session, &personal, &[pointer], now_ms())?;
    }
    Ok(CreateReply {
        space_id,
        kind: kind_text,
        name: name_text,
    })
}

/// Invites someone to a space (`sync_invite`): the invite is registered on the relay and its `sync.invite` record is
/// written into the personal space, which is where the inviter's device later trusts the role and history from
/// (ADR 0010, decisions 3 and 6). The record is pushed by the next run.
pub async fn invite_member<R: InviteRelay>(
    db: &Mutex<Connection>,
    session: &mut Session,
    relay: &R,
    space_id: &str,
    role: Option<String>,
    history: Option<String>,
) -> Result<InviteReply, &'static str> {
    let role = match role.as_deref() {
        None => None,
        Some(text) => Some(InviteRole::parse(text).ok_or(BAD_ROLE)?),
    };
    let history = match history.as_deref() {
        None => None,
        Some(text) => Some(History::parse(text).ok_or(BAD_HISTORY)?),
    };
    let invitation = {
        let space = session.space(space_id).ok_or(SPACE_UNKNOWN)?;
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: now_ms(),
            random: &mut random,
        };
        share_invite(
            &space.state,
            &space.keyring,
            &session.account_id.clone(),
            role,
            history,
            &session.origin.clone(),
            &mut env,
        )
        .map_err(|error| error.code)?
    };
    let created = relay
        .create_invite(space_id, &invitation.body)
        .await
        .map_err(|failure| code_of(&failure))?;
    let role_text = share_text(&invitation.record, "role").ok_or(BAD_RECORD)?;
    let history_text = share_text(&invitation.record, "history").ok_or(BAD_RECORD)?;
    let personal = session.personal_space.clone();
    write_share_records(db, session, &personal, &[invitation.record], now_ms())?;
    Ok(InviteReply {
        link: invitation.link,
        invite_id: invitation.invite_id,
        role: role_text,
        history: history_text,
        expires_at: created.body.expires_at,
    })
}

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

/// The verdicts on the open invites' join requests, as views (`sync_requests`): for each space where this account is
/// owner or admin, the relay's listing is checked against the personal space's own `sync.invite` records, and a
/// request whose MAC or card fails (`cleared`) is deleted on the relay so the invite can take another.
pub async fn requests<R: InviteRelay>(
    session: &mut Session,
    relay: &R,
) -> Result<Vec<RequestView>, &'static str> {
    let account = session.account_id.clone();
    let personal_id = session.personal_space.clone();
    let space_ids: Vec<String> = session
        .spaces
        .iter()
        .filter(|(id, space)| **id != personal_id && space.state.administers(&account))
        .map(|(id, _)| id.clone())
        .collect();
    let mut views = Vec::new();
    for space_id in space_ids {
        let listing = relay
            .list_invites(&space_id)
            .await
            .map_err(|failure| code_of(&failure))?
            .body;
        let verdicts = {
            let personal = session
                .space(&personal_id)
                .ok_or(SPACE_UNKNOWN)?
                .state
                .clone();
            check_requests(&personal, &listing, now_ms())
        };
        for verdict in verdicts {
            match verdict {
                RequestVerdict::Ready(ready) => views.push(RequestView {
                    invite_id: ready.invite_id,
                    space_id: ready.space_id,
                    status: "ready",
                    account_id: Some(ready.account_id),
                    name: Some(ready.name),
                    safety_code: Some(ready.safety_code),
                    role: Some(ready.role.as_str().to_string()),
                    history: Some(ready.history.as_str().to_string()),
                }),
                RequestVerdict::Unknown { invite_id } => views.push(RequestView {
                    invite_id,
                    space_id: space_id.clone(),
                    status: "unknown",
                    account_id: None,
                    name: None,
                    safety_code: None,
                    role: None,
                    history: None,
                }),
                RequestVerdict::Expired { invite_id } => views.push(RequestView {
                    invite_id,
                    space_id: space_id.clone(),
                    status: "expired",
                    account_id: None,
                    name: None,
                    safety_code: None,
                    role: None,
                    history: None,
                }),
                RequestVerdict::Cleared { invite_id } => {
                    // A request the relay will not clear is skipped; listing the rest goes on.
                    if relay.delete_join(&space_id, &invite_id).await.is_err() {
                        continue;
                    }
                    views.push(RequestView {
                        invite_id,
                        space_id: space_id.clone(),
                        status: "cleared",
                        account_id: None,
                        name: None,
                        safety_code: None,
                        role: None,
                        history: None,
                    });
                }
            }
        }
    }
    Ok(views)
}

/// The space an invite record in the personal space names, or `invite-missing` when this device holds no readable
/// record for the invite (or it is a tombstone).
fn invite_space(session: &Session, invite_id: &str) -> Result<String, &'static str> {
    let record = session
        .personal()
        .and_then(|space| space.state.record("sync.invite", invite_id))
        .ok_or(INVITE_MISSING)?;
    record_text(record, "space_id")
        .map(str::to_string)
        .ok_or(INVITE_MISSING)
}

/// Opens this account's own envelope of the epoch an `add` started, and adopts the appended entry into the space's
/// state. `share::admit` only writes the entry; the author's keyring learns the new epoch from the envelope the
/// entry sealed to it, against the entry's own key commitment. Without this the admitting phone could never read
/// the new member's records under the new epoch. The state is saved with the envelope it kept, as `accept` keeps
/// its own.
fn open_own_epoch_and_adopt(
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

/// The space's own records this phone holds — its `sync.space` and every `sync.card`, tombstones aside — as share
/// records with the same values, sorted by type then id. A `from-now` admit rewrites them under the new epoch (see
/// `admit`), so the new member can read the space's name and the other members' names (ADR 0004, decision 4).
fn rewritten_records(
    session: &Session,
    space_id: &str,
) -> Result<Vec<ShareRecord>, &'static str> {
    let space = session.space(space_id).ok_or(SPACE_UNKNOWN)?;
    let mut records: Vec<ShareRecord> = Vec::new();
    for record in &space.state.records {
        if record.record_type != "sync.space" && record.record_type != "sync.card" {
            continue;
        }
        if is_deleted_record(record) {
            continue;
        }
        let values: Vec<(String, JsonValue)> = record
            .fields
            .iter()
            .filter(|(name, _)| name.as_str() != "deleted")
            .map(|(name, (value, _))| (name.clone(), value.clone()))
            .collect();
        records.push(
            ShareRecord::new(&record.record_type, &record.id, values)
                .map_err(|error| error.code)?,
        );
    }
    records.sort_by(|a, b| a.record_type.cmp(&b.record_type).then(a.id.cmp(&b.id)));
    Ok(records)
}

/// Admits a checked join request (`sync_admit`): the requests are re-listed and re-checked as `sync_requests` does,
/// the `add` entry is appended (on a `409` the log is re-read and the entry written once more over the fresh head),
/// the new member's `sync.card` goes into the space, the `sync.invite` record is deleted, and the invite is deleted
/// on the relay (a `404` there is fine: an `add` already dropped it). With `history: from-now` the `add` starts a
/// new epoch the new member alone of the newcomers holds, so the space's own records this phone holds (its
/// `sync.space` and every `sync.card`) are rewritten with the same values at fresh ticks in the same batch as the
/// new member's card: sealed under the new epoch, the new member can read the space's name and the others' names.
pub async fn admit<R: InviteRelay>(
    db: &Mutex<Connection>,
    session: &mut Session,
    relay: &R,
    invite_id: &str,
    code: &str,
) -> Result<AdmitReply, &'static str> {
    let space_id = invite_space(session, invite_id)?;
    let account = session.account_id.clone();
    let personal_id = session.personal_space.clone();
    let listing = relay
        .list_invites(&space_id)
        .await
        .map_err(|failure| code_of(&failure))?
        .body;
    let verdicts = {
        let personal = session
            .space(&personal_id)
            .ok_or(SPACE_UNKNOWN)?
            .state
            .clone();
        check_requests(&personal, &listing, now_ms())
    };
    let ready = verdicts
        .iter()
        .find_map(|verdict| match verdict {
            RequestVerdict::Ready(ready) if ready.invite_id == invite_id => Some(ready.clone()),
            _ => None,
        })
        .ok_or_else(|| {
            if verdicts.iter().any(|verdict| {
                matches!(verdict, RequestVerdict::Expired { invite_id: id } if id == invite_id)
            }) {
                INVITE_EXPIRED
            } else {
                INVITE_MISSING
            }
        })?;
    // The relay answers a `409` on a log append as `relay-refused` (`relay.rs`'s mapping outside a push), so that
    // refusal from `append_log` is the retry's cue: adopt the relay's log, then write the entry again over its head.
    let mut admission = None;
    for attempt in 0..2 {
        let made = {
            let space = session.space(&space_id).ok_or(SPACE_UNKNOWN)?;
            let mut random = OsRandom;
            let mut env = Env {
                now_ms: now_ms(),
                random: &mut random,
            };
            share_admit(
                &space.state,
                &space.keyring,
                &account,
                &ready,
                code,
                &mut env,
            )
            .map_err(|error| error.code)?
        };
        match relay.append_log(&space_id, &made.body).await {
            Ok(_) => {
                admission = Some(made);
                break;
            }
            Err(Failure::Refused("relay-refused")) if attempt == 0 => {
                let whole = read_whole_log(relay, &space_id)
                    .await
                    .map_err(|failure| code_of(&failure))?;
                adopt_whole_log(db, session, &space_id, &whole)?;
            }
            Err(failure) => return Err(code_of(&failure)),
        }
    }
    let admission = admission.ok_or(STORE_FAILED)?;
    open_own_epoch_and_adopt(db, session, &space_id, &admission.body)?;
    let mut batch: Vec<ShareRecord> = Vec::new();
    if ready.history.as_str() == "from-now" {
        batch.extend(rewritten_records(session, &space_id)?);
    }
    batch.push(admission.card);
    write_share_records(db, session, &space_id, &batch, now_ms())?;
    delete_share_record(
        db,
        session,
        &personal_id,
        "sync.invite",
        invite_id,
        now_ms(),
    )?;
    match relay.delete_invite(&space_id, invite_id).await {
        Ok(_) | Err(Failure::Refused("invite-missing")) => {}
        Err(failure) => return Err(code_of(&failure)),
    }
    Ok(AdmitReply {
        space_id,
        invite_id: invite_id.to_string(),
        account_id: ready.account_id,
    })
}

/// Declines or cancels an invite (`sync_decline`): the invite is deleted on the relay and its `sync.invite` record
/// is deleted here. An invite the relay no longer holds (`invite-missing`) is still declined locally.
pub async fn decline<R: InviteRelay>(
    db: &Mutex<Connection>,
    session: &mut Session,
    relay: &R,
    invite_id: &str,
) -> Result<DeclineReply, &'static str> {
    let space_id = invite_space(session, invite_id)?;
    match relay.delete_invite(&space_id, invite_id).await {
        Ok(_) | Err(Failure::Refused("invite-missing")) => {}
        Err(failure) => return Err(code_of(&failure)),
    }
    let personal = session.personal_space.clone();
    delete_share_record(db, session, &personal, "sync.invite", invite_id, now_ms())?;
    Ok(DeclineReply {
        invite_id: invite_id.to_string(),
        space_id,
        deleted: true,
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
            .and_then(|value| value.get("role").and_then(Value::as_str).map(str::to_string));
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
        row.map(|row| row.kind).unwrap_or_else(|| "household".to_string())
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

/// The members of a space (`sync_members`), from its log's roles and its `sync.card` records.
pub fn members(session: &Session, space_id: &str) -> Result<Vec<MemberView>, &'static str> {
    let space = session.space(space_id).ok_or(SPACE_UNKNOWN)?;
    let views = share_members(&space.state, &session.account_id).map_err(|error| error.code)?;
    Ok(views
        .into_iter()
        .map(|view| MemberView {
            account_id: view.account_id,
            role: view.role.as_str().to_string(),
            name: view.name,
            safety_code: view.safety_code,
            you: view.you,
        })
        .collect())
}

/// What a run learned about a pending join, read from its `waiting_json` (`{inviterName, inviterSafetyCode, role}`),
/// or `None` when it learned nothing yet.
fn waiting_of(join: &JoinRow) -> Option<Value> {
    let text = join.waiting_json.as_ref()?;
    serde_json::from_str::<Value>(text).ok()
}

/// Lists every space the phone knows (`sync_spaces`): each kept space (personal first, then by space id) with the
/// name and kind its `sync.space` record gives (`null` until that record is readable), this account's role and the
/// member count from its log, whether it is the ledger space, and any pending join's waiting details; then each
/// pending join with no kept space yet. With no session (Sync off or locked) only the pending joins are listed, and
/// a phone that never joined anything answers an empty list.
pub fn spaces_list(
    db: &Mutex<Connection>,
    session: Option<&Session>,
) -> Result<Vec<SpaceView>, &'static str> {
    let joins = {
        let conn = db.lock().map_err(|_| STORE_FAILED)?;
        store::load_joins(&conn).map_err(|_| STORE_FAILED)?
    };
    let mut views = Vec::new();
    let mut seen: BTreeSet<String> = BTreeSet::new();
    if let Some(session) = session {
        let mut ids: Vec<String> = Vec::new();
        if session.spaces.contains_key(&session.personal_space) {
            ids.push(session.personal_space.clone());
        }
        for id in session.spaces.keys() {
            if !seen.contains(id) && Some(id.as_str()) != Some(session.personal_space.as_str()) {
                ids.push(id.clone());
            }
            seen.insert(id.clone());
        }
        for id in ids {
            let Some(space) = session.space(&id) else {
                continue;
            };
            let space_record = space.state.record("sync.space", "space");
            let (kind, name) = match space_record {
                Some(record) => (
                    record_text(record, "kind").map(str::to_string),
                    record_text(record, "name").map(str::to_string),
                ),
                None => (None, None),
            };
            let waiting = joins
                .iter()
                .find(|join| join.space_id == id)
                .and_then(waiting_of);
            views.push(SpaceView {
                role: member_of(&space.state.log_state, &session.account_id)
                    .map(|member| member.role.as_str().to_string()),
                members: space.state.log_state.members.len(),
                ledger: id == session.ledger_space,
                space_id: id,
                kind,
                name,
                waiting,
            });
        }
    }
    for join in &joins {
        if seen.contains(&join.space_id) {
            continue;
        }
        seen.insert(join.space_id.clone());
        let waiting = waiting_of(join);
        let role = waiting
            .as_ref()
            .and_then(|value| value.get("role"))
            .and_then(Value::as_str)
            .map(str::to_string);
        views.push(SpaceView {
            space_id: join.space_id.clone(),
            kind: None,
            name: None,
            role,
            members: 0,
            ledger: session.is_some_and(|session| session.ledger_space == join.space_id),
            waiting,
        });
    }
    Ok(views)
}

/// `sync_space_create` through the relay `relay_of` builds.
pub(crate) async fn create_space_command<R: InviteRelay>(
    db: &Mutex<Connection>,
    service: &SyncService,
    kind: String,
    name: String,
    my_name: String,
    summaries: Option<Vec<String>>,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<CreateReply, &'static str> {
    let mut slot = service.session.lock().await;
    let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
    let relay = relay_of(
        &session.origin,
        session.token.as_ref().map(|token| token.as_str()),
    )?;
    create_space(db, session, &relay, &kind, &name, &my_name, summaries).await
}

/// `sync_invite` through the relay `relay_of` builds.
pub(crate) async fn invite_command<R: InviteRelay>(
    db: &Mutex<Connection>,
    service: &SyncService,
    space_id: String,
    role: Option<String>,
    history: Option<String>,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<InviteReply, &'static str> {
    let mut slot = service.session.lock().await;
    let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
    let relay = relay_of(
        &session.origin,
        session.token.as_ref().map(|token| token.as_str()),
    )?;
    invite_member(db, session, &relay, &space_id, role, history).await
}

/// `sync_join_space` through the relay `relay_of` builds.
pub(crate) async fn join_space_command<R: InviteRelay>(
    db: &Mutex<Connection>,
    service: &SyncService,
    link: String,
    my_name: String,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<JoinReply, &'static str> {
    let mut slot = service.session.lock().await;
    let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
    let relay = relay_of(
        &session.origin,
        session.token.as_ref().map(|token| token.as_str()),
    )?;
    join_space(db, session, &relay, &link, &my_name).await
}

/// `sync_requests` through the relay `relay_of` builds.
pub(crate) async fn requests_command<R: InviteRelay>(
    _db: &Mutex<Connection>,
    service: &SyncService,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<Vec<RequestView>, &'static str> {
    let mut slot = service.session.lock().await;
    let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
    let relay = relay_of(
        &session.origin,
        session.token.as_ref().map(|token| token.as_str()),
    )?;
    requests(session, &relay).await
}

/// `sync_admit` through the relay `relay_of` builds.
pub(crate) async fn admit_command<R: InviteRelay>(
    db: &Mutex<Connection>,
    service: &SyncService,
    invite_id: String,
    code: String,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<AdmitReply, &'static str> {
    let mut slot = service.session.lock().await;
    let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
    let relay = relay_of(
        &session.origin,
        session.token.as_ref().map(|token| token.as_str()),
    )?;
    admit(db, session, &relay, &invite_id, &code).await
}

/// `sync_decline` through the relay `relay_of` builds.
pub(crate) async fn decline_command<R: InviteRelay>(
    db: &Mutex<Connection>,
    service: &SyncService,
    invite_id: String,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<DeclineReply, &'static str> {
    let mut slot = service.session.lock().await;
    let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
    let relay = relay_of(
        &session.origin,
        session.token.as_ref().map(|token| token.as_str()),
    )?;
    decline(db, session, &relay, &invite_id).await
}

/// `sync_accept` through the relay `relay_of` builds.
pub(crate) async fn accept_command<R: InviteRelay>(
    db: &Mutex<Connection>,
    service: &SyncService,
    space_id: String,
    code: String,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<AcceptReply, &'static str> {
    let mut slot = service.session.lock().await;
    let session = slot.as_mut().ok_or(NO_SYNC_ACCOUNT)?;
    let relay = relay_of(
        &session.origin,
        session.token.as_ref().map(|token| token.as_str()),
    )?;
    accept(db, session, &relay, &space_id, &code).await
}

fn str_error(code: &'static str) -> String {
    code.to_string()
}

/// Creates a household or summary space (`sync_space_create`).
#[tauri::command]
pub async fn sync_space_create(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    kind: String,
    name: String,
    my_name: String,
    summaries: Option<Vec<String>>,
) -> Result<CreateReply, String> {
    create_space_command(
        &db.0,
        &service,
        kind,
        name,
        my_name,
        summaries,
        HttpRelay::new,
    )
    .await
    .map_err(str_error)
}

/// Lists every space the phone knows (`sync_spaces`).
#[tauri::command]
pub async fn sync_spaces(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
) -> Result<Vec<SpaceView>, String> {
    let slot = service.session.lock().await;
    spaces_list(&db.0, slot.as_ref()).map_err(str_error)
}

/// Invites someone to a space (`sync_invite`).
#[tauri::command]
pub async fn sync_invite(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    space_id: String,
    role: Option<String>,
    history: Option<String>,
) -> Result<InviteReply, String> {
    invite_command(&db.0, &service, space_id, role, history, HttpRelay::new)
        .await
        .map_err(str_error)
}

/// Sends a join request for the invite a link names (`sync_join_space`).
#[tauri::command]
pub async fn sync_join_space(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    link: String,
    my_name: String,
) -> Result<JoinReply, String> {
    join_space_command(&db.0, &service, link, my_name, HttpRelay::new)
        .await
        .map_err(str_error)
}

/// Checks the open invites' join requests (`sync_requests`).
#[tauri::command]
pub async fn sync_requests(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
) -> Result<Vec<RequestView>, String> {
    requests_command(&db.0, &service, HttpRelay::new)
        .await
        .map_err(str_error)
}

/// Admits a checked join request (`sync_admit`).
#[tauri::command]
pub async fn sync_admit(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    invite_id: String,
    code: String,
) -> Result<AdmitReply, String> {
    admit_command(&db.0, &service, invite_id, code, HttpRelay::new)
        .await
        .map_err(str_error)
}

/// Declines or cancels an invite (`sync_decline`).
#[tauri::command]
pub async fn sync_decline(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    invite_id: String,
) -> Result<DeclineReply, String> {
    decline_command(&db.0, &service, invite_id, HttpRelay::new)
        .await
        .map_err(str_error)
}

/// Accepts a join the person confirmed (`sync_accept`).
#[tauri::command]
pub async fn sync_accept(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    space_id: String,
    code: String,
) -> Result<AcceptReply, String> {
    accept_command(&db.0, &service, space_id, code, HttpRelay::new)
        .await
        .map_err(str_error)
}

/// The members of a space (`sync_members`).
#[tauri::command]
pub async fn sync_members(
    _db: State<'_, DbState>,
    service: State<'_, SyncService>,
    space_id: String,
) -> Result<Vec<MemberView>, String> {
    let slot = service.session.lock().await;
    let session = slot.as_ref().ok_or_else(|| str_error(NO_SYNC_ACCOUNT))?;
    members(session, &space_id).map_err(str_error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::adapter::store::{PERSONAL, Row};

    #[test]
    fn an_invite_reply_debug_never_shows_the_link_secret() {
        let reply = InviteReply {
            link: "https://trajectonomics.com/join#s=aa&k=the-secret".to_string(),
            invite_id: "bb".repeat(16),
            role: "writer".to_string(),
            history: "all".to_string(),
            expires_at: 42,
        };
        let shown = format!("{reply:?}");
        assert!(!shown.contains("the-secret"), "Debug shows the secret: {shown}");
        assert!(shown.contains("InviteReply"), "{shown}");
    }
    use crate::sync::engine::Keyring;
    use crate::sync::engine::setup;
    use std::collections::BTreeMap;

    const AT_MS: u64 = 1_800_000_000_000;

    /// A database with the adapter's tables and one device row naming `ledger`, and the sync side tables.
    fn memory_with_ledger(ledger: &str) -> Mutex<Connection> {
        let mut conn = Connection::open_in_memory().unwrap();
        store::create_table(&conn).unwrap();
        sync_store::install(&conn).unwrap();
        store::put(
            &conn,
            &Row {
                relay_url: "https://relay.test".to_string(),
                account_id: "acct_share_unit".to_string(),
                bundle_json: None,
                last_run_at: None,
                ledger_space: Some(ledger.to_string()),
            },
        )
        .unwrap();
        Mutex::new(conn)
    }

    /// The session a phone makes when it turns Sync on, over `db`'s personal row for its space.
    fn turned_on_session(db: &Mutex<Connection>) -> Session {
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: 0,
            random: &mut random,
        };
        let turn = setup::turn_on("acct_share_unit", "correct horse battery", &mut env).unwrap();
        let personal = turn.state.space_id.clone();
        {
            let conn = db.lock().unwrap();
            store::put_space(
                &conn,
                &SpaceRow {
                    space_id: personal.clone(),
                    kind: PERSONAL.to_string(),
                    engine_json: Some(serde_json::to_string(&turn.state).unwrap()),
                },
            )
            .unwrap();
        }
        Session {
            account_id: "acct_share_unit".to_string(),
            origin: "https://relay.test".to_string(),
            token: None,
            ledger_space: personal.clone(),
            personal_space: personal.clone(),
            spaces: BTreeMap::from([(
                personal,
                SyncedSpace {
                    state: turn.state,
                    keyring: turn.keyring,
                },
            )]),
            problem: None,
            notice: None,
            warnings: Vec::new(),
            last_run_at: None,
        }
    }

    #[test]
    fn only_seeded_rows_count_as_an_empty_ledger() {
        let floor = "00000000000000000000000000000000";
        let db = memory_with_ledger("space_x");
        let conn = db.lock().unwrap();
        assert!(ledger_is_empty(&conn).unwrap(), "no rows at all");
        conn.execute(
            "INSERT INTO sync_rows (tbl, row_id, base_hlc) VALUES ('tags', 'seed1', ?1)",
            [floor],
        )
        .unwrap();
        assert!(ledger_is_empty(&conn).unwrap(), "a seeded row only");
        conn.execute(
            "INSERT INTO sync_field_clocks (tbl, row_id, field, hlc) VALUES ('tags', 'seed1', 'name', ?1)",
            ["0000018bcfe568000000000000000001"],
        )
        .unwrap();
        assert!(
            !ledger_is_empty(&conn).unwrap(),
            "an edited field is not a seed"
        );
        conn.execute("DELETE FROM sync_field_clocks", []).unwrap();
        conn.execute(
            "UPDATE sync_rows SET base_hlc = '0000018bcfe568000000000000000001' WHERE row_id = 'seed1'",
            [],
        )
        .unwrap();
        assert!(
            !ledger_is_empty(&conn).unwrap(),
            "a row past the floor is not empty"
        );
    }

    #[test]
    fn switching_the_ledger_updates_the_row_and_the_session_together() {
        let db = memory_with_ledger("space_old");
        let mut session = turned_on_session(&db);
        // The stored row above names a space this session does not hold; the switch only renames.
        switch_ledger(&db, &mut session, "space_new").unwrap();
        assert_eq!(session.ledger_space, "space_new");
        let conn = db.lock().unwrap();
        assert_eq!(
            store::load(&conn).unwrap().unwrap().ledger_space.as_deref(),
            Some("space_new")
        );
    }

    #[test]
    fn a_share_record_is_written_dirty_and_saved_and_its_delete_is_a_tombstone() {
        let db = memory_with_ledger("space_x");
        let mut session = turned_on_session(&db);
        let personal = session.personal_space.clone();
        let joined = ShareRecord::new(
            "sync.joined",
            &"aa".repeat(16),
            vec![
                (
                    "genesis".to_string(),
                    JsonValue::Str("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA".to_string()),
                ),
                (
                    "inviter".to_string(),
                    JsonValue::Str("acct_share_unit".to_string()),
                ),
                ("kind".to_string(), JsonValue::Str("household".to_string())),
            ],
        )
        .unwrap();
        write_share_records(&db, &mut session, &personal, &[joined], AT_MS).unwrap();
        let space = session.space(&personal).unwrap();
        let record = space.state.record("sync.joined", &"aa".repeat(16)).unwrap();
        assert_eq!(
            record_text(record, "kind"),
            Some("household"),
            "the record is in the state"
        );
        // Every field carries a fresh tick past the state's starting clock, and the record is dirty to push.
        let clock = record.fields["kind"].1.clone();
        assert_eq!(
            &clock[..12],
            format!("{:012x}", AT_MS).as_str(),
            "a fresh tick at AT_MS: {clock}"
        );
        assert!(
            space
                .state
                .dirty
                .contains_key(&crate::sync::engine::RecordKey::of(record)),
            "the record waits to be pushed"
        );
        // And the saved state holds it too.
        let saved = {
            let conn = db.lock().unwrap();
            store::load_space(&conn, &personal)
                .unwrap()
                .unwrap()
                .engine_json
                .unwrap()
        };
        let saved_state: crate::sync::engine::EngineState = serde_json::from_str(&saved).unwrap();
        assert!(
            saved_state
                .record("sync.joined", &"aa".repeat(16))
                .is_some()
        );

        delete_share_record(
            &db,
            &mut session,
            &personal,
            "sync.joined",
            &"aa".repeat(16),
            AT_MS,
        )
        .unwrap();
        let record = session
            .space(&personal)
            .unwrap()
            .state
            .record("sync.joined", &"aa".repeat(16))
            .unwrap();
        assert!(
            is_deleted_record(record),
            "the delete is a tombstone through the same path"
        );
    }

    /// A fake second space in a session: another turn-on's state under a made-up id is not used; the space id of a
    /// real turn-on names it, and only its presence in `spaces` matters here.
    fn fake_space() -> (String, SyncedSpace) {
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: 0,
            random: &mut random,
        };
        let turn = setup::turn_on("acct_share_fake", "correct horse battery", &mut env).unwrap();
        (
            turn.state.space_id.clone(),
            SyncedSpace {
                state: turn.state,
                keyring: Keyring::new(vec![0u8; 32]),
            },
        )
    }

    #[test]
    fn a_run_syncs_the_personal_the_ledger_and_each_joined_space_it_holds() {
        let db = memory_with_ledger("space_x");
        let mut session = turned_on_session(&db);
        let personal = session.personal_space.clone();
        let (joined_id, joined_space) = fake_space();
        let (other_id, other_space) = fake_space();
        session.spaces.insert(joined_id.clone(), joined_space);
        session.spaces.insert(other_id.clone(), other_space);
        // The personal space confirms the joined space, and names one this phone holds no row for.
        let joined = ShareRecord::new(
            "sync.joined",
            &joined_id,
            vec![
                (
                    "genesis".to_string(),
                    JsonValue::Str("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA".to_string()),
                ),
                (
                    "inviter".to_string(),
                    JsonValue::Str("acct_share_unit".to_string()),
                ),
                ("kind".to_string(), JsonValue::Str("household".to_string())),
            ],
        )
        .unwrap();
        let unknown = ShareRecord::new(
            "sync.joined",
            &"bb".repeat(16),
            vec![
                (
                    "genesis".to_string(),
                    JsonValue::Str("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA".to_string()),
                ),
                (
                    "inviter".to_string(),
                    JsonValue::Str("acct_share_unit".to_string()),
                ),
                ("kind".to_string(), JsonValue::Str("summary".to_string())),
            ],
        )
        .unwrap();
        let clock = session.space(&personal).unwrap().state.clock.clone();
        let personal_state = &mut session.space_mut(&personal).unwrap().state;
        personal_state.put_record(joined.to_record_state(&clock));
        personal_state.put_record(unknown.to_record_state(&clock));
        assert_eq!(
            session.spaces_to_sync(),
            vec![personal.clone(), joined_id.clone()],
            "the ledger (here the personal space) first, then each joined space this phone holds; the other held space and the unknown one are not synced"
        );
        session.ledger_space = joined_id.clone();
        assert_eq!(
            session.spaces_to_sync(),
            vec![joined_id, personal],
            "the ledger first, then the personal space; the joined space is the ledger, listed once"
        );
    }
}
