//! The mapper's device-only state (OpenJot ADR 0024; `sync-mapper.md`, "Three new device-only tables"):
//! the unknown fields and the ledger fields kept with their clocks (`sync_extra_fields`), the whole records
//! the mapper holds (`sync_held_records`), and the Needs review flags (`sync_review`). Each is registered in
//! `tables.rs` as device-only, and `db::init_db` creates them before the sync triggers are installed.

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::Value as Json;

use crate::sync::core::convert::record_of;
use crate::sync::core::jcs::{JsonValue, canonicalize};
use crate::sync::core::merge::{RecordState, record_json};
use crate::sync::core::record_plaintext::from_serde;

/// The three tables. `WITHOUT ROWID`, since each row is looked up by its key.
const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS sync_extra_fields (
    record_type TEXT NOT NULL,
    record_id TEXT NOT NULL,
    field TEXT NOT NULL,
    value TEXT NOT NULL,
    hlc TEXT NOT NULL,
    PRIMARY KEY (record_type, record_id, field)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS sync_held_records (
    record_type TEXT NOT NULL,
    record_id TEXT NOT NULL,
    state TEXT NOT NULL,
    reason TEXT NOT NULL,
    waiting_on TEXT,
    PRIMARY KEY (record_type, record_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS sync_review (
    record_type TEXT NOT NULL,
    record_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    PRIMARY KEY (record_type, record_id, reason)
) WITHOUT ROWID;
";

/// Creates the mapper's three tables. Idempotent, so every start may call it.
pub fn create_tables(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(SCHEMA)
        .map_err(|e| format!("create the mapper's tables: {e}"))
}

/// A field the mapper keeps beside a record's columns: an unknown field, or the value of a ledger field
/// (a shadow) that the columns cannot express exactly. It is sent back when its clock is at least the
/// clock of the column-derived value (`sync-mapper.md`, "Shadows").
#[derive(Clone, Debug, PartialEq)]
pub struct Extra {
    pub field: String,
    pub value: JsonValue,
    pub clock: String,
}

/// The extra fields of a record, by field name.
pub fn read_extras(conn: &Connection, record_type: &str, id: &str) -> Result<Vec<Extra>, String> {
    let mut stmt = conn
        .prepare("SELECT field, value, hlc FROM sync_extra_fields WHERE record_type = ?1 AND record_id = ?2 ORDER BY field")
        .map_err(|e| format!("read extra fields: {e}"))?;
    let rows = stmt
        .query_map(params![record_type, id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
            ))
        })
        .map_err(|e| format!("read extra fields: {e}"))?;
    let mut out = Vec::new();
    for row in rows {
        let (field, text, clock) = row.map_err(|e| format!("read extra fields: {e}"))?;
        let parsed: Json = serde_json::from_str(&text).map_err(|e| {
            format!("an extra field {field} of {record_type} {id} is not JSON: {e}")
        })?;
        out.push(Extra {
            field,
            value: from_serde(&parsed),
            clock,
        });
    }
    Ok(out)
}

/// Replaces the extra fields of a record with `extras`. Every value must have a canonical form; the caller
/// checks that before it writes (see [`has_canonical_form`]).
pub fn write_extras(
    conn: &Connection,
    record_type: &str,
    id: &str,
    extras: &[Extra],
) -> Result<(), String> {
    conn.execute(
        "DELETE FROM sync_extra_fields WHERE record_type = ?1 AND record_id = ?2",
        params![record_type, id],
    )
    .map_err(|e| format!("clear extra fields: {e}"))?;
    for extra in extras {
        let text = canonicalize(&extra.value).map_err(|e| e.message)?;
        conn.execute(
            "INSERT INTO sync_extra_fields (record_type, record_id, field, value, hlc) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![record_type, id, extra.field, text, extra.clock],
        )
        .map_err(|e| format!("write extra field {}: {e}", extra.field))?;
    }
    Ok(())
}

/// True when every value of the record has a canonical JSON form. A value with a float, an unsafe integer
/// or a lone surrogate has none, so the mapper refuses the record instead of storing it.
pub fn has_canonical_form(state: &RecordState) -> bool {
    state
        .fields
        .values()
        .all(|(value, _)| canonicalize(value).is_ok())
}

/// A record the mapper holds: the incoming record (merged with any earlier hold of the same id), why it is
/// held, and the record it waits on, when that is the reason.
#[derive(Clone, Debug, PartialEq)]
pub struct Held {
    pub record_type: String,
    pub record_id: String,
    pub state: RecordState,
    pub reason: String,
    pub waiting_on: Option<String>,
}

/// Every held record's (type, id), in key order.
pub fn held_keys(conn: &Connection) -> Result<Vec<(String, String)>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT record_type, record_id FROM sync_held_records ORDER BY record_type, record_id",
        )
        .map_err(|e| format!("list held records: {e}"))?;
    stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|e| format!("list held records: {e}"))?
        .collect::<Result<_, _>>()
        .map_err(|e| format!("list held records: {e}"))
}

