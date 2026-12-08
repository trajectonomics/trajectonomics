//! The sync side tables, and the triggers that keep them (OpenJot ADR 0023).
//!
//! The live tables hold only live rows. `sync_rows` keeps each synced row's clock and, once it is
//! deleted, its tombstone. `sync_field_clocks` keeps a field's clock where it was edited after the
//! row's base clock. Triggers generated from `tables.rs` write both, so every write path and every
//! foreign-key cascade is covered without any application code calling them.

use std::collections::BTreeMap;

use rusqlite::{Connection, OptionalExtension, params, params_from_iter, types::Value};
use serde_json::{Map, Value as Json};

use super::clock::{self, CLOCK_SQL, FLOOR_CLOCK_SQL, NOW_MS_SQL, OLD_FLOOR_CLOCK_SQL};
use super::tables::{CHILDREN, Child, SYNCED, Synced, key_expr, quote};

const SIDE_TABLES: &str = "
CREATE TABLE IF NOT EXISTS sync_rows (
    tbl TEXT NOT NULL,
    row_id TEXT NOT NULL,
    base_hlc TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    deleted_hlc TEXT,
    tombstone TEXT,
    deleted_at TEXT,
    PRIMARY KEY (tbl, row_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS sync_field_clocks (
    tbl TEXT NOT NULL,
    row_id TEXT NOT NULL,
    field TEXT NOT NULL,
    hlc TEXT NOT NULL,
    PRIMARY KEY (tbl, row_id, field)
) WITHOUT ROWID;
";

const MAX_JSON_COLUMNS: usize = 60;
const DELETED_AT_SQL: &str = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

/// One row's clock state. `deleted_hlc` is resolved: when the row was never deleted, it is the base.
#[derive(Debug, Clone, PartialEq)]
pub struct RowState {
    pub base_hlc: String,
    pub deleted: bool,
    pub deleted_hlc: String,
    pub tombstone: Option<Json>,
    pub deleted_at: Option<String>,
    pub field_clocks: BTreeMap<String, String>,
}

#[derive(Debug, Clone)]
pub(crate) struct Column {
    pub name: String,
    pub pk: i64,
}

/// A child table as the triggers see it: its columns, and its field on the parent record.
#[derive(Debug, Clone)]
pub(crate) struct ChildInfo {
    pub table: &'static str,
    pub field: &'static str,
    pub columns: Vec<Column>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Trigger {
    pub name: String,
    pub sql: String,
}

/// Creates the side tables, the clock row and the triggers, and backfills any synced row that has
/// no sync entry yet. Every table `init_db` creates must exist before this runs.
pub fn install(conn: &Connection) -> Result<(), String> {
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin sync install: {e}"))?;
    tx.execute_batch(SIDE_TABLES)
        .map_err(|e| format!("create sync tables: {e}"))?;
    tx.execute_batch(clock::CLOCK_DDL)
        .map_err(|e| format!("create sync clock: {e}"))?;
    tx.execute(clock::CLOCK_SEED, [])
        .map_err(|e| format!("seed sync clock: {e}"))?;

    let mut children = Vec::new();
    for child in CHILDREN {
        if table_exists(&tx, child.table)? {
            children.push(child_info(&tx, child)?);
        }
    }
    for synced in SYNCED {
        if !table_exists(&tx, synced.table)? {
            continue;
        }
        let columns = columns(&tx, synced.table)?;
        for trigger in synced_triggers(synced, &columns, &children)? {
            install_trigger(&tx, &trigger)?;
        }
    }
    for child in &children {
        for trigger in child_triggers(child)? {
            install_trigger(&tx, &trigger)?;
        }
    }
    backfill(&tx)?;
    tx.commit().map_err(|e| format!("commit sync install: {e}"))
}

/// Drops every sync trigger. A test that drops a column calls this first: SQLite refuses to drop a
/// column that a trigger names.
#[cfg(test)]
pub(crate) fn drop_triggers(conn: &Connection) -> Result<(), String> {
    let names: Vec<String> = {
        let mut stmt = conn
            .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND substr(name, 1, 5) = 'sync_'")
            .map_err(|e| format!("list sync triggers: {e}"))?;
        stmt.query_map([], |r| r.get(0))
            .map_err(|e| format!("list sync triggers: {e}"))?
            .collect::<Result<_, _>>()
            .map_err(|e| format!("list sync triggers: {e}"))?
    };
    for name in names {
        conn.execute_batch(&format!("DROP TRIGGER IF EXISTS {}", quote(&name)))
            .map_err(|e| format!("drop trigger {name}: {e}"))?;
    }
    Ok(())
}

/// The clock state of one row, or `None` when the row was never synced.
pub fn row_state(conn: &Connection, tbl: &str, key: &str) -> Result<Option<RowState>, String> {
    let row: Option<(String, i64, Option<String>, Option<String>, Option<String>)> = conn
        .query_row(
            "SELECT base_hlc, deleted, deleted_hlc, tombstone, deleted_at FROM sync_rows
             WHERE tbl = ?1 AND row_id = ?2",
            params![tbl, key],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()
        .map_err(|e| format!("read sync row: {e}"))?;
    let Some((base_hlc, deleted, deleted_hlc, tombstone, deleted_at)) = row else {
        return Ok(None);
    };
    let mut stmt = conn
        .prepare("SELECT field, hlc FROM sync_field_clocks WHERE tbl = ?1 AND row_id = ?2")
        .map_err(|e| format!("read field clocks: {e}"))?;
    let field_clocks = stmt
        .query_map(params![tbl, key], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })
        .map_err(|e| format!("read field clocks: {e}"))?
        .collect::<Result<BTreeMap<_, _>, _>>()
        .map_err(|e| format!("read field clocks: {e}"))?;
    let tombstone = tombstone
        .map(|text| serde_json::from_str(&text).map_err(|e| format!("read tombstone: {e}")))
        .transpose()?;
    Ok(Some(RowState {
        deleted: deleted != 0,
        deleted_hlc: deleted_hlc.unwrap_or_else(|| base_hlc.clone()),
        base_hlc,
        tombstone,
        deleted_at,
        field_clocks,
    }))
}

/// The clock of one field: its own clock when it was edited after the base, else the base. The
/// field `_deleted` resolves to the deleted clock. `None` when the row was never synced.
pub fn field_clock(
    conn: &Connection,
    tbl: &str,
    key: &str,
    field: &str,
) -> Result<Option<String>, String> {
    let sql = if field == "_deleted" {
        "SELECT COALESCE(deleted_hlc, base_hlc) FROM sync_rows WHERE tbl = ?1 AND row_id = ?2"
    } else {
        "SELECT COALESCE(
            (SELECT f.hlc FROM sync_field_clocks f WHERE f.tbl = sync_rows.tbl AND f.row_id = sync_rows.row_id AND f.field = ?3),
            base_hlc)
         FROM sync_rows WHERE tbl = ?1 AND row_id = ?2"
    };
    let found = if field == "_deleted" {
        conn.query_row(sql, params![tbl, key], |r| r.get(0))
            .optional()
    } else {
        conn.query_row(sql, params![tbl, key, field], |r| r.get(0))
            .optional()
    };
    found.map_err(|e| format!("read field clock: {e}"))
}

/// Brings a deleted row back from its tombstone, with its children (a record's tags, claims and
/// legs). The row keeps its old base clock and field clocks; only the `deleted` clock changes, to
/// a fresh tick. Returns `false` when the row has no tombstone.
pub fn restore_row(conn: &Connection, tbl: &str, key: &str) -> Result<bool, String> {
    let Some(state) = row_state(conn, tbl, key)? else {
        return Ok(false);
    };
    let Some(tombstone) = state.tombstone.as_ref().filter(|_| state.deleted) else {
        return Ok(false);
    };
    let object = tombstone
        .as_object()
        .ok_or_else(|| format!("the tombstone of {tbl} {key} is not an object"))?;
    if !SYNCED.iter().any(|s| s.table == tbl) {
        return Err(format!("{tbl} is not a synced table"));
    }
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin restore: {e}"))?;
    if !insert_from_json(&tx, tbl, object, &[])? {
        return Err(format!(
            "{tbl} {key} cannot be restored: a foreign key refuses it"
        ));
    }
    if tbl == "records" {
        for child in CHILDREN {
            if !table_exists(&tx, child.table)? {
                continue;
            }
            let Some(items) = object.get(child.field).and_then(Json::as_array) else {
                continue;
            };
            for item in items {
                let Some(item) = item.as_object() else {
                    return Err(format!(
                        "a {} tombstone entry is not an object",
                        child.field
                    ));
                };
                // A child whose target was deleted since (a tag, say) is skipped; the rest return.
                insert_from_json(
                    &tx,
                    child.table,
                    item,
                    &[("record_id", Value::Text(key.to_string()))],
                )?;
            }
        }
    }
    tx.execute(
        "DELETE FROM sync_field_clocks WHERE tbl = ?1 AND row_id = ?2",
        params![tbl, key],
    )
    .map_err(|e| format!("clear field clocks: {e}"))?;
    for (field, hlc) in &state.field_clocks {
        tx.execute(
            "INSERT INTO sync_field_clocks (tbl, row_id, field, hlc) VALUES (?1, ?2, ?3, ?4)",
            params![tbl, key, field, hlc],
        )
        .map_err(|e| format!("restore field clock: {e}"))?;
    }
    let fresh = clock::tick_db(&tx)?;
    tx.execute(
        "UPDATE sync_rows SET base_hlc = ?3, deleted = 0, deleted_hlc = ?4, tombstone = NULL, deleted_at = NULL
         WHERE tbl = ?1 AND row_id = ?2",
        params![tbl, key, state.base_hlc, fresh],
    )
    .map_err(|e| format!("restore sync row: {e}"))?;
    tx.commit().map_err(|e| format!("commit restore: {e}"))?;
    Ok(true)
}

/// Gives a live row the floor clock: its base becomes the floor and its field clocks are cleared,
/// so an edit or a delete on any phone is newer than the row (ADR 0023). Writes no tick.
pub fn set_floor(conn: &Connection, tbl: &str, key: &str) -> Result<(), String> {
    conn.execute(
        &format!(
            // A row already at the floor is left alone, so a start with nothing to change writes
            // nothing (seed_defaults calls this for every seed on every start).
            "UPDATE sync_rows SET base_hlc = {FLOOR_CLOCK_SQL}
             WHERE tbl = ?1 AND row_id = ?2 AND base_hlc <> {FLOOR_CLOCK_SQL}"
        ),
        params![tbl, key],
    )
    .map_err(|e| format!("floor clock of {tbl} {key}: {e}"))?;
    conn.execute(
        "DELETE FROM sync_field_clocks WHERE tbl = ?1 AND row_id = ?2",
        params![tbl, key],
    )
    .map_err(|e| format!("clear field clocks of {tbl} {key}: {e}"))?;
    Ok(())
}

/// Moves the floor clock that installs wrote before the floor was the zero clock (ADR 0023, decision 6) to the zero clock: a
/// row's base clock and a field clock that hold this device's old floor. Without it, the same seed on two phones would carry
/// two clocks that differ only by device id, and the second phone would push its seeds back. Idempotent: once no row holds the
/// old floor, it changes nothing.
pub fn move_old_floor(conn: &Connection) -> Result<(), String> {
    conn.execute(
        &format!(
            "UPDATE sync_rows SET base_hlc = {FLOOR_CLOCK_SQL} WHERE base_hlc = {OLD_FLOOR_CLOCK_SQL}"
        ),
        [],
    )
    .map_err(|e| format!("move the floor of the rows: {e}"))?;
    conn.execute(
        &format!(
            "UPDATE sync_field_clocks SET hlc = {FLOOR_CLOCK_SQL} WHERE hlc = {OLD_FLOOR_CLOCK_SQL}"
        ),
        [],
    )
    .map_err(|e| format!("move the floor of the fields: {e}"))?;
    Ok(())
}

/// Writes one seed the app makes itself (a bank, a default category, a merchant rule). A seed the
/// person deleted is never written again. Otherwise it is inserted if missing; a row still exactly
/// as seeded, with no edit and this device's backfill or insert tick, gets the floor clock.
pub fn seed_row(
    conn: &Connection,
    tbl: &str,
    key_cols: &[(&str, Value)],
    cols: &[(&str, Value)],
) -> Result<(), String> {
    let key = match key_cols {
        [(_, Value::Text(text))] => text.as_str(),
        _ => return Err(format!("a seed of {tbl} needs one text key")),
    };
    let deleted: Option<i64> = conn
        .query_row(
            "SELECT deleted FROM sync_rows WHERE tbl = ?1 AND row_id = ?2",
            params![tbl, key],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("read seed {tbl} {key}: {e}"))?;
    if deleted == Some(1) {
        return Ok(());
    }
    let all: Vec<&(&str, Value)> = key_cols.iter().chain(cols).collect();
    let names: Vec<String> = all.iter().map(|(name, _)| quote(name)).collect();
    let marks: Vec<String> = (1..=all.len()).map(|i| format!("?{i}")).collect();
    conn.execute(
        &format!(
            "INSERT OR IGNORE INTO {} ({}) VALUES ({})",
            quote(tbl),
            names.join(", "),
            marks.join(", ")
        ),
        params_from_iter(all.iter().map(|(_, v)| v.clone())),
    )
    .map_err(|e| format!("seed {tbl} {key}: {e}"))?;

    let matching: Vec<String> = all
        .iter()
        .enumerate()
        .map(|(i, (name, _))| format!("{} IS ?{}", quote(name), i + 1))
        .collect();
    let same: i64 = conn
        .query_row(
            &format!(
                "SELECT COUNT(*) FROM {} WHERE {}",
                quote(tbl),
                matching.join(" AND ")
            ),
            params_from_iter(all.iter().map(|(_, v)| v.clone())),
            |r| r.get(0),
        )
        .map_err(|e| format!("check seed {tbl} {key}: {e}"))?;
    if same == 0 {
        return Ok(());
    }
    let untouched: bool = conn
        .query_row(
            "SELECT EXISTS (SELECT 1 FROM sync_rows s
                WHERE s.tbl = ?1 AND s.row_id = ?2
                  AND substr(s.base_hlc, 17) = (SELECT device_id FROM sync_clock WHERE id = 1)
                  AND NOT EXISTS (SELECT 1 FROM sync_field_clocks f
                      WHERE f.tbl = s.tbl AND f.row_id = s.row_id))",
            params![tbl, key],
            |r| r.get(0),
        )
        .map_err(|e| format!("check seed clock {tbl} {key}: {e}"))?;
    if untouched {
        set_floor(conn, tbl, key)?;
    }
    Ok(())
}

fn table_exists(conn: &Connection, name: &str) -> Result<bool, String> {
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1",
            params![name],
            |r| r.get(0),
        )
        .map_err(|e| format!("inspect table {name}: {e}"))?;
    Ok(count > 0)
}

