//! The Tauri commands the Sync screens call (`docs/sync-adapter.md`, "Commands"). A command locks the database only around its
//! reads and writes, never across a relay call. A failure is a fixed code: a relay's text, a token, a password, a recovery key
//! and a record never reach an error. The flows take the relay as a parameter, so the tests run them over the in-memory relay.

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::Mutex;

use rusqlite::Connection;
use serde::Serialize;
use tauri::State;
use zeroize::Zeroizing;

use crate::db::DbState;
use crate::sync::adapter::driver::{Run, code_of, read_whole_log};
use crate::sync::adapter::keys::{Blob, rebuild_keyring};
use crate::sync::adapter::relay::{Failure, HttpRelay, RelayPort, host_of, origin_of};
use crate::sync::adapter::store::{self, PERSONAL, Row, SpaceRow};
use crate::sync::adapter::{
    Departed, OsRandom, Resigned, Rotated, RunReport, Session, SummaryWrite, SyncService,
    SyncedSpace, now_ms,
};
use crate::sync::clock::RENEW_DEVICE_SQL;
use crate::sync::core::jcs::{JsonValue, canonicalize};
use crate::sync::core::log_envelopes::Envelope;
use crate::sync::core::merge::RecordState;
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::engine::setup::{self, TurnOn, Unlocked};
use crate::sync::engine::{Candidate, EngineState, Env, Keyring};

const ACCOUNT_HAS_SYNC: &str = "account-has-sync";
const SYNC_ALREADY_ON: &str = "sync-already-on";
const NO_SYNC_ACCOUNT: &str = "no-sync-account";
const SPACE_MISSING: &str = "space-missing";
const SECRET_MISSING: &str = "secret-missing";
const PASSWORD_WEAK: &str = "password-weak";
const RESTORED_COPY: &str = "restored-copy";
const STORE_FAILED: &str = "store-failed";
/// The relay keeps the account's keys back after a restore: a phone that already uses Sync puts its keys back first.
const KEYS_HELD: &str = "keys-held";
/// A key derivation that could not be joined off the async runtime.
const SETUP_FAILED: &str = "setup-failed";

/// What the screens read: the state, what waits, and when the last run finished. It carries no record and no secret.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// `off`, `locked`, `idle`, `syncing`, `held`, `problem`, `deleted` or `needs-setup`.
    pub state: &'static str,
    /// The ledger space's id, when the phone has one saved. The screens remember a deletion notice by this id.
    pub ledger_space: Option<String>,
    /// The fixed code of the last run's problem, with `problem`.
    pub problem: Option<String>,
    /// Why setup is needed, with `needs-setup`.
    pub reason: Option<&'static str>,
    /// The held changes, counted per author. A held change's record is never shown.
    pub held: Vec<HeldBy>,
    pub waiting: usize,
    pub quarantined: usize,
    /// The Needs review flags the mapper keeps.
    pub review_flags: usize,
    pub last_run_at: Option<i64>,
    /// The relay's host, without its scheme.
    pub relay_host: Option<String>,
    /// A fixed notice, such as `copy-failed`.
    pub notice: Option<String>,
    /// The fixed codes of the last run's warnings, such as `too-large`. A warning does not stop a run.
    pub warnings: Vec<String>,
    /// The records the call wrote into the database. A run reports the records it wrote; the other calls write none, so 0.
    pub applied: usize,
    /// The spaces the last run detached this device from. Always present; empty before any run.
    pub departed: Vec<Departed>,
    /// The duties the last run performed. Always present; empty before any run.
    pub duties: Duties,
}

/// The duties a run performed, as [`Status`] reports them: the rotates posted, the owed re-signs
/// finished, and the month summaries written.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Duties {
    pub rotated: Vec<Rotated>,
    pub resigned: Vec<Resigned>,
    pub summaries: Vec<SummaryWrite>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HeldBy {
    pub author: String,
    pub count: usize,
    /// How many of the held changes delete their record. A hold shows no record, so this is as much as the person sees of it.
    pub deleted: usize,
}

/// What a run leaves: whether its state could not be saved or read back, so its session must be dropped, and how many
/// records it wrote into the database.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RunOutcome {
    pub lost: bool,
    pub applied: usize,
}

/// What turning Sync on gives: the recovery key, shown once, and the keystore blob the app seals.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TurnOnReply {
    pub recovery_key: String,
    pub keystore_blob: String,
}

/// What adding a phone gives: the keystore blob the app seals.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeystoreReply {
    pub keystore_blob: String,
}

/// Neither reply's `Debug` shows what it carries: the recovery key and the keystore blob hold the account's secrets.
impl std::fmt::Debug for TurnOnReply {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("TurnOnReply")
            .field("recovery_key", &"<redacted>")
            .field("keystore_blob", &"<redacted>")
            .finish()
    }
}

