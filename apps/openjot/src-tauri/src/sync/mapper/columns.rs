//! The generic codec of an OpenJot table (OpenJot ADR 0024, `sync-mapper.md` "Tables to records"). Every
//! column that is not the key, not device-local and not owned by a ledger field is the field
//! `openjot.<column>`, carrying the SQLite value as JSON. This file also holds what the codecs share: a
//! table's columns, a row's values read from the live table or from its tombstone, the clocks of a row,
//! and the timestamp defaults.

use std::collections::BTreeMap;

use chrono::{DateTime, SecondsFormat};
use rusqlite::types::Value;
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Map, Value as Json};

use super::write::Writes;
use super::{Field, Hold, ZERO_CLOCK};
use crate::legs::RecordLeg;
use crate::sync::core::clock::compare_clocks;
use crate::sync::core::jcs::{JsonValue, number};
use crate::sync::core::merge::RecordState;
use crate::sync::store::row_state;
use crate::sync::tables::{Synced, key_expr, quote};

/// One column of a table, as `PRAGMA table_info` reports it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ColumnMeta {
    pub name: String,
    pub notnull: bool,
    /// The column's DEFAULT as SQL text, such as `1` or `'#3b82f6'`.
    pub default: Option<String>,
}

/// The columns of a table in declaration order.
pub fn columns_of(conn: &Connection, table: &str) -> Result<Vec<ColumnMeta>, String> {
    let mut stmt = conn
        .prepare("SELECT name, \"notnull\", dflt_value FROM pragma_table_info(?1) ORDER BY cid")
        .map_err(|e| format!("inspect {table} columns: {e}"))?;
    let rows = stmt
        .query_map(params![table], |r| {
            Ok(ColumnMeta {
                name: r.get(0)?,
                notnull: r.get::<_, i64>(1)? != 0,
                default: r.get(2)?,
            })
        })
        .map_err(|e| format!("inspect {table} columns: {e}"))?;
    rows.collect::<Result<_, _>>()
        .map_err(|e| format!("inspect {table} columns: {e}"))
}

/// True for a column of the table's key (its row id).
pub fn is_key(synced: &Synced, column: &str) -> bool {
    synced.key.contains(&column)
}

/// True for a column that stays on this device (never a field, never a clock).
pub fn is_device_local(synced: &Synced, column: &str) -> bool {
    synced.device_local.contains(&column)
}

/// A SQLite value as the JSON the record carries: null, integer, or text. A real number is a JSON number;
/// a blob has no JSON form, which the mapper refuses rather than guess at.
pub fn sql_json(value: &Value) -> Result<JsonValue, String> {
    Ok(match value {
        Value::Null => JsonValue::Null,
        Value::Integer(integer) => JsonValue::Int(*integer),
        Value::Real(real) => number(*real),
        Value::Text(text) => JsonValue::Str(text.clone()),
        Value::Blob(_) => return Err("a blob has no record form".to_string()),
    })
}

/// A record's JSON value as the SQLite value it writes, or `None` for a value SQLite does not hold (a
/// boolean is written as 0 or 1, as SQLite stores it).
pub fn json_sql(value: &JsonValue) -> Option<Value> {
    Some(match value {
        JsonValue::Null => Value::Null,
        JsonValue::Bool(flag) => Value::Integer(i64::from(*flag)),
        JsonValue::Int(integer) => Value::Integer(*integer),
        JsonValue::Str(text) => Value::Text(text.clone()),
        JsonValue::Float(_)
        | JsonValue::IllFormed(_)
        | JsonValue::Array(_)
        | JsonValue::Object(_) => return None,
    })
}

/// A SQLite value as a tombstone's JSON member.
pub fn sql_serde(value: &Value) -> Result<Json, String> {
    Ok(match value {
        Value::Null => Json::Null,
        Value::Integer(integer) => Json::from(*integer),
        Value::Real(real) => serde_json::Number::from_f64(*real)
            .map(Json::Number)
            .ok_or("a stored real number is not finite")?,
        Value::Text(text) => Json::String(text.clone()),
        Value::Blob(_) => return Err("a blob has no tombstone form".to_string()),
    })
}