fn columns(conn: &Connection, table: &str) -> Result<Vec<Column>, String> {
    let mut stmt = conn
        .prepare("SELECT name, pk FROM pragma_table_info(?1) ORDER BY cid")
        .map_err(|e| format!("inspect {table} columns: {e}"))?;
    stmt.query_map(params![table], |r| {
        Ok(Column {
            name: r.get(0)?,
            pk: r.get(1)?,
        })
    })
    .map_err(|e| format!("inspect {table} columns: {e}"))?
    .collect::<Result<_, _>>()
    .map_err(|e| format!("inspect {table} columns: {e}"))
}

fn child_info(conn: &Connection, child: &Child) -> Result<ChildInfo, String> {
    Ok(ChildInfo {
        table: child.table,
        field: child.field,
        columns: columns(conn, child.table)?,
    })
}

fn install_trigger(conn: &Connection, trigger: &Trigger) -> Result<(), String> {
    let stored: Option<String> = conn
        .query_row(
            "SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = ?1",
            params![trigger.name],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("read trigger {}: {e}", trigger.name))?;
    if stored.as_deref() == Some(trigger.sql.as_str()) {
        return Ok(());
    }
    conn.execute_batch(&format!(
        "DROP TRIGGER IF EXISTS {}; {};",
        quote(&trigger.name),
        trigger.sql
    ))
    .map_err(|e| format!("create trigger {}: {e}", trigger.name))
}