impl std::fmt::Debug for KeystoreReply {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("KeystoreReply")
            .field("keystore_blob", &"<redacted>")
            .finish()
    }
}

fn str_error(code: &'static str) -> String {
    code.to_string()
}

fn load_row(db: &Mutex<Connection>) -> Result<Option<Row>, &'static str> {
    let conn = db.lock().map_err(|_| STORE_FAILED)?;
    store::load(&conn).map_err(|_| STORE_FAILED)
}

/// The device's row with every space's row, read together, or `None` when Sync is off on this phone.
fn load_saved(db: &Mutex<Connection>) -> Result<Option<(Row, Vec<SpaceRow>)>, &'static str> {
    let conn = db.lock().map_err(|_| STORE_FAILED)?;
    let Some(row) = store::load(&conn).map_err(|_| STORE_FAILED)? else {
        return Ok(None);
    };
    let spaces = store::load_spaces(&conn).map_err(|_| STORE_FAILED)?;
    Ok(Some((row, spaces)))
}

/// True when the ledger's space keeps its engine state. Without it the phone needs setup.
fn ledger_saved(row: &Row, spaces: &[SpaceRow]) -> bool {
    row.ledger_space.as_deref().is_some_and(|ledger| {
        spaces
            .iter()
            .any(|space| space.space_id == ledger && space.engine_json.is_some())
    })
}

/// Writes what turning Sync on or adding a phone leaves: the device's row and the personal space's state, in one transaction.
fn save_setup(db: &Mutex<Connection>, row: &Row, space: &SpaceRow) -> Result<(), &'static str> {
    let mut conn = db.lock().map_err(|_| STORE_FAILED)?;
    store::put_setup(&mut conn, row, space).map_err(|_| STORE_FAILED)
}

/// Drops the engine state of a restored copy, and gives the phone's clock a new device id in the same transaction (ADR 0023).
/// The copy shares its device id with the phone it was taken from, and two phones with one id cannot break a tie.
fn drop_restored(db: &Mutex<Connection>) -> Result<(), &'static str> {
    let conn = db.lock().map_err(|_| STORE_FAILED)?;
    let tx = conn.unchecked_transaction().map_err(|_| STORE_FAILED)?;
    store::drop_state(&tx).map_err(|_| STORE_FAILED)?;
    tx.execute(RENEW_DEVICE_SQL, []).map_err(|_| STORE_FAILED)?;
    tx.commit().map_err(|_| STORE_FAILED)
}

/// Settles a run's session once the run ended: a session whose state could not be saved or read back is dropped, and the
/// status keeps `store-failed` as its code, until the keys are opened again.
pub fn settle_run(slot: &mut Option<Session>, lost: &mut Option<&'static str>, dropped: bool) {
    if dropped {
        *slot = None;
        *lost = Some(STORE_FAILED);
    }
}

/// The sync password must pass `password::check`: 12 to 1024 code points after NFC, and a zxcvbn score of 4. `sync_turn_on`
/// calls this before any relay call, so a weak password never reaches the relay.
fn check_password(password: &str) -> Result<(), &'static str> {
    if crate::sync::adapter::password::check(password).ok {
        Ok(())
    } else {
        Err(PASSWORD_WEAK)
    }
}

/// Opens the keys this phone's saved state needs (`sync_unlock`), or drops the state when they do not open: the restored-copy
/// case. Nothing reaches the relay.
pub fn unlock_keys(
    db: &Mutex<Connection>,
    slot: &mut Option<Session>,
    keystore_blob: Option<&str>,
) -> Result<(), &'static str> {
    if slot.is_none()
        && let Some((row, spaces)) = load_saved(db)?
        && ledger_saved(&row, &spaces)
    {
        match open_session(&row, &spaces, keystore_blob) {
            Ok(session) => *slot = Some(session),
            Err(_) => drop_restored(db)?,
        }
    }
    Ok(())
}

/// Turns Sync off on this phone (`sync_turn_off`). The row and the keys go. The records, their clocks and the mapper's tables
/// stay, so turning Sync on again is "add this phone".
pub fn turn_off(db: &Mutex<Connection>, slot: &mut Option<Session>) -> Result<(), &'static str> {
    {
        let conn = db.lock().map_err(|_| STORE_FAILED)?;
        store::delete(&conn).map_err(|_| STORE_FAILED)?;
    }
    *slot = None;
    Ok(())
}