/// A tombstone's JSON member as the SQLite value it stands for.
pub fn serde_sql(value: &Json) -> Option<Value> {
    Some(match value {
        Json::Null => Value::Null,
        Json::Bool(flag) => Value::Integer(i64::from(*flag)),
        Json::Number(number) => match number.as_i64() {
            Some(integer) => Value::Integer(integer),
            None => Value::Real(number.as_f64()?),
        },
        Json::String(text) => Value::Text(text.clone()),
        Json::Array(_) | Json::Object(_) => return None,
    })
}

/// What the mapper reads for one row: every column's value, and for a transaction its three child tables.
/// A tombstone gives the same shape, from its JSON.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Snapshot {
    pub columns: BTreeMap<String, Value>,
    /// The tag ids of a transaction (`record_tags`).
    pub tags: Vec<String>,
    /// The claims of a transaction (`record_claims`), as `(key, amount)`.
    pub claims: Vec<(String, i64)>,
    /// The legs of a transaction, in position order (`record_legs`).
    pub legs: Vec<RecordLeg>,
}

/// The clocks of one row: its base, each field edited after it, and its deleted clock.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Clocks {
    pub base: String,
    pub fields: BTreeMap<String, String>,
    pub deleted: String,
}

impl Clocks {
    /// The clock of a column or child field: its own clock, or the base.
    pub fn of(&self, field: &str) -> String {
        self.fields
            .get(field)
            .cloned()
            .unwrap_or_else(|| self.base.clone())
    }

    /// The clocks of a row, read from the sync side tables. A row with no sync entry has the zero clock.
    pub fn read(conn: &Connection, table: &str, id: &str) -> Result<Clocks, String> {
        Ok(match row_state(conn, table, id)? {
            Some(state) => Clocks {
                base: state.base_hlc,
                fields: state.field_clocks,
                deleted: state.deleted_hlc,
            },
            None => Clocks {
                base: ZERO_CLOCK.to_string(),
                fields: BTreeMap::new(),
                deleted: ZERO_CLOCK.to_string(),
            },
        })
    }
}

/// The snapshot of a live row, or `None` when the row is not live.
pub fn live_snapshot(
    conn: &Connection,
    synced: &Synced,
    columns: &[ColumnMeta],
    key_text: &str,
) -> Result<Option<Snapshot>, String> {
    let expr = key_expr(&quote(synced.table), synced.key);
    let names: Vec<String> = columns.iter().map(|c| quote(&c.name)).collect();
    let sql = format!(
        "SELECT {cols} FROM {t} WHERE {expr} = ?1",
        cols = names.join(", "),
        t = quote(synced.table),
    );
    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| format!("read {} {key_text}: {e}", synced.table))?;
    let row = stmt
        .query_row(params![key_text], |row| {
            (0..columns.len())
                .map(|i| row.get::<_, Value>(i))
                .collect::<Result<Vec<_>, _>>()
        })
        .optional()
        .map_err(|e| format!("read {} {key_text}: {e}", synced.table))?;
    let Some(values) = row else {
        return Ok(None);
    };
    let mut snapshot = Snapshot {
        columns: columns.iter().map(|c| c.name.clone()).zip(values).collect(),
        ..Snapshot::default()
    };
    if synced.table == "records" {
        children_of(conn, key_text, &mut snapshot)?;
    }
    Ok(Some(snapshot))
}

