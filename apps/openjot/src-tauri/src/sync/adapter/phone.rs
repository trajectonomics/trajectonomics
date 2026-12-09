//! The headless phone, `sync-phone` (`docs/sync-adapter.md`, "The headless phone (`sync-phone`)"): one process runs one command
//! against one phone directory, for the sync end-to-end journeys (#1383). The binary, `src/harness/sync_phone.rs`, is a thin
//! `main` over [`run`]; the tests call [`run`] in-process over an in-memory relay.
//!
//! A phone directory holds what the app keeps: the database `moojot.sqlite3`, opened with the app's own `init_db`, and the
//! keystore blob in `keystore`, the text the app seals in the Android Keystore. Every command runs the functions the Tauri
//! command of the same behaviour runs (`commands.rs`), so the phone and the app cannot drift apart.

use std::fs;
use std::io::{ErrorKind, Write};
use std::path::Path;
use std::sync::Mutex;

use chrono::NaiveDate;
use rusqlite::Connection;
use serde_json::{Map, Value, json};
use tauri::async_runtime::block_on;
use zeroize::Zeroizing;

use crate::commands::delete_record_in_db;
use crate::db::{RecordInput, init_db, post_due_recurring, save_typed_record};
use crate::sync::adapter::commands::{
    self, Status, add_phone_command, run_command, turn_on_command,
};
use crate::sync::adapter::relay_invites::InviteRelay;
use crate::sync::adapter::share as share_commands;
use crate::sync::adapter::store;
use crate::sync::adapter::{Session, SyncService, copy};
use crate::sync::engine::EngineState;

/// The database file in a phone directory: the file the app opens (`lib.rs`).
pub const DATABASE: &str = "moojot.sqlite3";
/// The keystore blob, as text. The app seals it in the platform's key store; the phone keeps it in this file.
pub const KEYSTORE: &str = "keystore";
/// The name the keystore is written under before the rename that gives it [`KEYSTORE`].
const KEYSTORE_TEMPORARY: &str = "keystore.tmp";

/// The fixed codes the headless phone adds to the adapter's own (`commands.rs`).
const SQL_FAILED: &str = "sql-failed";
const RECORD_FAILED: &str = "record-failed";
const DELETE_FAILED: &str = "delete-failed";
const POST_FAILED: &str = "post-failed";
const STORE_FAILED: &str = "store-failed";
const KEYSTORE_FAILED: &str = "keystore-failed";
const KEYSTORE_UNREADABLE: &str = "keystore-unreadable";

/// What a run leaves: its exit status, and the text it wrote to stdout and to stderr.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Outcome {
    pub exit: i32,
    /// Exactly one JSON line, ending in a newline.
    pub stdout: String,
    /// Logs only. It never holds a password, a recovery key, a token, a keystore blob or a record.
    pub stderr: String,
}

/// One command, with the fields of its stdin read and checked.
enum Request {
    TurnOn {
        relay_url: String,
        token: Option<String>,
        password: String,
    },
    AddPhone {
        relay_url: String,
        token: Option<String>,
        password: Option<String>,
        recovery_key: Option<String>,
    },
    Sync,
    Decide {
        approve: bool,
    },
    Status,
    TurnOff,
    Sql(String),
    UpsertRecord(Box<RecordInput>),
    DeleteRecord(String),
    PostRecurring(NaiveDate),
    DeviceId,
    SpaceCreate {
        kind: String,
        name: String,
        my_name: String,
        summaries: Option<Vec<String>>,
    },
    Spaces,
    Invite {
        space_id: String,
        role: Option<String>,
        history: Option<String>,
    },
    JoinSpace {
        link: String,
        my_name: String,
    },
    Requests,
    Admit {
        invite_id: String,
        code: String,
    },
    Decline {
        invite_id: String,
    },
    Accept {
        space_id: String,
        code: String,
    },
    Members {
        space_id: String,
    },
    Remove {
        space_id: String,
        account_id: String,
        dry_run: bool,
    },
    Leave {
        space_id: String,
    },
    SetRole {
        space_id: String,
        account_id: String,
        role: String,
    },
    Summaries {
        space_id: String,
        summaries: Vec<String>,
    },
    Shared,
}