/// The keystore blob for a phone: the ARK, the relay's token and the phone's device id, as the app seals them.
fn blob_text(
    ark: Zeroizing<Vec<u8>>,
    token: Option<&str>,
    state: &EngineState,
) -> Result<String, &'static str> {
    let device_id = state.device_id.clone().ok_or(STORE_FAILED)?;
    let blob = Blob {
        ark,
        token: token.map(|text| Zeroizing::new(text.to_string())),
        device_id,
    };
    Ok(blob.to_text().to_string())
}

fn review_count(conn: &Connection) -> Result<usize, &'static str> {
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM sync_review", [], |row| row.get(0))
        .map_err(|_| STORE_FAILED)?;
    Ok(count.max(0) as usize)
}

/// The held changes, counted per author in author order. A held author's bookkeeping (`sync.*`, which the screens never show)
/// is held with its changes, but it is not counted: the count is of the records the person would decide about.
fn held_by(changes: &[Candidate]) -> Vec<HeldBy> {
    let mut counts: BTreeMap<&str, (usize, usize)> = BTreeMap::new();
    for change in changes {
        if change.record.record_type.starts_with("sync.") {
            continue;
        }
        let (count, deleted) = counts.entry(change.author.as_str()).or_insert((0, 0));
        *count += 1;
        if is_deletion(&change.record) {
            *deleted += 1;
        }
    }
    counts
        .into_iter()
        .map(|(author, (count, deleted))| HeldBy {
            author: author.to_string(),
            count,
            deleted,
        })
        .collect()
}

/// True when a record's `deleted` field is set: how a delete travels, as its tombstone.
fn is_deletion(record: &RecordState) -> bool {
    matches!(
        record.fields.get("deleted"),
        Some((JsonValue::Bool(true), _))
    )
}

/// True when a saved space state says the space is deleted. A state saved before the field existed, or one that
/// does not read, is not deleted.
fn saved_deleted(spaces: &[SpaceRow], ledger_space: Option<&str>) -> bool {
    let Some(ledger_space) = ledger_space else {
        return false;
    };
    spaces
        .iter()
        .find(|space| space.space_id == ledger_space)
        .and_then(|space| space.engine_json.as_deref())
        .and_then(|text| serde_json::from_str::<serde_json::Value>(text).ok())
        .and_then(|value| value.get("deleted").cloned())
        .is_some_and(|value| value == serde_json::Value::Bool(true))
}

/// The status a session and the database give. No session and a saved state is `locked`: the keys are not open, and `lost`
/// is the code of the run that dropped the session, if one did. A deleted ledger space (the owner deleted it) reads
/// `deleted` above `problem`, `held` and `idle`, and above the `syncing` a status read during a run would otherwise
/// give: the saved state alone proves it, so it needs no open session. Only the ledger space's deletion is reported
/// this way: a household ledger deleted by its owner stops sync on this phone, and the personal space with it, until
/// the person sets sync up again.
pub fn status_of(
    db: &Mutex<Connection>,
    session: Option<&Session>,
    lost: Option<&'static str>,
) -> Result<Status, &'static str> {
    let conn = db.lock().map_err(|_| STORE_FAILED)?;
    let row = store::load(&conn).map_err(|_| STORE_FAILED)?;
    let spaces = store::load_spaces(&conn).map_err(|_| STORE_FAILED)?;
    let mut status = Status {
        state: "off",
        ledger_space: None,
        problem: None,
        reason: None,
        held: Vec::new(),
        waiting: 0,
        quarantined: 0,
        review_flags: review_count(&conn)?,
        last_run_at: None,
        relay_host: None,
        notice: None,
        warnings: Vec::new(),
        applied: 0,
        departed: Vec::new(),
        duties: Duties::default(),
    };
    let Some(row) = row else {
        return Ok(status);
    };
    status.relay_host = Some(host_of(&row.relay_url));
    status.last_run_at = row.last_run_at;
    status.ledger_space = row.ledger_space.clone();
    if !ledger_saved(&row, &spaces) {
        status.state = "needs-setup";
        status.reason = Some(RESTORED_COPY);
        return Ok(status);
    }
    let deleted = saved_deleted(&spaces, row.ledger_space.as_deref())
        || session
            .and_then(|session| session.ledger())
            .is_some_and(|ledger| ledger.state.deleted);
    if deleted {
        status.state = "deleted";
        if let Some(session) = session
            && let Some(ledger) = session.ledger()
        {
            status.ledger_space = Some(session.ledger_space.clone());
            status.warnings = session.warnings.clone();
            status.held = held_by(&ledger.state.held_changes);
            status.waiting = ledger.state.waiting.len();
            status.quarantined = ledger.state.quarantined.len();
            status.last_run_at = session.last_run_at.or(row.last_run_at);
            status.notice = session.notice.clone();
        }
        return Ok(status);
    }
    status.state = "locked";
    let Some(session) = session else {
        status.problem = lost.map(str::to_string);
        return Ok(status);
    };
    let Some(ledger) = session.ledger() else {
        return Ok(status);
    };
    status.warnings = session.warnings.clone();
    status.departed = session.report.departed.clone();
    status.duties = Duties {
        rotated: session.report.rotated.clone(),
        resigned: session.report.resigned.clone(),
        summaries: session.report.summaries.clone(),
    };
    status.state = if session.problem.is_some() {
        "problem"
    } else if ledger.state.held.is_empty() {
        "idle"
    } else {
        "held"
    };
    status.problem = session.problem.clone();
    status.held = held_by(&ledger.state.held_changes);
    status.waiting = ledger.state.waiting.len();
    status.quarantined = ledger.state.quarantined.len();
    status.last_run_at = session.last_run_at.or(row.last_run_at);
    status.notice = session.notice.clone();
    Ok(status)
}