fn children_of(conn: &Connection, record_id: &str, snapshot: &mut Snapshot) -> Result<(), String> {
    let mut tags = conn
        .prepare("SELECT tag_id FROM record_tags WHERE record_id = ?1 ORDER BY tag_id")
        .map_err(|e| format!("read record tags: {e}"))?;
    snapshot.tags = tags
        .query_map(params![record_id], |r| r.get(0))
        .map_err(|e| format!("read record tags: {e}"))?
        .collect::<Result<_, _>>()
        .map_err(|e| format!("read record tags: {e}"))?;
    let mut claims = conn
        .prepare("SELECT claim_key, amount_satang FROM record_claims WHERE record_id = ?1 ORDER BY claim_key")
        .map_err(|e| format!("read record claims: {e}"))?;
    snapshot.claims = claims
        .query_map(params![record_id], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|e| format!("read record claims: {e}"))?
        .collect::<Result<_, _>>()
        .map_err(|e| format!("read record claims: {e}"))?;
    let mut legs = conn
        .prepare(
            "SELECT kind, category_id, label, amount_satang FROM record_legs
             WHERE record_id = ?1 ORDER BY position",
        )
        .map_err(|e| format!("read record legs: {e}"))?;
    snapshot.legs = legs
        .query_map(params![record_id], |r| {
            Ok(RecordLeg {
                kind: r.get(0)?,
                category_id: r.get(1)?,
                label: r.get(2)?,
                amount_satang: r.get(3)?,
            })
        })
        .map_err(|e| format!("read record legs: {e}"))?
        .collect::<Result<_, _>>()
        .map_err(|e| format!("read record legs: {e}"))?;
    Ok(())
}

/// The tombstone JSON a row holds, or `None` when the row is not deleted.
pub fn tombstone_json(
    conn: &Connection,
    table: &str,
    key_text: &str,
) -> Result<Option<Map<String, Json>>, String> {
    let text: Option<Option<String>> = conn
        .query_row(
            "SELECT tombstone FROM sync_rows WHERE tbl = ?1 AND row_id = ?2 AND deleted = 1",
            params![table, key_text],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("read the tombstone of {table} {key_text}: {e}"))?;
    match text.flatten() {
        None => Ok(None),
        Some(text) => match serde_json::from_str::<Json>(&text) {
            Ok(Json::Object(object)) => Ok(Some(object)),
            _ => Err(format!(
                "the tombstone of {table} {key_text} is not an object"
            )),
        },
    }
}

/// The snapshot a tombstone holds, read from its JSON (the trigger's shape, with `_tags`, `_claims` and
/// `_legs` for a transaction).
pub fn tombstone_snapshot(
    tombstone: &Map<String, Json>,
    synced: &Synced,
    columns: &[ColumnMeta],
) -> Result<Snapshot, String> {
    let mut snapshot = Snapshot::default();
    for (name, value) in tombstone {
        match name.as_str() {
            "_tags" if synced.table == "records" => {
                snapshot.tags = array_of(value, "_tags")?
                    .iter()
                    .map(|item| text_of_member(item, "tag_id"))
                    .collect::<Result<_, _>>()?;
            }
            "_claims" if synced.table == "records" => {
                snapshot.claims = array_of(value, "_claims")?
                    .iter()
                    .map(|item| -> Result<(String, i64), String> {
                        let amount = item
                            .get("amount_satang")
                            .and_then(Json::as_i64)
                            .ok_or_else(|| "a claim has no amount".to_string())?;
                        Ok((text_of_member(item, "claim_key")?, amount))
                    })
                    .collect::<Result<_, String>>()?;
            }
            "_legs" if synced.table == "records" => {
                snapshot.legs = array_of(value, "_legs")?
                    .iter()
                    .map(|item| -> Result<RecordLeg, String> {
                        Ok(RecordLeg {
                            kind: text_of_member(item, "kind")?,
                            category_id: item
                                .get("category_id")
                                .and_then(Json::as_str)
                                .map(str::to_string),
                            label: item.get("label").and_then(Json::as_str).map(str::to_string),
                            amount_satang: item
                                .get("amount_satang")
                                .and_then(Json::as_i64)
                                .ok_or_else(|| "a leg has no amount".to_string())?,
                        })
                    })
                    .collect::<Result<_, String>>()?;
            }
            _ if columns.iter().any(|c| c.name == *name) => {
                let sql = serde_sql(value)
                    .ok_or_else(|| format!("tombstone column {name} holds a nested value"))?;
                snapshot.columns.insert(name.clone(), sql);
            }
            _ => {}
        }
    }
    Ok(snapshot)
}

fn array_of<'a>(value: &'a Json, field: &str) -> Result<&'a Vec<Json>, String> {
    value
        .as_array()
        .ok_or_else(|| format!("tombstone field {field} is not a list"))
}

