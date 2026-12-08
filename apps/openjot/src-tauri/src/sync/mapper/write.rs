//! The SQL writes of one row: its columns, its child tables, its clock state and its tombstone.
//!
//! A write goes through the sync triggers, which tick the clock and stamp the changed columns. The
//! caller then overwrites the clocks with the merged ones (`set_clocks`), so an apply never leaves a
//! local tick on a record (`sync-mapper.md`, "Apply rules").

use rusqlite::{Transaction, params, params_from_iter, types::Value};

use super::ZERO_CLOCK;
use crate::legs::RecordLeg;
use crate::sync::tables::{Synced, quote};

/// What one decoded record writes: its columns, the clock of each column or child field, and the child
/// lists of a transaction (`None` leaves a child table alone).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Writes {
    pub columns: Vec<(String, Value)>,
    /// The clock of each column, or of each child field (`_tags`, `_claims`, `_legs`).
    pub stamps: Vec<(String, String)>,
    pub tags: Option<Vec<String>>,
    pub claims: Option<Vec<(String, i64)>>,
    pub legs: Option<Vec<RecordLeg>>,
}

impl Writes {
    /// Sets a column to a value, with the clock it carries.
    pub fn set(&mut self, column: &str, value: Value, clock: &str) {
        self.columns.push((column.to_string(), value));
        self.stamps.push((column.to_string(), clock.to_string()));
    }

    /// Sets a column to a value that carries no clock of its own (a default, or a derived value).
    pub fn put(&mut self, column: &str, value: Value) {
        self.columns.push((column.to_string(), value));
    }

    /// True when a column is already set.
    pub fn has(&self, column: &str) -> bool {
        self.columns.iter().any(|(name, _)| name == column)
    }
}

/// Inserts or updates one row by its key. A column the table keeps on this device is never written, and
/// a column listed twice keeps its last value.
pub fn upsert_row(
    tx: &Transaction<'_>,
    synced: &Synced,
    key: &[(&str, Value)],
    writes: &Writes,
) -> rusqlite::Result<()> {
    let mut columns: Vec<(String, Value)> = key
        .iter()
        .map(|(name, value)| (name.to_string(), value.clone()))
        .collect();
    for (name, value) in &writes.columns {
        if synced.device_local.contains(&name.as_str()) || synced.key.contains(&name.as_str()) {
            continue;
        }
        match columns.iter_mut().find(|(existing, _)| existing == name) {
            Some(slot) => slot.1 = value.clone(),
            None => columns.push((name.clone(), value.clone())),
        }
    }
    let names: Vec<String> = columns.iter().map(|(name, _)| quote(name)).collect();
    let marks: Vec<String> = (1..=columns.len()).map(|i| format!("?{i}")).collect();
    let conflict: Vec<String> = synced.key.iter().map(|name| quote(name)).collect();
    let updates: Vec<String> = columns[key.len()..]
        .iter()
        .map(|(name, _)| format!("{0} = excluded.{0}", quote(name)))
        .collect();
    let action = if updates.is_empty() {
        "DO NOTHING".to_string()
    } else {
        format!("DO UPDATE SET {}", updates.join(", "))
    };
    let sql = format!(
        "INSERT INTO {} ({}) VALUES ({}) ON CONFLICT ({}) {action}",
        quote(synced.table),
        names.join(", "),
        marks.join(", "),
        conflict.join(", ")
    );
    tx.execute(
        &sql,
        params_from_iter(columns.into_iter().map(|(_, value)| value)),
    )?;
    Ok(())
}

/// Replaces a transaction's tag rows with the tags that exist. A tag the database does not hold is left
/// out: the record is written without it, and its `tags` shadow keeps the full list.
pub fn write_tags(tx: &Transaction<'_>, record_id: &str, tags: &[String]) -> rusqlite::Result<()> {
    tx.execute(
        "DELETE FROM record_tags WHERE record_id = ?1",
        params![record_id],
    )?;
    for tag in tags {
        let exists: i64 = tx.query_row(
            "SELECT COUNT(*) FROM tags WHERE id = ?1",
            params![tag],
            |r| r.get(0),
        )?;
        if exists > 0 {
            tx.execute(
                "INSERT OR IGNORE INTO record_tags (record_id, tag_id) VALUES (?1, ?2)",
                params![record_id, tag],
            )?;
        }
    }
    Ok(())
}