/// Runs one command on the phone in `dir`, with `stdin` as its input: `sync-phone <dir> <command>`. `relay_of` builds the relay
/// for an origin and a token: `HttpRelay::new` in the binary, an in-memory relay in the tests.
pub fn run<R: InviteRelay>(
    dir: &Path,
    command: &str,
    stdin: &str,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Outcome {
    let request = match parse(command, stdin) {
        Ok(request) => request,
        Err(reason) => return usage(&reason),
    };
    match execute(dir, request, relay_of) {
        Ok(fields) => Outcome {
            exit: 0,
            stdout: line(true, &fields),
            stderr: String::new(),
        },
        Err(code) => failed(&code),
    }
}

/// The outcome of a command that cannot run: a bad command, unreadable stdin or a missing field. It exits 2 with the fixed
/// usage reply, and gives the reason on stderr in one line. The reason is fixed text, never the stdin.
pub fn usage(reason: &str) -> Outcome {
    Outcome {
        exit: 2,
        stdout: line(false, &[("error", json!("usage"))]),
        stderr: format!("sync-phone: {reason}\n"),
    }
}

/// The outcome of a command that failed with a fixed code: exit 1.
fn failed(code: &str) -> Outcome {
    Outcome {
        exit: 1,
        stdout: line(false, &[("error", json!(code))]),
        stderr: format!("sync-phone: {code}\n"),
    }
}

/// One stdout line: `ok`, then the reply's fields in the order given, as the contract writes them.
fn line(ok: bool, fields: &[(&str, Value)]) -> String {
    let mut text = format!("{{\"ok\":{ok}");
    for (key, value) in fields {
        text.push(',');
        text.push_str(&json!(key).to_string());
        text.push(':');
        text.push_str(&value.to_string());
    }
    text.push_str("}\n");
    text
}

/// Reads the command and its stdin. An empty stdin is `{}`; any other text must be one JSON object. A missing field, or a field of
/// the wrong type, is a usage error that names the field and nothing of its value.
fn parse(command: &str, stdin: &str) -> Result<Request, String> {
    match command {
        "turn-on" => {
            let input = object(stdin)?;
            Ok(Request::TurnOn {
                relay_url: text(&input, "relayUrl")?,
                token: token(&input)?,
                password: text(&input, "password")?,
            })
        }
        "add-phone" => {
            let input = object(stdin)?;
            Ok(Request::AddPhone {
                relay_url: text(&input, "relayUrl")?,
                token: token(&input)?,
                password: text_or_null(&input, "password")?,
                recovery_key: text_or_null(&input, "recoveryKey")?,
            })
        }
        "sync" => {
            object(stdin)?;
            Ok(Request::Sync)
        }
        "decide" => match object(stdin)?.get("approve") {
            Some(Value::Bool(approve)) => Ok(Request::Decide { approve: *approve }),
            _ => Err("approve is missing or is not true or false".to_string()),
        },
        "status" => {
            object(stdin)?;
            Ok(Request::Status)
        }
        "turn-off" => {
            object(stdin)?;
            Ok(Request::TurnOff)
        }
        "sql" => Ok(Request::Sql(text(&object(stdin)?, "sql")?)),
        "upsert-record" => {
            let record = serde_json::from_value::<RecordInput>(Value::Object(object(stdin)?))
                .map_err(|_| "stdin is not a record".to_string())?;
            Ok(Request::UpsertRecord(Box::new(record)))
        }
        "delete-record" => Ok(Request::DeleteRecord(text(&object(stdin)?, "id")?)),
        "post-recurring" => {
            let day = text(&object(stdin)?, "today")?;
            let today = NaiveDate::parse_from_str(&day, "%Y-%m-%d")
                .map_err(|_| "today is not a YYYY-MM-DD date".to_string())?;
            Ok(Request::PostRecurring(today))
        }
        "device-id" => {
            object(stdin)?;
            Ok(Request::DeviceId)
        }
        "space-create" => {
            let input = object(stdin)?;
            Ok(Request::SpaceCreate {
                kind: text(&input, "kind")?,
                name: text(&input, "name")?,
                my_name: text(&input, "myName")?,
                summaries: summaries(&input)?,
            })
        }
        "spaces" => {
            object(stdin)?;
            Ok(Request::Spaces)
        }
        "invite" => {
            let input = object(stdin)?;
            Ok(Request::Invite {
                space_id: text(&input, "spaceId")?,
                role: text_or_null(&input, "role")?,
                history: text_or_null(&input, "history")?,
            })
        }
        "join-space" => {
            let input = object(stdin)?;
            Ok(Request::JoinSpace {
                link: text(&input, "link")?,
                my_name: text(&input, "myName")?,
            })
        }
        "requests" => {
            object(stdin)?;
            Ok(Request::Requests)
        }
        "admit" => {
            let input = object(stdin)?;
            Ok(Request::Admit {
                invite_id: text(&input, "inviteId")?,
                code: text(&input, "code")?,
            })
        }
        "decline" => Ok(Request::Decline {
            invite_id: text(&object(stdin)?, "inviteId")?,
        }),
        "accept" => {
            let input = object(stdin)?;
            Ok(Request::Accept {
                space_id: text(&input, "spaceId")?,
                code: text(&input, "code")?,
            })
        }
        "members" => Ok(Request::Members {
            space_id: text(&object(stdin)?, "spaceId")?,
        }),
        "remove" => {
            let input = object(stdin)?;
            let dry_run = match input.get("dryRun") {
                None | Some(Value::Null) => false,
                Some(Value::Bool(flag)) => *flag,
                Some(_) => return Err("dryRun is not true or false".to_string()),
            };
            Ok(Request::Remove {
                space_id: text(&input, "spaceId")?,
                account_id: text(&input, "accountId")?,
                dry_run,
            })
        }
        "leave" => Ok(Request::Leave {
            space_id: text(&object(stdin)?, "spaceId")?,
        }),
        "set-role" => {
            let input = object(stdin)?;
            Ok(Request::SetRole {
                space_id: text(&input, "spaceId")?,
                account_id: text(&input, "accountId")?,
                role: text(&input, "role")?,
            })
        }
        "summaries" => {
            let input = object(stdin)?;
            Ok(Request::Summaries {
                space_id: text(&input, "spaceId")?,
                summaries: required_summaries(&input)?,
            })
        }
        "shared" => {
            object(stdin)?;
            Ok(Request::Shared)
        }
        _ => Err("unknown command".to_string()),
    }
}

/// The stdin as a JSON object. Empty stdin is `{}`.
fn object(stdin: &str) -> Result<Map<String, Value>, String> {
    if stdin.trim().is_empty() {
        return Ok(Map::new());
    }
    match serde_json::from_str::<Value>(stdin) {
        Ok(Value::Object(map)) => Ok(map),
        Ok(_) => Err("stdin is not a JSON object".to_string()),
        Err(_) => Err("stdin is not JSON".to_string()),
    }
}

/// A text field that must be there.
fn text(input: &Map<String, Value>, key: &str) -> Result<String, String> {
    match input.get(key) {
        Some(Value::String(text)) => Ok(text.clone()),
        _ => Err(format!("{key} is missing or is not text")),
    }
}

/// A text field that may be absent or `null`.
fn text_or_null(input: &Map<String, Value>, key: &str) -> Result<Option<String>, String> {
    match input.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(text)) => Ok(Some(text.clone())),
        Some(_) => Err(format!("{key} is not text or null")),
    }
}