fn text_of_member(item: &Json, key: &str) -> Result<String, String> {
    item.get(key)
        .and_then(Json::as_str)
        .map(str::to_string)
        .ok_or_else(|| format!("a tombstone entry has no text {key}"))
}

/// The JSON object a tombstone stores: every column, then the child lists of a transaction. Values come
/// from `writes` (what the merged record says), then from `base` (the row as it was: device-local columns
/// live only there), then from each column's default.
pub fn tombstone_object(
    conn: &Connection,
    synced: &Synced,
    columns: &[ColumnMeta],
    writes: &Writes,
    base: Option<&Map<String, Json>>,
) -> Result<Map<String, Json>, String> {
    let mut object = Map::new();
    for column in columns {
        let value = match writes.columns.iter().find(|(name, _)| *name == column.name) {
            Some((_, value)) => sql_serde(value)?,
            None => match base.and_then(|base| base.get(&column.name)) {
                Some(value) => value.clone(),
                None => default_of(conn, column)?,
            },
        };
        object.insert(column.name.clone(), value);
    }
    if synced.table == "records" {
        let base_list = |field: &str| base.and_then(|base| base.get(field)).cloned();
        let tags = match &writes.tags {
            Some(tags) => tags
                .iter()
                .map(|tag| serde_json::json!({ "tag_id": tag }))
                .collect(),
            None => match base_list("_tags") {
                Some(Json::Array(items)) => items,
                _ => Vec::new(),
            },
        };
        object.insert("_tags".to_string(), Json::Array(tags));
        let claims = match &writes.claims {
            Some(claims) => claims
                .iter()
                .map(|(key, amount)| serde_json::json!({ "claim_key": key, "amount_satang": amount }))
                .collect(),
            None => match base_list("_claims") {
                Some(Json::Array(items)) => items,
                _ => Vec::new(),
            },
        };
        object.insert("_claims".to_string(), Json::Array(claims));
        let legs = match &writes.legs {
            Some(legs) => legs
                .iter()
                .enumerate()
                .map(|(position, leg)| {
                    serde_json::json!({
                        "position": position,
                        "kind": leg.kind,
                        "category_id": leg.category_id,
                        "label": leg.label,
                        "amount_satang": leg.amount_satang,
                    })
                })
                .collect(),
            None => match base_list("_legs") {
                Some(Json::Array(items)) => items,
                _ => Vec::new(),
            },
        };
        object.insert("_legs".to_string(), Json::Array(legs));
    }
    Ok(object)
}

/// The SQL default of a column as a tombstone value: the default expression evaluated, or NULL.
pub fn default_of(conn: &Connection, column: &ColumnMeta) -> Result<Json, String> {
    let Some(default) = column.default.as_deref() else {
        return Ok(Json::Null);
    };
    let value: Value = conn
        .query_row(&format!("SELECT {default}"), [], |r| r.get(0))
        .map_err(|e| format!("read the default of {}: {e}", column.name))?;
    sql_serde(&value)
}

/// The timestamp a `*_at` column takes when nothing supplies it: the lowest non-zero clock the record carries, or `now_ms`
/// when every clock is the zero clock. Never the epoch (`sync-mapper.md`, "Clocks on write").
pub fn derived_timestamp_ms(record: &RecordState, now_ms: u64) -> i64 {
    record
        .fields
        .values()
        .map(|(_, clock)| clock.as_str())
        .filter(|clock| *clock != ZERO_CLOCK)
        .min_by(|a, b| compare_clocks(a, b))
        .map_or(now_ms as i64, clock_ms)
}

/// True for `openjot.created_at` and `openjot.updated_at`, the timestamps each phone stamps for itself. A zero-clock value of
/// either is never written over a row's own value, and is not sent, except a recurring posting's `created_at`
/// (`sync-mapper.md`, "Clocks on write").
pub fn is_timestamp_bookkeeping(field: &str) -> bool {
    matches!(field, "openjot.created_at" | "openjot.updated_at")
}