/// Gives every synced row that has no sync entry one, at a single tick. Runs only when some row is
/// missing, so a start with nothing to backfill ticks nothing.
fn backfill(conn: &Connection) -> Result<(), String> {
    let mut missing = 0_i64;
    let mut pending = Vec::new();
    for synced in SYNCED {
        if !table_exists(conn, synced.table)? {
            continue;
        }
        let key = key_expr(&quote(synced.table), synced.key);
        let present = key_present(&quote(synced.table), synced.key);
        let count: i64 = conn
            .query_row(
                &format!(
                    "SELECT COUNT(*) FROM {t} WHERE {present} AND NOT EXISTS (
                        SELECT 1 FROM sync_rows s WHERE s.tbl = '{name}' AND s.row_id = {key})",
                    t = quote(synced.table),
                    name = synced.table,
                ),
                [],
                |r| r.get(0),
            )
            .map_err(|e| format!("count unsynced {}: {e}", synced.table))?;
        missing += count;
        if count > 0 {
            pending.push((synced, key, present));
        }
    }
    if missing == 0 {
        return Ok(());
    }
    conn.execute(&clock::tick_sql(NOW_MS_SQL), [])
        .map_err(|e| format!("tick for backfill: {e}"))?;
    for (synced, key, present) in pending {
        conn.execute(
            &format!(
                "INSERT INTO sync_rows (tbl, row_id, base_hlc)
                 SELECT '{name}', {key}, {CLOCK_SQL} FROM {t}
                 WHERE {present} AND NOT EXISTS (SELECT 1 FROM sync_rows s WHERE s.tbl = '{name}' AND s.row_id = {key})",
                t = quote(synced.table),
                name = synced.table,
            ),
            [],
        )
        .map_err(|e| format!("backfill {}: {e}", synced.table))?;
    }
    Ok(())
}