/// Replaces a transaction's claims.
pub fn write_claims(
    tx: &Transaction<'_>,
    record_id: &str,
    claims: &[(String, i64)],
) -> rusqlite::Result<()> {
    tx.execute(
        "DELETE FROM record_claims WHERE record_id = ?1",
        params![record_id],
    )?;
    for (key, amount) in claims {
        tx.execute(
            "INSERT OR REPLACE INTO record_claims (claim_key, record_id, amount_satang) VALUES (?1, ?2, ?3)",
            params![key, record_id, amount],
        )?;
    }
    Ok(())
}

/// Replaces a transaction's legs, at positions 0..n.
pub fn write_legs(
    tx: &Transaction<'_>,
    record_id: &str,
    legs: &[RecordLeg],
) -> rusqlite::Result<()> {
    tx.execute(
        "DELETE FROM record_legs WHERE record_id = ?1",
        params![record_id],
    )?;
    for (position, leg) in legs.iter().enumerate() {
        tx.execute(
            "INSERT INTO record_legs (record_id, position, kind, category_id, label, amount_satang)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                record_id,
                position as i64,
                leg.kind,
                leg.category_id,
                leg.label,
                leg.amount_satang
            ],
        )?;
    }
    Ok(())
}

/// Writes a row's clock state from the merged clocks: its base, its deleted clock, each stamped column or
/// child field, and (for a tombstone) the tombstone JSON and its time. A zero clock is the base, so it is
/// not stored as a field clock.
pub fn set_clocks(
    tx: &Transaction<'_>,
    table: &str,
    key: &str,
    deleted: bool,
    deleted_clock: &str,
    stamps: &[(String, String)],
    tombstone: Option<&str>,
    deleted_at: Option<&str>,
) -> rusqlite::Result<()> {
    tx.execute(
        "INSERT INTO sync_rows (tbl, row_id, base_hlc, deleted, deleted_hlc, tombstone, deleted_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT (tbl, row_id) DO UPDATE SET base_hlc = excluded.base_hlc, deleted = excluded.deleted,
             deleted_hlc = excluded.deleted_hlc, tombstone = excluded.tombstone, deleted_at = excluded.deleted_at",
        params![
            table,
            key,
            ZERO_CLOCK,
            i64::from(deleted),
            deleted_clock,
            tombstone,
            deleted_at
        ],
    )?;
    tx.execute(
        "DELETE FROM sync_field_clocks WHERE tbl = ?1 AND row_id = ?2",
        params![table, key],
    )?;
    for (field, clock) in stamps {
        if clock == ZERO_CLOCK {
            continue;
        }
        tx.execute(
            "INSERT INTO sync_field_clocks (tbl, row_id, field, hlc) VALUES (?1, ?2, ?3, ?4)",
            params![table, key, field, clock],
        )?;
    }
    Ok(())
}

/// Removes a row's sync state with no tombstone, so it is not pushed as a delete. Used only for a row the
/// mapper moves out to a held duplicate (`sync-mapper.md`, "UNIQUE collisions").
pub fn purge_sync_state(tx: &Transaction<'_>, table: &str, key: &str) -> rusqlite::Result<()> {
    tx.execute(
        "DELETE FROM sync_rows WHERE tbl = ?1 AND row_id = ?2",
        params![table, key],
    )?;
    tx.execute(
        "DELETE FROM sync_field_clocks WHERE tbl = ?1 AND row_id = ?2",
        params![table, key],
    )?;
    Ok(())
}

/// Deletes a live row by its key. The sync trigger writes its tombstone; the caller overwrites it.
pub fn delete_row(
    tx: &Transaction<'_>,
    synced: &Synced,
    key: &[(&str, Value)],
) -> rusqlite::Result<()> {
    let where_clause: Vec<String> = key
        .iter()
        .enumerate()
        .map(|(i, (name, _))| format!("{} = ?{}", quote(name), i + 1))
        .collect();
    tx.execute(
        &format!(
            "DELETE FROM {} WHERE {}",
            quote(synced.table),
            where_clause.join(" AND ")
        ),
        params_from_iter(key.iter().map(|(_, value)| value.clone())),
    )?;
    Ok(())
}