/// The status a command gives while a run holds the session: the saved state is still there, so it reads `syncing`.
fn status_while_running(db: &Mutex<Connection>) -> Result<Status, &'static str> {
    let mut status = status_of(db, None, None)?;
    if status.state == "locked" {
        status.state = "syncing";
    }
    Ok(status)
}

/// Runs a key derivation off the async runtime, so a slow Argon2id does not hold a runtime thread (`docs/sync-adapter.md`,
/// "Keys"). A task that cannot be joined gives `setup-failed`.
async fn off_runtime<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, &'static str> + Send + 'static,
) -> Result<T, &'static str> {
    match tauri::async_runtime::spawn_blocking(work).await {
        Ok(result) => result,
        Err(_) => Err(SETUP_FAILED),
    }
}

/// The text of an optional secret, for the setup calls that take it as `&str`.
fn secret_text(secret: &Option<Zeroizing<String>>) -> Option<&str> {
    secret.as_ref().map(|text| text.as_str())
}

/// The relay's `stale-version` refusal on `PUT /v1/me/keys` means another device moved the account's bundle, so the account
/// has Sync (ADR 0002, decision 11). Any other failure keeps its own code.
fn put_code(failure: &Failure) -> &'static str {
    match failure {
        Failure::Refused("stale-version") => ACCOUNT_HAS_SYNC,
        other => code_of(other),
    }
}

/// True when the relay's bundle is the one a turn-on put, compared as canonical JSON (`jcs::canonicalize`). A bundle that
/// cannot be canonicalised is never the one put.
fn holds_bundle(held: Option<&serde_json::Value>, put: &serde_json::Value) -> bool {
    let Ok(put) = canonicalize(&from_serde(put)) else {
        return false;
    };
    held.is_some_and(|held| canonicalize(&from_serde(held)).is_ok_and(|held| held == put))
}

/// A new account's keys and personal space (`setup::turn_on`), made off the runtime.
async fn fresh(account_id: &str, password: &str) -> Result<TurnOn, &'static str> {
    let account_id = account_id.to_string();
    let password = Zeroizing::new(password.to_string());
    off_runtime(move || {
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: now_ms(),
            random: &mut random,
        };
        setup::turn_on(&account_id, &password, &mut env).map_err(|error| error.code)
    })
    .await
}

/// Finishes a partial turn-on: the keys reached the relay and the space did not (`docs/sync-adapter.md`, "A partial
/// turn-on"). The password must open the bundle the relay holds, and then the keys are made again under the same account root
/// key: a new recovery key, a new space and a bundle one version newer. Both steps run off the runtime.
async fn resume(
    bundle: &serde_json::Value,
    account_id: &str,
    password: &str,
) -> Result<TurnOn, &'static str> {
    let bundle_json = serde_json::to_string(bundle).map_err(|_| STORE_FAILED)?;
    let account_id = account_id.to_string();
    let password = Zeroizing::new(password.to_string());
    off_runtime(move || {
        let unlocked = setup::unlock_with_password(&bundle_json, &password, &account_id)
            .map_err(|error| error.code)?;
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: now_ms(),
            random: &mut random,
        };
        setup::resume_turn_on(&unlocked, &account_id, &password, &mut env)
            .map_err(|error| error.code)
    })
    .await
}