/// True when every key column of a row is set. A row with a NULL key is never synced.
fn key_present(prefix: &str, key: &[&str]) -> String {
    key.iter()
        .map(|c| format!("{prefix}.{} IS NOT NULL", quote(c)))
        .collect::<Vec<_>>()
        .join(" AND ")
}

/// Inserts a tombstone's row. `Ok(false)` when a foreign key refuses it (its target was deleted
/// since), so the caller can skip it; the statement leaves nothing behind.
fn insert_from_json(
    conn: &Connection,
    table: &str,
    object: &Map<String, Json>,
    extra: &[(&str, Value)],
) -> Result<bool, String> {
    let present: Vec<String> = columns(conn, table)?.into_iter().map(|c| c.name).collect();
    let mut names = Vec::new();
    let mut values = Vec::new();
    for (name, value) in object {
        if present.contains(name) {
            names.push(quote(name));
            values.push(json_value(value)?);
        }
    }
    for (name, value) in extra {
        names.push(quote(name));
        values.push(value.clone());
    }
    if names.is_empty() {
        return Err(format!(
            "the tombstone of {table} has no column this database has"
        ));
    }
    let placeholders: Vec<String> = (1..=names.len()).map(|i| format!("?{i}")).collect();
    match conn.execute(
        &format!(
            "INSERT INTO {} ({}) VALUES ({})",
            quote(table),
            names.join(", "),
            placeholders.join(", ")
        ),
        params_from_iter(values),
    ) {
        Ok(_) => Ok(true),
        Err(error) if is_foreign_key_violation(&error) => Ok(false),
        Err(error) => Err(format!("restore into {table}: {error}")),
    }
}