/// A summary space's switched-on types: absent or `null` for the default, else a list of texts.
fn summaries(input: &Map<String, Value>) -> Result<Option<Vec<String>>, String> {
    match input.get("summaries") {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Array(items)) => {
            let mut names = Vec::with_capacity(items.len());
            for item in items {
                match item {
                    Value::String(text) => names.push(text.clone()),
                    _ => return Err("summaries is not a list of text".to_string()),
                }
            }
            Ok(Some(names))
        }
        Some(_) => Err("summaries is not a list of text".to_string()),
    }
}

/// The summary types `summaries` must name: a list, even an empty one. A missing list is a usage error.
fn required_summaries(input: &Map<String, Value>) -> Result<Vec<String>, String> {
    summaries(input)?.ok_or_else(|| "summaries is missing".to_string())
}

/// The relay's token: its key must be there, and its value is text or `null`. An empty text is no token, as the screens send it.
fn token(input: &Map<String, Value>) -> Result<Option<String>, String> {
    if !input.contains_key("token") {
        return Err("token is missing".to_string());
    }
    text_or_null(input, "token")
}

/// Opens the phone, unlocks it as the app's boot does, and runs the command. Its fields are the reply's, after `ok`.
fn execute<R: InviteRelay>(
    dir: &Path,
    request: Request,
    relay_of: impl Fn(&str, Option<&str>) -> Result<R, &'static str>,
) -> Result<Vec<(&'static str, Value)>, String> {
    // The database first, then the keys (`docs/sync-screens.md`, section 6, "Boot"). A keystore that is there opens the keys; a
    // missing one takes the restored-copy path, as a database copied from another phone does.
    let db = Mutex::new(init_db(&dir.join(DATABASE)).map_err(|_| STORE_FAILED)?);
    let service = SyncService::new(Some(dir.join(copy::FOLDER)));
    let keystore = read_keystore(dir)?;
    {
        let mut slot = block_on(service.session.lock());
        commands::unlock_keys(&db, &mut slot, keystore.as_deref())?;
    }
    let fields = match request {
        Request::TurnOn {
            relay_url,
            token,
            password,
        } => {
            let reply = block_on(turn_on_command(
                &db,
                &service,
                &relay_url,
                token,
                Zeroizing::new(password),
                relay_of,
            ))?;
            write_keystore(dir, &reply.keystore_blob)?;
            vec![("recoveryKey", json!(reply.recovery_key))]
        }
        Request::AddPhone {
            relay_url,
            token,
            password,
            recovery_key,
        } => {
            let reply = block_on(add_phone_command(
                &db,
                &service,
                &relay_url,
                token,
                password,
                recovery_key,
                relay_of,
            ))?;
            write_keystore(dir, &reply.keystore_blob)?;
            Vec::new()
        }
        Request::Sync => {
            let status = block_on(run_command(&db, &service, None, relay_of))?;
            vec![status_field(&status)?]
        }
        Request::Decide { approve } => {
            let status = block_on(run_command(&db, &service, Some(approve), relay_of))?;
            vec![status_field(&status)?]
        }
        Request::Status => {
            let slot = block_on(service.session.lock());
            let status = commands::status_of(&db, slot.as_ref(), None)?;
            vec![status_field(&status)?]
        }
        Request::TurnOff => {
            {
                let mut slot = block_on(service.session.lock());
                commands::turn_off(&db, &mut slot)?;
            }
            remove_keystore(dir)?;
            Vec::new()
        }
        Request::Sql(sql) => {
            let conn = db.lock().map_err(|_| STORE_FAILED)?;
            conn.execute_batch(&sql).map_err(|_| SQL_FAILED)?;
            Vec::new()
        }
        Request::UpsertRecord(record) => {
            let conn = db.lock().map_err(|_| STORE_FAILED)?;
            let saved = save_typed_record(&conn, &record).map_err(|_| RECORD_FAILED)?;
            vec![("id", json!(saved.id))]
        }
        Request::DeleteRecord(id) => {
            let conn = db.lock().map_err(|_| STORE_FAILED)?;
            delete_record_in_db(&conn, &id).map_err(|_| DELETE_FAILED)?;
            Vec::new()
        }
        Request::PostRecurring(today) => {
            let conn = db.lock().map_err(|_| STORE_FAILED)?;
            let posted = post_due_recurring(&conn, today).map_err(|_| POST_FAILED)?;
            vec![("posted", json!(posted))]
        }
        Request::DeviceId => {
            let slot = block_on(service.session.lock());
            vec![("deviceId", json!(device_id(&db, &slot)?))]
        }
        Request::SpaceCreate {
            kind,
            name,
            my_name,
            summaries,
        } => {
            let reply = block_on(share_commands::create_space_command(
                &db, &service, kind, name, my_name, summaries, relay_of,
            ))?;
            vec![
                ("spaceId", json!(reply.space_id)),
                ("kind", json!(reply.kind)),
                ("name", json!(reply.name)),
            ]
        }
        Request::Spaces => {
            let slot = block_on(service.session.lock());
            let list = share_commands::spaces_list(&db, slot.as_ref())?;
            vec![value_field("spaces", &list)?]
        }
        Request::Invite {
            space_id,
            role,
            history,
        } => {
            let reply = block_on(share_commands::invite_command(
                &db, &service, space_id, role, history, relay_of,
            ))?;
            vec![
                ("link", json!(reply.link)),
                ("inviteId", json!(reply.invite_id)),
                ("role", json!(reply.role)),
                ("history", json!(reply.history)),
                ("expiresAt", json!(reply.expires_at)),
            ]
        }
        Request::JoinSpace { link, my_name } => {
            let reply = block_on(share_commands::join_space_command(
                &db, &service, link, my_name, relay_of,
            ))?;
            vec![
                ("spaceId", json!(reply.space_id)),
                ("status", json!(reply.status)),
                ("safetyCode", json!(reply.safety_code)),
            ]
        }
        Request::Requests => {
            let list = block_on(share_commands::requests_command(&db, &service, relay_of))?;
            vec![value_field("requests", &list)?]
        }
        Request::Admit { invite_id, code } => {
            let reply = block_on(share_commands::admit_command(
                &db, &service, invite_id, code, relay_of,
            ))?;
            vec![
                ("spaceId", json!(reply.space_id)),
                ("inviteId", json!(reply.invite_id)),
                ("accountId", json!(reply.account_id)),
            ]
        }
        Request::Decline { invite_id } => {
            let reply = block_on(share_commands::decline_command(
                &db, &service, invite_id, relay_of,
            ))?;
            vec![
                ("inviteId", json!(reply.invite_id)),
                ("spaceId", json!(reply.space_id)),
                ("deleted", json!(reply.deleted)),
            ]
        }
        Request::Accept { space_id, code } => {
            let reply = block_on(share_commands::accept_command(
                &db, &service, space_id, code, relay_of,
            ))?;
            vec![
                ("spaceId", json!(reply.space_id)),
                ("kind", json!(reply.kind)),
                ("role", json!(reply.role)),
                ("ledger", json!(reply.ledger)),
            ]
        }
        Request::Members { space_id } => {
            let slot = block_on(service.session.lock());
            let session = slot.as_ref().ok_or("no-sync-account")?;
            let list = share_commands::members(session, &space_id)?;
            vec![value_field("members", &list)?]
        }
        Request::Remove {
            space_id,
            account_id,
            dry_run,
        } => {
            let reply = block_on(share_commands::remove_command(
                &db,
                &service,
                space_id,
                account_id,
                dry_run,
                relay_of,
            ))?;
            match reply {
                share_commands::RemoveOutcome::Real(reply) => vec![
                    ("spaceId", json!(reply.space_id)),
                    ("accountId", json!(reply.account_id)),
                    ("name", json!(reply.name)),
                    ("n", json!(reply.n)),
                    ("epoch", json!(reply.epoch)),
                    value_field("resign", &reply.resign)?,
                ],
                share_commands::RemoveOutcome::Dry(reply) => vec![
                    ("spaceId", json!(reply.space_id)),
                    ("accountId", json!(reply.account_id)),
                    ("dryRun", json!(true)),
                    value_field("records", &reply.records)?,
                    ("skipped", json!(reply.skipped)),
                    ("unreadable", json!(reply.unreadable)),
                ],
            }
        }
        Request::Leave { space_id } => {
            let reply = block_on(share_commands::leave_command(
                &db, &service, space_id, relay_of,
            ))?;
            vec![
                ("spaceId", json!(reply.space_id)),
                ("kind", json!(reply.kind)),
                ("n", json!(reply.n)),
                ("ledgerMoved", json!(reply.ledger_moved)),
            ]
        }
        Request::SetRole {
            space_id,
            account_id,
            role,
        } => {
            let reply = block_on(share_commands::set_role_command(
                &db, &service, space_id, account_id, role, relay_of,
            ))?;
            vec![
                ("spaceId", json!(reply.space_id)),
                ("accountId", json!(reply.account_id)),
                ("from", json!(reply.from)),
                ("to", json!(reply.to)),
                ("n", json!(reply.n)),
                ("newEpoch", json!(reply.new_epoch)),
                value_field("resign", &reply.resign)?,
            ]
        }
        Request::Summaries {
            space_id,
            summaries,
        } => {
            let reply = block_on(share_commands::summaries_command(
                &db, &service, space_id, summaries, relay_of,
            ))?;
            vec![
                ("spaceId", json!(reply.space_id)),
                ("summaries", json!(reply.summaries)),
                ("deleted", json!(reply.deleted)),
            ]
        }
        Request::Shared => {
            let list = block_on(share_commands::shared_command(&service))?;
            vec![value_field("shared", &list)?]
        }
    };
    Ok(fields)
}