/// Turns Sync on for an account (`sync_turn_on`): for one with no keys, or one whose keys reached the relay without a space
/// (`resume`). The keys and the personal space go to the relay, and the phone keeps the state. Nothing is saved until the
/// relay took both; a read-back that shows another bundle saves nothing, and a read-back that fails does not stop the save.
/// An account whose keys the relay holds back is `keys-held`: a phone that already uses Sync puts them back.
pub async fn turn_on<R: RelayPort>(
    db: &Mutex<Connection>,
    slot: &mut Option<Session>,
    relay: &R,
    origin: &str,
    token: Option<&str>,
    password: &str,
) -> Result<TurnOnReply, &'static str> {
    if slot.is_some() || load_row(db)?.is_some() {
        return Err(SYNC_ALREADY_ON);
    }
    check_password(password)?;
    let me = relay.me().await.map_err(|failure| code_of(&failure))?.body;
    let turn = match &me.keys {
        Some(_) if !me.spaces.is_empty() => return Err(ACCOUNT_HAS_SYNC),
        Some(bundle) => resume(bundle, &me.account_id, password).await?,
        None if me.keys_held => return Err(KEYS_HELD),
        None => fresh(&me.account_id, password).await?,
    };
    relay
        .put_keys(&turn.bundle)
        .await
        .map_err(|failure| put_code(&failure))?;
    relay
        .create_space(&turn.space)
        .await
        .map_err(|failure| code_of(&failure))?;
    // The relay refuses only a reused space id, and on the hosted relay `me.spaces` can lag a create. So the account is read
    // back after the create: a bundle that is no longer the one this call put means another phone set the account up at the
    // same time, and this phone saves nothing. A read-back that fails proves nothing either way, and the keys and the space
    // are already on the relay, so the turn-on goes on and the person sees the recovery key.
    if let Ok(after) = relay.me().await
        && !holds_bundle(after.body.keys.as_ref(), &turn.bundle)
    {
        return Err(ACCOUNT_HAS_SYNC);
    }
    let bundle_json = serde_json::to_string(&turn.bundle).map_err(|_| STORE_FAILED)?;
    let state_json = serde_json::to_string(&turn.state).map_err(|_| STORE_FAILED)?;
    let keystore_blob = blob_text(turn.ark, token, &turn.state)?;
    let ledger = turn.state.space_id.clone();
    save_setup(
        db,
        &Row {
            relay_url: origin.to_string(),
            account_id: me.account_id.clone(),
            bundle_json: Some(bundle_json),
            last_run_at: None,
            ledger_space: Some(ledger.clone()),
        },
        &SpaceRow {
            space_id: ledger.clone(),
            kind: PERSONAL.to_string(),
            engine_json: Some(state_json),
        },
    )?;
    let spaces = BTreeMap::from([(
        ledger.clone(),
        SyncedSpace {
            state: turn.state,
            keyring: turn.keyring,
        },
    )]);
    *slot = Some(Session {
        account_id: me.account_id,
        origin: origin.to_string(),
        token: token.map(|text| Zeroizing::new(text.to_string())),
        ledger_space: ledger.clone(),
        personal_space: ledger,
        spaces,
        problem: None,
        notice: None,
        warnings: Vec::new(),
        report: RunReport::default(),
        last_run_at: None,
    });
    Ok(TurnOnReply {
        recovery_key: turn.recovery_key.to_string(),
        keystore_blob,
    })
}

/// Opens the bundle with the password or the recovery key the person typed. A password wins when both are given.
fn unlock(
    bundle_json: &str,
    account_id: &str,
    password: Option<&str>,
    recovery_key: Option<&str>,
) -> Result<Unlocked, &'static str> {
    match (password, recovery_key) {
        (Some(password), _) => setup::unlock_with_password(bundle_json, password, account_id)
            .map_err(|error| error.code),
        (None, Some(recovery)) => setup::unlock_with_recovery(bundle_json, recovery, account_id)
            .map_err(|error| error.code),
        (None, None) => Err(SECRET_MISSING),
    }
}