fn is_foreign_key_violation(error: &rusqlite::Error) -> bool {
    matches!(
        error,
        rusqlite::Error::SqliteFailure(code, _)
            if code.extended_code == rusqlite::ffi::SQLITE_CONSTRAINT_FOREIGNKEY
    )
}

fn json_value(value: &Json) -> Result<Value, String> {
    Ok(match value {
        Json::Null => Value::Null,
        Json::Bool(b) => Value::Integer(i64::from(*b)),
        Json::Number(n) => match n.as_i64() {
            Some(int) => Value::Integer(int),
            None => Value::Real(n.as_f64().ok_or("a tombstone number is out of range")?),
        },
        Json::String(s) => Value::Text(s.clone()),
        Json::Array(_) | Json::Object(_) => {
            return Err("a tombstone column holds a nested value".to_string());
        }
    })
}

fn check_columns(table: &str, columns: &[Column]) -> Result<(), String> {
    if columns.len() > MAX_JSON_COLUMNS {
        return Err(format!(
            "{table} has {} columns; a tombstone holds at most {MAX_JSON_COLUMNS}",
            columns.len()
        ));
    }
    if let Some(column) = columns.iter().find(|c| c.name.starts_with('_')) {
        return Err(format!(
            "{table}.{} starts with _, which names a child field",
            column.name
        ));
    }
    Ok(())
}