/// One reply field of a list: the list as its serde JSON.
fn value_field<T: serde::Serialize>(name: &'static str, value: &T) -> Result<(&'static str, Value), String> {
    let value = serde_json::to_value(value).map_err(|_| STORE_FAILED.to_string())?;
    Ok((name, value))
}

/// The `status` field of a reply: the status as its serde JSON.
fn status_field(status: &Status) -> Result<(&'static str, Value), String> {
    let value = serde_json::to_value(status).map_err(|_| STORE_FAILED.to_string())?;
    Ok(("status", value))
}

/// The phone's device id: the open session's, or else the stored engine state's. `None` when neither has one, as a restored
/// copy has none until it is added back.
fn device_id(
    db: &Mutex<Connection>,
    slot: &Option<Session>,
) -> Result<Option<String>, &'static str> {
    if let Some(session) = slot {
        return Ok(session
            .ledger()
            .and_then(|space| space.state.device_id.clone()));
    }
    let conn = db.lock().map_err(|_| STORE_FAILED)?;
    let Some(row) = store::load(&conn).map_err(|_| STORE_FAILED)? else {
        return Ok(None);
    };
    let Some(ledger) = row.ledger_space else {
        return Ok(None);
    };
    let Some(space) = store::load_space(&conn, &ledger).map_err(|_| STORE_FAILED)? else {
        return Ok(None);
    };
    let Some(engine_json) = space.engine_json else {
        return Ok(None);
    };
    let state: EngineState = serde_json::from_str(&engine_json).map_err(|_| STORE_FAILED)?;
    Ok(state.device_id)
}