/// The milliseconds a clock holds.
pub fn clock_ms(clock: &str) -> i64 {
    clock
        .get(..12)
        .and_then(|hex| i64::from_str_radix(hex, 16).ok())
        .unwrap_or(0)
}

/// A timestamp of the app's shape (UTC, millisecond width, as `db::utc_now` writes it).
pub fn timestamp_of(ms: i64) -> String {
    match DateTime::from_timestamp_millis(ms) {
        Some(at) => at.to_rfc3339_opts(SecondsFormat::Millis, true),
        None => "1970-01-01T00:00:00.000Z".to_string(),
    }
}

/// The `openjot.<column>` fields of a row, for every column that is not the key, not device-local and not
/// `owned` by a ledger field. Each carries the column's clock.
pub fn app_fields(
    synced: &Synced,
    columns: &[ColumnMeta],
    snapshot: &Snapshot,
    clocks: &Clocks,
    owned: &[&str],
) -> Vec<Field> {
    let mut fields = Vec::new();
    for column in columns {
        if is_key(synced, &column.name)
            || is_device_local(synced, &column.name)
            || owned.contains(&column.name.as_str())
        {
            continue;
        }
        let value = match snapshot.columns.get(&column.name) {
            Some(value) => sql_json_or_null(value),
            None => JsonValue::Null,
        };
        fields.push((
            format!("openjot.{}", column.name),
            value,
            clocks.of(&column.name),
        ));
    }
    fields
}

fn sql_json_or_null(value: &Value) -> JsonValue {
    // A blob cannot be a field; the snapshot of a row this mapper wrote never holds one.
    sql_json(value).unwrap_or(JsonValue::Null)
}

/// Adds the `openjot.<column>` fields of a merged record to `writes`, for each column that is not the key,
/// not device-local, not `owned` by a ledger field and not already set. A field naming no column stays an
/// unknown field and is kept beside the row (`side.rs`). A zero-clock `created_at` or `updated_at` is not
/// written here: `finish_writes` gives a new row its timestamp and leaves an existing row's own.
pub fn add_openjot_writes(
    synced: &Synced,
    columns: &[ColumnMeta],
    merged: &RecordState,
    owned: &[&str],
    writes: &mut Writes,
) -> Result<(), Hold> {
    for (field, (value, clock)) in &merged.fields {
        let Some(name) = field.strip_prefix("openjot.") else {
            continue;
        };
        if !columns.iter().any(|c| c.name == name)
            || is_key(synced, name)
            || is_device_local(synced, name)
            || owned.contains(&name)
            || writes.has(name)
            || (is_timestamp_bookkeeping(field) && clock == ZERO_CLOCK)
        {
            continue;
        }
        let sql = json_sql(value).ok_or_else(|| Hold::new(format!("bad-field:{name}")))?;
        writes.set(name, sql, clock);
    }
    Ok(())
}

/// How far after the apply's clock a received `created_at` may be. A recurring posting's stamp is its due day's start,
/// which a phone with a right clock sends at most a day ahead; a later value is not believed (`sync-mapper.md`,
/// "Clocks on write").
const MAX_RECEIVED_CREATED_AT_AHEAD_MS: i64 = 86_400_000;

/// True when a received `created_at` is an RFC 3339 timestamp at most a day after `now_ms`. Any other value is not
/// believed, and the new row takes the derived timestamp instead.
fn is_usable_created_at(value: &Value, now_ms: u64) -> bool {
    let Value::Text(text) = value else {
        return false;
    };
    DateTime::parse_from_rfc3339(text)
        .is_ok_and(|at| at.timestamp_millis() - now_ms as i64 <= MAX_RECEIVED_CREATED_AT_AHEAD_MS)
}