/// The three triggers of a synced table. The tombstone and the clock writes are generated from the
/// columns and the child tables that exist when the triggers are made.
pub(crate) fn synced_triggers(
    synced: &Synced,
    columns: &[Column],
    children: &[ChildInfo],
) -> Result<Vec<Trigger>, String> {
    let table = synced.table;
    check_columns(table, columns)?;
    let tick = format!("{};", clock::tick_sql(NOW_MS_SQL));
    let key_new = key_expr("NEW", synced.key);
    let key_old = key_expr("OLD", synced.key);
    let present_new = key_present("NEW", synced.key);
    let present_old = key_present("OLD", synced.key);
    let stamped: Vec<&str> = columns
        .iter()
        .map(|c| c.name.as_str())
        .filter(|c| !synced.key.contains(c) && !synced.device_local.contains(c))
        .collect();
    let watched: Vec<&str> = columns
        .iter()
        .map(|c| c.name.as_str())
        .filter(|c| !synced.device_local.contains(c))
        .collect();
    if watched.is_empty() {
        return Err(format!("{table} has no column that syncs"));
    }
    let when = watched
        .iter()
        .map(|c| format!("OLD.{q} IS NOT NEW.{q}", q = quote(c)))
        .collect::<Vec<_>>()
        .join(" OR ");
    let base_insert = |key: &str| {
        format!(
            "INSERT INTO sync_rows (tbl, row_id, base_hlc, deleted, deleted_hlc, tombstone, deleted_at)
             VALUES ('{table}', {key}, {CLOCK_SQL}, 0, NULL, NULL, NULL)"
        )
    };
    let ins_body = format!(
        "{tick}
         {base} ON CONFLICT (tbl, row_id) DO UPDATE SET base_hlc = excluded.base_hlc, deleted = 0,
             deleted_hlc = NULL, tombstone = NULL, deleted_at = NULL;
         DELETE FROM sync_field_clocks WHERE tbl = '{table}' AND row_id = {key_new};",
        base = base_insert(&key_new),
    );
    let mut upd_body = format!(
        "{tick}
         UPDATE OR REPLACE sync_rows SET row_id = {key_new}
             WHERE tbl = '{table}' AND row_id = {key_old} AND {key_old} <> {key_new};
         UPDATE OR REPLACE sync_field_clocks SET row_id = {key_new}
             WHERE tbl = '{table}' AND row_id = {key_old} AND {key_old} <> {key_new};
         {base} ON CONFLICT (tbl, row_id) DO NOTHING;",
        base = base_insert(&key_new),
    );
    for column in &stamped {
        upd_body.push_str(&format!(
            "\n         INSERT INTO sync_field_clocks (tbl, row_id, field, hlc)
             SELECT '{table}', {key_new}, '{column}', {CLOCK_SQL}
             WHERE OLD.{q} IS NOT NEW.{q}
             ON CONFLICT (tbl, row_id, field) DO UPDATE SET hlc = excluded.hlc;",
            q = quote(column),
        ));
    }
    let tombstone = tombstone_json(synced, columns, children);
    let del_body = format!(
        "{tick}
         INSERT INTO sync_rows (tbl, row_id, base_hlc, deleted, deleted_hlc, tombstone, deleted_at)
             VALUES ('{table}', {key_old}, {CLOCK_SQL}, 1, {CLOCK_SQL}, {tombstone}, {DELETED_AT_SQL})
             ON CONFLICT (tbl, row_id) DO UPDATE SET deleted = 1, deleted_hlc = excluded.deleted_hlc,
                 tombstone = excluded.tombstone, deleted_at = excluded.deleted_at;"
    );
    Ok(vec![
        Trigger {
            name: format!("sync_ins_{table}"),
            sql: format!(
                "CREATE TRIGGER sync_ins_{table} AFTER INSERT ON {t}\nWHEN {present_new}\nBEGIN\n{ins_body}\nEND",
                t = quote(table)
            ),
        },
        Trigger {
            name: format!("sync_upd_{table}"),
            sql: format!(
                "CREATE TRIGGER sync_upd_{table} AFTER UPDATE ON {t}\nWHEN ({when}) AND {present_new}\nBEGIN\n{upd_body}\nEND",
                t = quote(table)
            ),
        },
        Trigger {
            name: format!("sync_del_{table}"),
            sql: format!(
                "CREATE TRIGGER sync_del_{table} BEFORE DELETE ON {t}\nWHEN {present_old}\nBEGIN\n{del_body}\nEND",
                t = quote(table)
            ),
        },
    ])
}