/// Adds this phone to an account that already has Sync (`sync_add_phone`): it reads the whole log, opens the bundle with the
/// secret given, and joins the space. Its first pull then merges what the account holds.
pub async fn add_phone<R: RelayPort>(
    db: &Mutex<Connection>,
    slot: &mut Option<Session>,
    relay: &R,
    origin: &str,
    token: Option<&str>,
    password: Option<&str>,
    recovery_key: Option<&str>,
) -> Result<KeystoreReply, &'static str> {
    if slot.is_some() || load_saved(db)?.is_some_and(|(row, spaces)| ledger_saved(&row, &spaces)) {
        return Err(SYNC_ALREADY_ON);
    }
    let me = relay.me().await.map_err(|failure| code_of(&failure))?.body;
    if me.keys_held {
        return Err(KEYS_HELD);
    }
    let bundle = me.keys.clone().ok_or(NO_SYNC_ACCOUNT)?;
    let space = me.spaces.first().cloned().ok_or(SPACE_MISSING)?;
    let bundle_json = serde_json::to_string(&bundle).map_err(|_| STORE_FAILED)?;
    let unlocked = {
        let account_id = me.account_id.clone();
        let json = bundle_json.clone();
        let password = password.map(|text| Zeroizing::new(text.to_string()));
        let recovery_key = recovery_key.map(|text| Zeroizing::new(text.to_string()));
        off_runtime(move || {
            unlock(
                &json,
                &account_id,
                secret_text(&password),
                secret_text(&recovery_key),
            )
        })
        .await?
    };
    let whole = read_whole_log(relay, &space)
        .await
        .map_err(|failure| code_of(&failure))?;
    let envelopes: Vec<Envelope> = whole
        .envelopes
        .iter()
        .filter(|envelope| envelope.recipient == me.account_id)
        .map(|envelope| Envelope {
            recipient: envelope.recipient.clone(),
            epoch: envelope.epoch,
            sealed: envelope.sealed.clone(),
        })
        .collect();
    let joined = {
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: now_ms(),
            random: &mut random,
        };
        setup::join(
            &unlocked,
            &me.account_id,
            &whole.entries,
            &envelopes,
            &mut env,
        )
        .map_err(|error| error.code)?
    };
    let state_json = serde_json::to_string(&joined.state).map_err(|_| STORE_FAILED)?;
    let keystore_blob = blob_text(unlocked.ark.clone(), token, &joined.state)?;
    let ledger = joined.state.space_id.clone();
    save_setup(
        db,
        &Row {
            relay_url: origin.to_string(),
            account_id: me.account_id.clone(),
            bundle_json: Some(bundle_json),
            last_run_at: None,
            ledger_space: Some(ledger.clone()),
        },
        &SpaceRow {
            space_id: ledger.clone(),
            kind: PERSONAL.to_string(),
            engine_json: Some(state_json),
        },
    )?;
    let spaces = BTreeMap::from([(
        ledger.clone(),
        SyncedSpace {
            state: joined.state,
            keyring: joined.keyring,
        },
    )]);
    *slot = Some(Session {
        account_id: me.account_id,
        origin: origin.to_string(),
        token: token.map(|text| Zeroizing::new(text.to_string())),
        ledger_space: ledger.clone(),
        personal_space: ledger,
        spaces,
        problem: None,
        notice: None,
        warnings: Vec::new(),
        report: RunReport::default(),
        last_run_at: None,
    });
    Ok(KeystoreReply { keystore_blob })
}

/// Opens the keys every saved space needs, from the keystore blob (`sync_unlock`). Each space's keyring is rebuilt from the
/// account's identity and the epoch envelopes its state keeps. A blob that does not open, a bundle the blob's ARK does not
/// open, a state that does not read, a state that does not name the space its row names, a device id the blob and the
/// personal space's state do not share, or a ledger with no state, is the restored-copy case, and the caller drops the states. A space whose state was
/// dropped is not opened.
fn open_session(
    row: &Row,
    spaces: &[SpaceRow],
    keystore_blob: Option<&str>,
) -> Result<Session, &'static str> {
    let blob = Blob::from_text(keystore_blob.ok_or(RESTORED_COPY)?).map_err(|_| RESTORED_COPY)?;
    let bundle_json = row.bundle_json.as_deref().ok_or(RESTORED_COPY)?;
    let unlocked = setup::unlock_with_ark(bundle_json, &blob.ark, &row.account_id)
        .map_err(|_| RESTORED_COPY)?;
    let ledger = row.ledger_space.clone().ok_or(RESTORED_COPY)?;
    let mut opened = BTreeMap::new();
    for saved in spaces {
        let Some(state_json) = saved.engine_json.as_deref() else {
            continue;
        };
        let state: EngineState = serde_json::from_str(state_json).map_err(|_| RESTORED_COPY)?;
        // The blob's device id is the personal space's: each space's clock carries its own device id (a created or
        // joined space draws a fresh one), so only the personal row's state must name the blob's device.
        if state.space_id != saved.space_id
            || (saved.kind == PERSONAL
                && state.device_id.as_deref() != Some(blob.device_id.as_str()))
        {
            return Err(RESTORED_COPY);
        }
        let keyring: Keyring =
            rebuild_keyring(&unlocked.identity, &state).map_err(|_| RESTORED_COPY)?;
        opened.insert(saved.space_id.clone(), SyncedSpace { state, keyring });
    }
    if !opened.contains_key(&ledger) {
        return Err(RESTORED_COPY);
    }
    // The personal space is the `personal` row: the ledger may have moved to a household (ADR 0010, decision 7), so
    // it cannot be read off `ledger_space`.
    let personal = spaces
        .iter()
        .find(|saved| saved.kind == PERSONAL)
        .map(|saved| saved.space_id.clone())
        .filter(|id| opened.contains_key(id))
        .ok_or(RESTORED_COPY)?;
    Ok(Session {
        account_id: row.account_id.clone(),
        origin: row.relay_url.clone(),
        token: blob.token.clone(),
        ledger_space: ledger,
        personal_space: personal,
        spaces: opened,
        problem: None,
        notice: None,
        warnings: Vec::new(),
        report: RunReport::default(),
        last_run_at: row.last_run_at,
    })
}