/// Every held record, in key order. Each state is what the hold stored.
pub fn held_records(conn: &Connection) -> Result<Vec<Held>, String> {
    let mut stmt = conn
        .prepare("SELECT record_type, record_id, state, reason, waiting_on FROM sync_held_records ORDER BY record_type, record_id")
        .map_err(|e| format!("list held records: {e}"))?;
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, Option<String>>(4)?,
            ))
        })
        .map_err(|e| format!("list held records: {e}"))?;
    let mut out = Vec::new();
    for row in rows {
        let (record_type, record_id, text, reason, waiting_on) =
            row.map_err(|e| format!("list held records: {e}"))?;
        out.push(Held {
            record_type,
            record_id,
            state: parse_state(&text)?,
            reason,
            waiting_on,
        });
    }
    Ok(out)
}

/// Takes the held records of one id out of the table, and returns them.
pub fn take_held(conn: &Connection, record_type: &str, id: &str) -> Result<Vec<Held>, String> {
    let mut stmt = conn
        .prepare("SELECT state, reason, waiting_on FROM sync_held_records WHERE record_type = ?1 AND record_id = ?2")
        .map_err(|e| format!("read held record: {e}"))?;
    let rows = stmt
        .query_map(params![record_type, id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
            ))
        })
        .map_err(|e| format!("read held record: {e}"))?;
    let mut out = Vec::new();
    for row in rows {
        let (text, reason, waiting_on) = row.map_err(|e| format!("read held record: {e}"))?;
        out.push(Held {
            record_type: record_type.to_string(),
            record_id: id.to_string(),
            state: parse_state(&text)?,
            reason,
            waiting_on,
        });
    }
    conn.execute(
        "DELETE FROM sync_held_records WHERE record_type = ?1 AND record_id = ?2",
        params![record_type, id],
    )
    .map_err(|e| format!("take held record: {e}"))?;
    Ok(out)
}

/// Holds a record, replacing any earlier hold of the same id. The caller has checked its canonical form.
pub fn put_held(conn: &Connection, held: &Held) -> Result<(), String> {
    let text = canonicalize(&record_json(&held.state)).map_err(|e| e.message)?;
    conn.execute(
        "INSERT OR REPLACE INTO sync_held_records (record_type, record_id, state, reason, waiting_on)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![
            held.record_type,
            held.record_id,
            text,
            held.reason,
            held.waiting_on
        ],
    )
    .map_err(|e| format!("hold {} {}: {e}", held.record_type, held.record_id))?;
    Ok(())
}