/// The tombstone's JSON: every column, then (for `records`) each child table as a JSON array.
fn tombstone_json(synced: &Synced, columns: &[Column], children: &[ChildInfo]) -> String {
    let mut pairs: Vec<String> = columns
        .iter()
        .map(|c| format!("'{}', OLD.{}", c.name, quote(&c.name)))
        .collect();
    if synced.table == "records" {
        for child in children {
            let fields: Vec<String> = child
                .columns
                .iter()
                .filter(|c| c.name != "record_id")
                .map(|c| format!("'{n}', {q}", n = c.name, q = quote(&c.name)))
                .collect();
            let mut order: Vec<&Column> = child.columns.iter().filter(|c| c.pk > 0).collect();
            order.sort_by_key(|c| c.pk);
            let order: Vec<String> = order.iter().map(|c| quote(&c.name)).collect();
            pairs.push(format!(
                "'{field}', (SELECT json_group_array(json_object({fields}) ORDER BY {order})
                   FROM {t} WHERE \"record_id\" = OLD.{id})",
                field = child.field,
                fields = fields.join(", "),
                order = order.join(", "),
                t = quote(child.table),
                id = quote(synced.key[0]),
            ));
        }
    }
    format!("json_object({})", pairs.join(", "))
}

/// The sync-field stamp for a child table's row: the parent record's field gets a fresh clock.
fn child_triggers(child: &ChildInfo) -> Result<Vec<Trigger>, String> {
    check_columns(child.table, &child.columns)?;
    let tick = format!("{};", clock::tick_sql(NOW_MS_SQL));
    let parent_exists = |which: &str| {
        format!("EXISTS (SELECT 1 FROM \"records\" WHERE \"id\" = {which}.\"record_id\")")
    };
    let stamp = |which: &str| {
        format!(
            "{tick}
         INSERT INTO sync_field_clocks (tbl, row_id, field, hlc)
             VALUES ('records', CAST({which}.\"record_id\" AS TEXT), '{field}', {CLOCK_SQL})
             ON CONFLICT (tbl, row_id, field) DO UPDATE SET hlc = excluded.hlc;",
            field = child.field,
        )
    };
    let table = child.table;
    let when_changed = child
        .columns
        .iter()
        .map(|c| format!("OLD.{q} IS NOT NEW.{q}", q = quote(&c.name)))
        .collect::<Vec<_>>()
        .join(" OR ");
    Ok(vec![
        Trigger {
            name: format!("sync_child_ins_{table}"),
            sql: format!(
                "CREATE TRIGGER sync_child_ins_{table} AFTER INSERT ON {t}\nWHEN {exists}\nBEGIN\n{body}\nEND",
                t = quote(table),
                exists = parent_exists("NEW"),
                body = stamp("NEW"),
            ),
        },
        Trigger {
            name: format!("sync_child_upd_{table}"),
            sql: format!(
                "CREATE TRIGGER sync_child_upd_{table} AFTER UPDATE ON {t}\nWHEN {exists} AND ({when_changed})\nBEGIN\n{body}\nEND",
                t = quote(table),
                exists = parent_exists("NEW"),
                body = stamp("NEW"),
            ),
        },
        Trigger {
            name: format!("sync_child_del_{table}"),
            sql: format!(
                "CREATE TRIGGER sync_child_del_{table} AFTER DELETE ON {t}\nWHEN {exists}\nBEGIN\n{body}\nEND",
                t = quote(table),
                exists = parent_exists("OLD"),
                body = stamp("OLD"),
            ),
        },
    ])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_table_with_sixty_one_columns_is_refused() {
        let columns: Vec<Column> = (0..61)
            .map(|i| Column {
                name: format!("c{i}"),
                pk: 0,
            })
            .collect();
        let synced = &Synced {
            table: "wide",
            record_type: "x",
            key: &["c0"],
            device_local: &[],
        };
        assert!(synced_triggers(synced, &columns, &[]).is_err());
    }

    #[test]
    fn a_column_that_starts_with_an_underscore_is_refused() {
        let columns = vec![
            Column {
                name: "id".into(),
                pk: 1,
            },
            Column {
                name: "_tags".into(),
                pk: 0,
            },
        ];
        let synced = &Synced {
            table: "bad",
            record_type: "x",
            key: &["id"],
            device_local: &[],
        };
        assert!(synced_triggers(synced, &columns, &[]).is_err());
    }
}