/// One sync run over the session. Its outcome is kept on the session for the status, and what it leaves is returned: whether
/// the session must be dropped (`settle_run`), and the records it wrote.
pub async fn run_sync<R: RelayPort>(
    db: &Mutex<Connection>,
    copies: Option<&Path>,
    session: &mut Session,
    relay: &R,
) -> RunOutcome {
    let mut run = Run::new(db, relay, session, copies);
    let outcome = run.sync().await;
    run.finish(&outcome);
    RunOutcome {
        lost: run.lost(),
        applied: run.applied(),
    }
}

/// The person's decision on the held changes, then a run (`sync_decide_hold`). What it leaves is returned, as `run_sync` gives it.
pub async fn run_decide<R: RelayPort>(
    db: &Mutex<Connection>,
    copies: Option<&Path>,
    session: &mut Session,
    relay: &R,
    approve: bool,
) -> RunOutcome {
    let mut run = Run::new(db, relay, session, copies);
    let outcome = run.decide(approve).await;
    run.finish(&outcome);
    RunOutcome {
        lost: run.lost(),
        applied: run.applied(),
    }
}

/// One run inside a membership command (section 6): a run of [`run_sync`] that gives an error when the
/// run lost its state (`store-failed`; the caller settles the slot, dropping the session, as
/// `finish_run` does) or when the session has a problem after the run (that code, and a membership
/// command posts nothing). A membership command's second run does not use this: its problem does not
/// fail the command, because the entry stands.
pub async fn run_inside<R: RelayPort>(
    db: &Mutex<Connection>,
    copies: Option<&Path>,
    session: &mut Session,
    relay: &R,
) -> Result<(), &'static str> {
    let outcome = run_sync(db, copies, session, relay).await;
    if outcome.lost {
        return Err(STORE_FAILED);
    }
    if let Some(problem) = &session.problem {
        // The problem is a fixed code the session owns as a `String`; this command's errors are
        // `&'static str` codes, so the one small code string is leaked for the reply's lifetime.
        return Err(Box::leak(problem.clone().into_boxed_str()));
    }
    Ok(())
}

/// Settles a run's session and gives the status the run leaves. The records the run wrote are its `applied` count.
fn finish_run(
    db: &Mutex<Connection>,
    service: &SyncService,
    slot: &mut Option<Session>,
    run: Option<RunOutcome>,
) -> Result<Status, String> {
    let (dropped, applied) = run.map_or((false, 0), |outcome| (outcome.lost, outcome.applied));
    let mut lost = lost_guard(service)?;
    settle_run(slot, &mut lost, dropped);
    let mut status = status_of(db, slot.as_ref(), *lost).map_err(str_error)?;
    status.applied = applied;
    Ok(status)
}

/// An optional token or secret, wrapped at once. An empty text is no secret. [`turn_on_command`] and [`add_phone_command`] read
/// every token and secret this way, so the app's commands and the headless phone (`phone.rs`) agree on them.
fn given(text: Option<String>) -> Option<Zeroizing<String>> {
    text.map(Zeroizing::new).filter(|text| !text.is_empty())
}

/// Turns Sync on through the relay `relay_of` builds for the origin and the token: `HttpRelay::new` in the app and in
/// `sync-phone`, a test relay in the tests. `sync_turn_on` and `sync-phone turn-on` both call it, so the two cannot drift.
pub(crate) async fn turn_on_command<R: RelayPort>(
    db: &Mutex<Connection>,
    service: &SyncService,
    relay_url: &str,
    token: Option<String>,
    password: Zeroizing<String>,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<TurnOnReply, &'static str> {
    let token = given(token);
    let origin = origin_of(relay_url)?;
    let relay = relay_of(&origin, secret_text(&token))?;
    let mut slot = service.session.lock().await;
    turn_on(
        db,
        &mut slot,
        &relay,
        &origin,
        secret_text(&token),
        &password,
    )
    .await
}

/// Adds this phone through the relay `relay_of` builds, as [`turn_on_command`] does (`sync_add_phone` and `sync-phone add-phone`).
pub(crate) async fn add_phone_command<R: RelayPort>(
    db: &Mutex<Connection>,
    service: &SyncService,
    relay_url: &str,
    token: Option<String>,
    password: Option<String>,
    recovery_key: Option<String>,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<KeystoreReply, &'static str> {
    let token = given(token);
    let password = given(password);
    let recovery_key = given(recovery_key);
    let origin = origin_of(relay_url)?;
    let relay = relay_of(&origin, secret_text(&token))?;
    let mut slot = service.session.lock().await;
    add_phone(
        db,
        &mut slot,
        &relay,
        &origin,
        secret_text(&token),
        secret_text(&password),
        secret_text(&recovery_key),
    )
    .await
}