/// The keystore blob in `dir`, as text, or `None` when the phone has none. A keystore that is there but cannot be read is an
/// error, not a missing one: the phone must not drop its state as a restored copy because a file could not be read.
fn read_keystore(dir: &Path) -> Result<Option<String>, &'static str> {
    match fs::read_to_string(dir.join(KEYSTORE)) {
        Ok(text) => Ok(Some(text)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(_) => Err(KEYSTORE_UNREADABLE),
    }
}

/// Writes the keystore blob into `dir` atomically: a temporary file in `dir`, renamed over the keystore, with mode 0600
/// (`docs/sync-adapter.md`, "Keys"). A failure leaves no temporary file behind.
fn write_keystore(dir: &Path, text: &str) -> Result<(), &'static str> {
    let temporary = dir.join(KEYSTORE_TEMPORARY);
    let written = create_and_rename(&temporary, &dir.join(KEYSTORE), text);
    if written.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    written.map_err(|_| KEYSTORE_FAILED)
}

fn create_and_rename(temporary: &Path, target: &Path, text: &str) -> std::io::Result<()> {
    // A temporary file that a crash left behind is removed first, so `create_new` only refuses a name still in use.
    let _ = fs::remove_file(temporary);
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(temporary)?;
    file.write_all(text.as_bytes())?;
    file.sync_all()?;
    drop(file);
    fs::rename(temporary, target)
}

/// Removes the keystore from `dir`. A phone with none has nothing to remove.
fn remove_keystore(dir: &Path) -> Result<(), &'static str> {
    match fs::remove_file(dir.join(KEYSTORE)) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
        Err(_) => Err(KEYSTORE_FAILED),
    }
}
