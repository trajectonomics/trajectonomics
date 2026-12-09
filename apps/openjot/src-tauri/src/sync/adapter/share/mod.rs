//! The sharing commands of the sync adapter (ADR 0010, decisions 2, 6, 7 and 8; `docs/sync-adapter.md`, "Sharing"):
//! creating a household or summary space, inviting, joining, checking requests, admitting, declining, accepting and
//! listing members and spaces. Each operation is an `async` function over `RelayPort + InviteRelay` that the Tauri
//! command and the headless phone (`phone.rs`) both call, as `commands.rs` does for turn-on and sync-now. Each answers
//! a JSON object with camelCase keys and fails with the operation's fixed code, never a relay's text or a record.
//!
//! The pure operations are in `engine/share/`; these modules only do the I/O around them: the relay calls, the
//! `sync_spaces` and `sync_joins` rows, writing the share records into a space's engine state, and moving the ledger.
//! `records` writes share records, `ledger` moves the ledger and follows its pointer, `invites` invites and admits,
//! `join` joins and accepts, and `commands` holds the Tauri wrappers both callers share.

pub mod commands;
pub mod invites;
pub mod join;
pub mod ledger;
pub mod owed;
pub mod records;

use std::collections::BTreeSet;
use std::sync::Mutex;

use rusqlite::Connection;
use serde::Serialize;
use serde_json::{Value, json};

use crate::sync::adapter::driver::{WholeLog, code_of};
use crate::sync::adapter::keys::identity_of;
use crate::sync::adapter::relay_invites::InviteRelay;
use crate::sync::adapter::store::{self, JoinRow, SpaceRow};
use crate::sync::adapter::{OsRandom, Session, SyncedSpace, now_ms};
use crate::sync::core::bytes::to_hex;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_state::{PublicKeys, member_of};
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::share::ShareRecord;
use crate::sync::engine::share::create_space::create_space as share_create_space;
use crate::sync::engine::share::members::members as share_members;
use crate::sync::engine::{Env, Input, Keyring, step};
use crate::sync::store as sync_store;

pub(crate) use commands::{
    accept_command, admit_command, create_space_command, decline_command, invite_command,
    join_space_command, requests_command,
};
pub use invites::{admit, decline, invite_member, requests};
pub use join::{accept, join_space};
pub use ledger::{ledger_is_empty, switch_ledger};
pub use records::{delete_share_record, write_share_records};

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
        assert!(
            !shown.contains("the-secret"),
            "Debug shows the secret: {shown}"
        );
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