/// One run over the open session, or none when no keys are open, then the status the run leaves. `decision` is `None` for a
/// plain run (`sync_now`), or the person's `approve` for `sync_decide_hold`. `relay_of` builds the session's relay.
pub(crate) async fn run_command<R: RelayPort>(
    db: &Mutex<Connection>,
    service: &SyncService,
    decision: Option<bool>,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<Status, String> {
    let mut slot = service.session.lock().await;
    let run = match slot.as_mut() {
        Some(session) => {
            let relay =
                relay_of(&session.origin, secret_text(&session.token)).map_err(str_error)?;
            Some(match decision {
                None => run_sync(db, service.copies.as_deref(), session, &relay).await,
                Some(approve) => {
                    run_decide(db, service.copies.as_deref(), session, &relay, approve).await
                }
            })
        }
        None => None,
    };
    finish_run(db, service, &mut slot, run)
}

/// The lost code of the last run that dropped its session, if one did and the keys are not open again.
fn lost_guard(
    service: &SyncService,
) -> Result<std::sync::MutexGuard<'_, Option<&'static str>>, String> {
    service.lost.lock().map_err(|_| str_error(STORE_FAILED))
}

/// The status the screens read. It never waits for a run: while one holds the session, it says `syncing`. It is `async`
/// because it locks the database, which a run may hold, so it must not block the main thread.
#[tauri::command(async)]
pub fn sync_status(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
) -> Result<Status, String> {
    let lost = *lost_guard(&service)?;
    match service.session.try_lock() {
        Ok(slot) => status_of(&db.0, slot.as_ref(), lost).map_err(str_error),
        Err(_) => status_while_running(&db.0).map_err(str_error),
    }
}

/// Turns Sync on for the account the relay URL and the password name (`sync_turn_on`).
#[tauri::command]
pub async fn sync_turn_on(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    relay_url: String,
    token: Option<String>,
    password: String,
) -> Result<TurnOnReply, String> {
    // The password is wrapped at once, so no plain copy of it outlives this call.
    turn_on_command(
        &db.0,
        &service,
        &relay_url,
        token,
        Zeroizing::new(password),
        HttpRelay::new,
    )
    .await
    .map_err(str_error)
}

/// Adds this phone to an account that has Sync (`sync_add_phone`), with the password or the recovery key.
#[tauri::command]
pub async fn sync_add_phone(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    relay_url: String,
    token: Option<String>,
    password: Option<String>,
    recovery_key: Option<String>,
) -> Result<KeystoreReply, String> {
    add_phone_command(
        &db.0,
        &service,
        &relay_url,
        token,
        password,
        recovery_key,
        HttpRelay::new,
    )
    .await
    .map_err(str_error)
}

/// Opens the keys at start from the keystore blob the app kept (`sync_unlock`). A blob that does not open means this phone
/// was restored from a copy: its engine state is dropped, and the status says it needs setup.
#[tauri::command]
pub async fn sync_unlock(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    keystore_blob: Option<String>,
) -> Result<Status, String> {
    let mut slot = service.session.lock().await;
    unlock_keys(&db.0, &mut slot, keystore_blob.as_deref()).map_err(str_error)?;
    let mut lost = lost_guard(&service)?;
    if slot.is_some() {
        *lost = None;
    }
    status_of(&db.0, slot.as_ref(), *lost).map_err(str_error)
}

/// One sync run (`sync_now`). With no keys open it runs nothing and gives the status it has.
#[tauri::command]
pub async fn sync_now(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
) -> Result<Status, String> {
    run_command(&db.0, &service, None, HttpRelay::new).await
}

/// The person approves or denies the held changes, then a run (`sync_decide_hold`).
#[tauri::command]
pub async fn sync_decide_hold(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
    approve: bool,
) -> Result<Status, String> {
    run_command(&db.0, &service, Some(approve), HttpRelay::new).await
}

/// Turns Sync off on this phone (`sync_turn_off`). The records, their clocks and the mapper's tables stay; the keys and the
/// saved state go.
#[tauri::command]
pub async fn sync_turn_off(
    db: State<'_, DbState>,
    service: State<'_, SyncService>,
) -> Result<Status, String> {
    let mut slot = service.session.lock().await;
    turn_off(&db.0, &mut slot).map_err(str_error)?;
    let mut lost = lost_guard(&service)?;
    *lost = None;
    status_of(&db.0, None, None).map_err(str_error)
}