/// Checks that a row has every column it needs. A required column with no default that nothing supplies is
/// held, except a `*_at` timestamp. A row that exists keeps its own `created_at` and `updated_at` (`base` holds
/// its values). A new row takes the `created_at` the record sends at the zero clock when `is_usable_created_at`
/// accepts it, which is a recurring posting's stamp; a `created_at` at a real clock is already in `writes`.
/// Otherwise the timestamp is the record's lowest non-zero clock, or `now_ms` when every clock is the zero clock
/// (`sync-mapper.md`, "Clocks on write").
pub fn finish_writes(
    synced: &Synced,
    columns: &[ColumnMeta],
    merged: &RecordState,
    base: Option<&Map<String, Json>>,
    now_ms: u64,
    writes: &mut Writes,
) -> Result<(), Hold> {
    for column in columns {
        let name = column.name.as_str();
        if !column.notnull
            || column.default.is_some()
            || is_key(synced, name)
            || is_device_local(synced, name)
            || writes.has(name)
        {
            continue;
        }
        if name.ends_with("_at") {
            let own = base
                .filter(|_| is_timestamp_bookkeeping(&format!("openjot.{name}")))
                .and_then(|base| base.get(name))
                .and_then(serde_sql)
                .filter(|value| *value != Value::Null);
            // Only a zero-clock `created_at` gets here: one at a real clock is already in `writes`.
            let received = merged
                .fields
                .get("openjot.created_at")
                .filter(|_| name == "created_at")
                .and_then(|(value, _)| json_sql(value))
                .filter(|value| is_usable_created_at(value, now_ms));
            let value = own
                .or(received)
                .unwrap_or_else(|| Value::Text(timestamp_of(derived_timestamp_ms(merged, now_ms))));
            writes.put(name, value);
        } else {
            return Err(Hold::new(format!("missing:{name}")));
        }
    }
    Ok(())
}

/// The key columns of a table, from its record id: one text value, or the values of a JSON array.
pub fn key_values(synced: &Synced, id: &str) -> Result<Vec<(&'static str, Value)>, Hold> {
    if synced.key.len() == 1 {
        return Ok(vec![(synced.key[0], Value::Text(id.to_string()))]);
    }
    let parts: Vec<String> = serde_json::from_str(id).map_err(|_| Hold::new("bad-id"))?;
    if parts.len() != synced.key.len() {
        return Err(Hold::new("bad-id"));
    }
    Ok(synced
        .key
        .iter()
        .copied()
        .zip(parts.into_iter().map(Value::Text))
        .collect())
}

/// The id a composite key's values make: the JSON array of them, as SQLite's `json_array` writes it.
pub fn id_of_key(values: &[Value]) -> Option<String> {
    let parts: Option<Vec<String>> = values
        .iter()
        .map(|value| match value {
            Value::Text(text) => Some(text.clone()),
            _ => None,
        })
        .collect();
    let parts = parts?;
    if parts.len() == 1 {
        return Some(parts[0].clone());
    }
    serde_json::to_string(&parts).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sql_value_has_its_json_form_and_a_blob_is_refused() {
        assert_eq!(sql_json(&Value::Null).unwrap(), JsonValue::Null);
        assert_eq!(sql_json(&Value::Integer(7)).unwrap(), JsonValue::Int(7));
        assert_eq!(
            sql_json(&Value::Text("x".into())).unwrap(),
            JsonValue::Str("x".into())
        );
        assert!(sql_json(&Value::Blob(vec![1])).is_err());
        assert_eq!(json_sql(&JsonValue::Bool(true)), Some(Value::Integer(1)));
        assert_eq!(json_sql(&JsonValue::Float(0.5)), None);
    }

    #[test]
    fn a_composite_key_is_a_json_array_and_a_single_key_is_its_text() {
        let composite = [Value::Text("kbank".into()), Value::Text("4321".into())];
        assert_eq!(id_of_key(&composite).unwrap(), r#"["kbank","4321"]"#);
        assert_eq!(id_of_key(&[Value::Text("tag_a".into())]).unwrap(), "tag_a");
    }

    #[test]
    fn a_clock_gives_its_milliseconds_and_a_timestamp_its_app_shape() {
        assert_eq!(clock_ms("00000000000100000123456789abcdef"), 1);
        assert_eq!(clock_ms(ZERO_CLOCK), 0);
        assert_eq!(timestamp_of(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(timestamp_of(1_000), "1970-01-01T00:00:01.000Z");
    }
}
