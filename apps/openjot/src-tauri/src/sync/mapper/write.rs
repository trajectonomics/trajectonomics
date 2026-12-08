//! The SQL writes of one row: its columns, its child tables, its clock state and its tombstone.
//!
//! A write goes through the sync triggers, which tick the clock and stamp the changed columns. The
//! caller then overwrites the clocks with the merged ones (`set_clocks`), so an apply never leaves a
//! local tick on a record (`sync-mapper.md`, "Apply rules").

use rusqlite::{OptionalExtension, Transaction, params, params_from_iter, types::Value};

use super::ZERO_CLOCK;
use crate::legs::RecordLeg;
use crate::sync::core::jcs::{JsonValue, canonicalize};
use crate::sync::tables::{Synced, quote};

/// The record type of a transaction. Its `tags` shadows are extra fields of this type (`sync-mapper.md`, "Shadows").
const TRANSACTION: &str = "ledger.transaction";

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

/// A record that names a tag a cascade is about to change here. Its `_tags` clock and its `tags` shadow are read
/// before the cascade, and put back after it, so the only change on this phone is the value (`sync-mapper.md`,
/// "Cascades").
#[derive(Clone, Debug, PartialEq)]
pub struct TagsClocks {
    record_id: String,
    /// The `_tags` clock, or `None` when the record has no clock of its own and its row's base applies.
    tags_clock: Option<String>,
    /// The `tags` shadow's clock and its list of tag ids, or `None` when the record keeps no shadow.
    shadow: Option<(String, Vec<String>)>,
}

/// Reads the `_tags` clock and the `tags` shadow of each record that names `tag_id`, before a cascade ticks them.
pub fn preserve_tags_clocks(tx: &Transaction<'_>, tag_id: &str) -> Result<Vec<TagsClocks>, String> {
    let records: Vec<String> = {
        let mut stmt = tx
            .prepare("SELECT record_id FROM record_tags WHERE tag_id = ?1 ORDER BY record_id")
            .map_err(|e| format!("list the records of tag {tag_id}: {e}"))?;
        let rows = stmt
            .query_map(params![tag_id], |r| r.get::<_, String>(0))
            .map_err(|e| format!("list the records of tag {tag_id}: {e}"))?;
        rows.collect::<rusqlite::Result<Vec<String>>>()
            .map_err(|e| format!("list the records of tag {tag_id}: {e}"))?
    };
    let mut saved = Vec::with_capacity(records.len());
    for record_id in records {
        let tags_clock: Option<String> = tx
            .query_row(
                "SELECT hlc FROM sync_field_clocks WHERE tbl = 'records' AND row_id = ?1 AND field = '_tags'",
                params![record_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| format!("read the tags clock of {record_id}: {e}"))?;
        let shadow: Option<(String, String)> = tx
            .query_row(
                "SELECT value, hlc FROM sync_extra_fields WHERE record_type = ?1 AND record_id = ?2 AND field = 'tags'",
                params![TRANSACTION, record_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|e| format!("read the tags shadow of {record_id}: {e}"))?;
        let shadow = match shadow {
            Some((text, clock)) => {
                let tags: Vec<String> = serde_json::from_str(&text)
                    .map_err(|e| format!("the tags shadow of {record_id} is not a list: {e}"))?;
                Some((clock, tags))
            }
            None => None,
        };
        saved.push(TagsClocks {
            record_id,
            tags_clock,
            shadow,
        });
    }
    Ok(saved)
}

/// Moves the records of a tag taken out for a name clash to the keeper that now holds the name. Each record names the
/// keeper, and keeps the clocks it had. The keeper must be written first: `record_tags` references `tags`.
pub fn reroute_tags(
    tx: &Transaction<'_>,
    saved: &[TagsClocks],
    from: &str,
    to: &str,
) -> Result<(), String> {
    for item in saved {
        tx.execute(
            "INSERT OR IGNORE INTO record_tags (record_id, tag_id) VALUES (?1, ?2)",
            params![item.record_id, to],
        )
        .map_err(|e| format!("re-point the tag {from}: {e}"))?;
    }
    restore_tags_clocks(tx, saved, |tag| {
        let moved = if tag == from { to } else { tag };
        Some(moved.to_string())
    })
}

/// Puts back what a cascade ticked. Each record gets its saved `_tags` clock (or none, so its row's base applies
/// again), and its `tags` shadow keeps its clock with each tag mapped by `map`: `None` drops a removed tag, and a new
/// id moves a tag. The list keeps its order and has no repeats.
pub fn restore_tags_clocks(
    tx: &Transaction<'_>,
    saved: &[TagsClocks],
    map: impl Fn(&str) -> Option<String>,
) -> Result<(), String> {
    for item in saved {
        match &item.tags_clock {
            Some(clock) => tx.execute(
                "INSERT INTO sync_field_clocks (tbl, row_id, field, hlc) VALUES ('records', ?1, '_tags', ?2)
                 ON CONFLICT (tbl, row_id, field) DO UPDATE SET hlc = excluded.hlc",
                params![item.record_id, clock],
            ),
            None => tx.execute(
                "DELETE FROM sync_field_clocks WHERE tbl = 'records' AND row_id = ?1 AND field = '_tags'",
                params![item.record_id],
            ),
        }
        .map_err(|e| format!("put back the tags clock of {}: {e}", item.record_id))?;
        if let Some((clock, tags)) = &item.shadow {
            let mut kept: Vec<String> = Vec::new();
            for tag in tags {
                if let Some(tag) = map(tag) {
                    if !kept.contains(&tag) {
                        kept.push(tag);
                    }
                }
            }
            let text = canonicalize(&JsonValue::Array(
                kept.into_iter().map(JsonValue::Str).collect(),
            ))
            .map_err(|e| e.message)?;
            tx.execute(
                "UPDATE sync_extra_fields SET value = ?1, hlc = ?2
                 WHERE record_type = ?3 AND record_id = ?4 AND field = 'tags'",
                params![text, clock, TRANSACTION, item.record_id],
            )
            .map_err(|e| format!("put back the tags shadow of {}: {e}", item.record_id))?;
        }
    }
    Ok(())
}