/// The record a duplicate was held in favour of: the lower id that keeps the name, the code, or the slip.
/// `None` when the record is not held as a duplicate.
pub fn duplicate_keeper(
    conn: &Connection,
    record_type: &str,
    id: &str,
) -> Result<Option<String>, String> {
    let keeper: Option<Option<String>> = conn
        .query_row(
            "SELECT waiting_on FROM sync_held_records WHERE record_type = ?1 AND record_id = ?2 AND reason = 'duplicate'",
            params![record_type, id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("read a duplicate: {e}"))?;
    Ok(keeper.flatten())
}

/// The held record under this id, if there is one.
pub fn held_one(conn: &Connection, record_type: &str, id: &str) -> Result<Option<Held>, String> {
    let row: Option<(String, String, Option<String>)> = conn
        .query_row(
            "SELECT state, reason, waiting_on FROM sync_held_records WHERE record_type = ?1 AND record_id = ?2",
            params![record_type, id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .map_err(|e| format!("read a held record: {e}"))?;
    match row {
        None => Ok(None),
        Some((text, reason, waiting_on)) => Ok(Some(Held {
            record_type: record_type.to_string(),
            record_id: id.to_string(),
            state: parse_state(&text)?,
            reason,
            waiting_on,
        })),
    }
}

/// Whether a record is held under this id.
pub fn is_held(conn: &Connection, record_type: &str, id: &str) -> Result<bool, String> {
    let found: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM sync_held_records WHERE record_type = ?1 AND record_id = ?2",
            params![record_type, id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("read a held record: {e}"))?;
    Ok(found.is_some())
}

/// Replaces the Needs review reasons of a record.
pub fn set_review(
    conn: &Connection,
    record_type: &str,
    id: &str,
    reasons: &[String],
) -> Result<(), String> {
    conn.execute(
        "DELETE FROM sync_review WHERE record_type = ?1 AND record_id = ?2",
        params![record_type, id],
    )
    .map_err(|e| format!("clear review flags: {e}"))?;
    for reason in reasons {
        conn.execute(
            "INSERT OR IGNORE INTO sync_review (record_type, record_id, reason) VALUES (?1, ?2, ?3)",
            params![record_type, id, reason],
        )
        .map_err(|e| format!("flag {record_type} {id}: {e}"))?;
    }
    Ok(())
}

/// Removes one reason from a record's Needs review flags, and keeps the others.
pub fn clear_review(
    conn: &Connection,
    record_type: &str,
    id: &str,
    reason: &str,
) -> Result<(), String> {
    conn.execute(
        "DELETE FROM sync_review WHERE record_type = ?1 AND record_id = ?2 AND reason = ?3",
        params![record_type, id, reason],
    )
    .map_err(|e| format!("clear review flag {reason} of {record_type} {id}: {e}"))?;
    Ok(())
}

/// Adds one reason to a record's Needs review flags, and keeps the reasons it has.
pub fn flag_review(
    conn: &Connection,
    record_type: &str,
    id: &str,
    reason: &str,
) -> Result<(), String> {
    conn.execute(
        "INSERT OR IGNORE INTO sync_review (record_type, record_id, reason) VALUES (?1, ?2, ?3)",
        params![record_type, id, reason],
    )
    .map_err(|e| format!("flag {record_type} {id}: {e}"))?;
    Ok(())
}

/// The Needs review reasons of a record, sorted.
pub fn review_of(conn: &Connection, record_type: &str, id: &str) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare("SELECT reason FROM sync_review WHERE record_type = ?1 AND record_id = ?2 ORDER BY reason")
        .map_err(|e| format!("read review flags: {e}"))?;
    stmt.query_map(params![record_type, id], |r| r.get(0))
        .map_err(|e| format!("read review flags: {e}"))?
        .collect::<Result<_, _>>()
        .map_err(|e| format!("read review flags: {e}"))
}

fn parse_state(text: &str) -> Result<RecordState, String> {
    let json: Json =
        serde_json::from_str(text).map_err(|e| format!("a held record is not JSON: {e}"))?;
    record_of(&from_serde(&json)).map_err(|e| format!("a held record is malformed: {}", e.message))
}
