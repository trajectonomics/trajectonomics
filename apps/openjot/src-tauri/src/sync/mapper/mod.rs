//! The sync mapper (OpenJot ADR 0024; `docs/sync-mapper.md`). It turns OpenJot's rows into sync records and
//! merged records back into rows. The engine merges and validates; the mapper never re-implements either.
//! The mapper reads and writes the database only. It does not talk to the engine or the relay.
//!
//! `list_records` reads every row, tombstone, virtual account and held record as records. `apply` takes
//! merged records inside the caller's transaction, and writes the rows, their clocks and the device-only
//! state (`sync_extra_fields`, `sync_held_records`, `sync_review`).

pub mod account;
pub mod amount;
pub mod columns;
pub mod legs;
pub mod side;
pub mod write;

#[cfg(test)]
mod tests;

use std::collections::{BTreeMap, BTreeSet};

use rusqlite::{
    Connection, OptionalExtension, Transaction, params, params_from_iter, types::Value,
};
use serde_json::{Map, Value as Json};

use crate::sync::clock;
use crate::sync::core::clock::compare_clocks;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::ledger_account::validate_account;
use crate::sync::core::ledger_problem::ProblemCode;
use crate::sync::core::ledger_validate::validate_transaction;
use crate::sync::core::merge::{RecordState, checked_fields, merge_records, values_of};
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::tables::{SYNCED, Synced, key_expr, quote};
use account::Lookup;
use columns::{Clocks, ColumnMeta, Snapshot};
use side::{Extra, Held};
use write::Writes;

/// The zero clock: 32 zeros. A row the mapper writes has it as its base, and virtual fields carry it.
pub const ZERO_CLOCK: &str = "00000000000000000000000000000000";

/// The engine's device-comparison record (`engine/compare.rs`). It is device bookkeeping, not a ledger record, so the mapper
/// skips it (N5).
const ENGINE_DEVICE: &str = "sync.device";

/// A field of a record as the encoders produce it: its name, its value and its clock.
pub type Field = (String, JsonValue, String);

/// Why a record cannot be written as a row, and the record it waits on when that is the reason.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Hold {
    pub reason: String,
    pub waiting_on: Option<String>,
}

impl Hold {
    pub fn new(reason: impl Into<String>) -> Self {
        Hold {
            reason: reason.into(),
            waiting_on: None,
        }
    }

    pub fn waiting(reason: impl Into<String>, waiting_on: impl Into<String>) -> Self {
        Hold {
            reason: reason.into(),
            waiting_on: Some(waiting_on.into()),
        }
    }
}

/// What one `apply` did: rows written, records held, and records left alone: unchanged, or refused as invalid
/// (their `sync_review` row says why).
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct ApplyReport {
    pub written: usize,
    pub held: usize,
    pub skipped: usize,
}

/// Why `list_records` skips a row: its legs cannot be written (`sync-mapper.md`, "Legs").
pub const UNPUSHABLE_AMOUNT: &str = "unpushable-amount";
pub const UNPUSHABLE_CURRENCY: &str = "unpushable-currency";
pub const UNPUSHABLE_KIND: &str = "unpushable-kind";
pub const UNPUSHABLE_PART: &str = "unpushable-part";
pub const UNPUSHABLE_TRANSFER: &str = "unpushable-transfer";

/// What `list_records` gives: the records it sends, and the rows it skipped. It writes nothing, so the adapter
/// flags each skipped row.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct Listed {
    pub records: Vec<RecordState>,
    pub skipped: Vec<Skipped>,
}

/// A row `list_records` skipped: its table, its record id and the fixed reason code.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Skipped {
    pub table: &'static str,
    pub id: String,
    pub reason: &'static str,
}

/// What reading one local record gives: its state, nothing, or the table and reason its row cannot be pushed.
enum Read {
    State(RecordState),
    Absent,
    Unpushable {
        table: &'static str,
        reason: &'static str,
    },
}

/// The owned columns of a table: the columns a ledger field carries. They are never also sent as
/// `openjot.<column>` (`sync-mapper.md`, "The one rule").
pub fn owned_columns(table: &str) -> &'static [&'static str] {
    match table {
        "accounts" => &["name_en", "name_th", "kind", "color"],
        "categories" => &["name_en", "name_th", "kind", "icon", "color", "archived"],
        "pockets" => &["name", "account_id", "color", "icon", "archived"],
        "tags" => &["name", "color"],
        "records" => &[
            "kind",
            "amount_satang",
            "currency",
            "account_id",
            "pocket_id",
            "to_account_id",
            "to_pocket_id",
            "category_id",
            "local_date",
            "local_time",
            "note",
            "payee_raw",
        ],
        _ => &[],
    }
}

/// The ledger fields a table's records carry (`sync-mapper.md`).
fn ledger_names(table: &str) -> &'static [&'static str] {
    match table {
        "accounts" => &["name", "names", "kind", "type", "display", "currency"],
        "categories" => &[
            "name", "names", "type", "kind", "display", "archived", "currency",
        ],
        "pockets" => &["name", "parent", "type", "display", "archived", "currency"],
        "tags" => &["name", "display"],
        "records" => &[
            "date",
            "time",
            "memo",
            "payee",
            "legs",
            "tags",
            "openjot.claims",
        ],
        _ => &[],
    }
}

/// True for a field a table's record derives from its columns, or from `_tags`, `_legs` and the like. The
/// read side overlays a stored shadow of such a field when the shadow's clock is at least the derived one.
fn is_derived(synced: &Synced, columns: &[ColumnMeta], name: &str) -> bool {
    if ledger_names(synced.table).contains(&name) {
        return true;
    }
    match name.strip_prefix("openjot.") {
        Some(column) => {
            columns.iter().any(|c| c.name == column)
                && !columns::is_key(synced, column)
                && !columns::is_device_local(synced, column)
                && !owned_columns(synced.table).contains(&column)
        }
        None => false,
    }
}

/// The rank of a table in the dependency order: people, accounts, categories, pockets, tags, holdings, rules,
/// records, then the rest. A record is applied after the rows it refers to.
fn table_rank(table: &str) -> u8 {
    match table {
        "people" => 0,
        "accounts" => 1,
        "categories" => 2,
        "pockets" => 3,
        "tags" => 4,
        "holdings" => 5,
        "recurring_rules" | "payee_rules" | "budgets" | "balance_anchors" => 6,
        "records" => 7,
        _ => 8,
    }
}

/// The tables of the registry, in dependency order.
fn tables_by_rank() -> Vec<&'static Synced> {
    let mut tables: Vec<&'static Synced> = SYNCED.iter().collect();
    tables.sort_by_key(|synced| table_rank(synced.table));
    tables
}

/// True when the row is live, or a tombstone, under this id.
fn row_exists(conn: &Connection, synced: &Synced, id: &str) -> Result<bool, String> {
    let live: i64 = conn
        .query_row(
            &format!(
                "SELECT COUNT(*) FROM {} WHERE {} = ?1",
                quote(synced.table),
                key_expr(&quote(synced.table), synced.key)
            ),
            params![id],
            |r| r.get(0),
        )
        .map_err(|e| format!("look up {} {id}: {e}", synced.table))?;
    if live > 0 {
        return Ok(true);
    }
    tombstoned(conn, synced.table, id)
}

fn tombstoned(conn: &Connection, table: &str, id: &str) -> Result<bool, String> {
    let found: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM sync_rows WHERE tbl = ?1 AND row_id = ?2 AND deleted = 1",
            params![table, id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("read a tombstone of {table}: {e}"))?;
    Ok(found.is_some())
}

/// The table a record belongs to. An existing row or tombstone with its id wins. Otherwise a ledger account
/// is a pocket when its parent is an accounts row, a category when it is income or expense, and a wallet when
/// it is asset or liability. `None` for an unmapped type (`ledger.entity`, `openretire.*`, anything later).
fn target_table(
    conn: &Connection,
    record: &RecordState,
) -> Result<Option<&'static Synced>, String> {
    let candidates: Vec<&'static Synced> = SYNCED
        .iter()
        .filter(|synced| synced.record_type == record.record_type)
        .collect();
    for synced in &candidates {
        if row_exists(conn, synced, &record.id)? {
            return Ok(Some(*synced));
        }
    }
    if record.record_type == "ledger.account" {
        // A pocket is the one account with a parent. The parent may not be here yet, so the field decides, not
        // the parent's row.
        if matches!(record.fields.get("parent"), Some((JsonValue::Str(_), _))) {
            return Ok(Some(table_named("pockets")));
        }
        return Ok(match record.fields.get("type") {
            Some((JsonValue::Str(kind), _)) if kind == "income" || kind == "expense" => {
                Some(table_named("categories"))
            }
            Some((JsonValue::Str(kind), _)) if kind == "asset" || kind == "liability" => {
                Some(table_named("accounts"))
            }
            _ => None,
        });
    }
    Ok(candidates.first().copied())
}

fn table_named(name: &str) -> &'static Synced {
    SYNCED
        .iter()
        .find(|synced| synced.table == name)
        .expect("a mapped table is in the registry")
}

/// The live table of a record id, when one of the record's tables holds a live row under it.
fn live_table(
    conn: &Connection,
    record_type: &str,
    id: &str,
) -> Result<Option<&'static Synced>, String> {
    for synced in SYNCED.iter().filter(|s| s.record_type == record_type) {
        let live: i64 = conn
            .query_row(
                &format!(
                    "SELECT COUNT(*) FROM {} WHERE {} = ?1",
                    quote(synced.table),
                    key_expr(&quote(synced.table), synced.key)
                ),
                params![id],
                |r| r.get(0),
            )
            .map_err(|e| format!("look up {record_type} {id}: {e}"))?;
        if live > 0 {
            return Ok(Some(synced));
        }
    }
    Ok(None)
}

/// The parent wallet of each pocket a snapshot names, and the kind of a pocket's parent account.
fn pocket_parents(
    conn: &Connection,
    snapshot: &Snapshot,
) -> Result<BTreeMap<String, String>, String> {
    let pockets: Vec<String> = ["pocket_id", "to_pocket_id"]
        .iter()
        .filter_map(|column| match snapshot.columns.get(*column) {
            Some(Value::Text(pocket)) => Some(pocket.clone()),
            _ => None,
        })
        .collect();
    Ok(Lookup::of(conn, pockets.iter().map(String::as_str))?.pockets)
}

/// Sorts the members of every object, so a value read from a stored shadow and one built fresh compare
/// equal (JSON object order is part of `JsonValue` equality).
fn sorted(value: JsonValue) -> JsonValue {
    match value {
        JsonValue::Object(members) => {
            let mut members: Vec<(String, JsonValue)> = members
                .into_iter()
                .map(|(key, value)| (key, sorted(value)))
                .collect();
            members.sort_by(|a, b| a.0.cmp(&b.0));
            JsonValue::Object(members)
        }
        JsonValue::Array(items) => JsonValue::Array(items.into_iter().map(sorted).collect()),
        other => other,
    }
}

/// True when a zero-clock `openjot.*` value is its default, so it is not sent, because the other phone's default supplies it.
/// The default is the column's own SQL default, evaluated (NULL when it has none), or an empty claims list. A name that is
/// neither an OpenJot column nor the claims list has no default.
fn is_column_default(
    conn: &Connection,
    columns: &[ColumnMeta],
    name: &str,
    value: &JsonValue,
) -> Result<bool, String> {
    if name == "openjot.claims" {
        return Ok(*value == JsonValue::Array(Vec::new()));
    }
    let Some(column) = name
        .strip_prefix("openjot.")
        .and_then(|bare| columns.iter().find(|candidate| candidate.name == bare))
    else {
        return Ok(false);
    };
    let default = columns::default_of(conn, column)?;
    Ok(from_serde(&default) == *value)
}

/// The ledger and `openjot.*` fields of a row, derived from its columns and clocks. `Err` with the reason code when a
/// transaction's legs cannot be written, so the record is not pushed.
fn derive_fields(
    conn: &Connection,
    synced: &Synced,
    columns: &[ColumnMeta],
    snapshot: &Snapshot,
    clocks: &Clocks,
) -> Result<Result<Vec<Field>, &'static str>, String> {
    let owned = owned_columns(synced.table);
    let mut fields: Vec<Field> = match synced.table {
        "accounts" | "categories" => account::encode_account(synced.table, snapshot, clocks, None),
        "pockets" => {
            let parent_kind = match snapshot.columns.get("account_id") {
                Some(Value::Text(parent)) => conn
                    .query_row(
                        "SELECT kind FROM accounts WHERE id = ?1",
                        params![parent],
                        |r| r.get::<_, String>(0),
                    )
                    .optional()
                    .map_err(|e| format!("read a pocket's parent: {e}"))?,
                _ => None,
            };
            account::encode_account(synced.table, snapshot, clocks, parent_kind.as_deref())
        }
        "tags" => account::encode_tag(snapshot, clocks),
        "records" => {
            let parents = pocket_parents(conn, snapshot)?;
            match legs::encode_tx(snapshot, clocks, &parents) {
                Ok(fields) => fields,
                Err(reason) => return Ok(Err(reason)),
            }
        }
        _ => Vec::new(),
    };
    fields.extend(columns::app_fields(
        synced, columns, snapshot, clocks, owned,
    ));
    Ok(Ok(fields
        .into_iter()
        .map(|(name, value, clock)| (name, sorted(value), clock))
        .collect()))
}

/// The `openjot.*` fields of a tombstone whose ledger fields cannot be derived, sorted as `derive_fields` sorts them.
fn tombstone_fields(
    synced: &Synced,
    columns: &[ColumnMeta],
    snapshot: &Snapshot,
    clocks: &Clocks,
) -> Vec<Field> {
    columns::app_fields(
        synced,
        columns,
        snapshot,
        clocks,
        owned_columns(synced.table),
    )
    .into_iter()
    .map(|(name, value, clock)| (name, sorted(value), clock))
    .collect()
}

/// The state of a row: a live row, or a tombstone, with its clocks and its stored shadows. A field whose clock
/// is the zero clock is left out, except `deleted`, which is always sent. `Absent` when the row is not there, and
/// `Unpushable` when a live row's legs cannot be written. A tombstone is never `Unpushable`.
fn read_row(
    conn: &Connection,
    synced: &Synced,
    columns: &[ColumnMeta],
    key: &str,
) -> Result<Read, String> {
    let (snapshot, deleted) = match columns::live_snapshot(conn, synced, columns, key)? {
        Some(snapshot) => (snapshot, false),
        None => match columns::tombstone_json(conn, synced.table, key)? {
            Some(object) => (columns::tombstone_snapshot(&object, synced, columns)?, true),
            None => return Ok(Read::Absent),
        },
    };
    let clocks = Clocks::read(conn, synced.table, key)?;
    let derived = match derive_fields(conn, synced, columns, &snapshot, &clocks)? {
        Ok(derived) => derived,
        // A tombstone is never skipped. Its ledger fields cannot be derived (a delete whose legs cannot be read), so it is
        // listed with the fields it can encode. A peer's older live copy then finds it and stays deleted.
        Err(_) if deleted => tombstone_fields(synced, columns, &snapshot, &clocks),
        Err(reason) => {
            return Ok(Read::Unpushable {
                table: synced.table,
                reason,
            });
        }
    };
    let derived_clock: BTreeMap<String, String> = derived
        .iter()
        .map(|(name, _, clock)| (name.clone(), clock.clone()))
        .collect();
    // A ledger field is always sent: `currency` is THB at the zero clock, and a virtual account's fields all are
    // (sync-mapper.md). An `openjot.*` field is checked for its default once the shadows are in (below).
    let mut fields: BTreeMap<String, (JsonValue, String)> = BTreeMap::new();
    for (name, value, clock) in derived {
        fields.insert(name, (value, clock));
    }
    for extra in side::read_extras(conn, synced.record_type, key)? {
        if extra.field == "deleted" {
            continue;
        }
        if is_derived(synced, columns, &extra.field) {
            let derived_at = derived_clock
                .get(&extra.field)
                .map_or(ZERO_CLOCK, String::as_str);
            if compare_clocks(&extra.clock, derived_at) != std::cmp::Ordering::Less {
                fields.insert(extra.field, (sorted(extra.value), extra.clock));
            }
        } else {
            fields.insert(extra.field, (sorted(extra.value), extra.clock));
        }
    }
    // A zero-clock OpenJot value that is its default is not sent, because the other phone's default supplies it, whether the
    // value came from the row or from a shadow. A zero-clock value that is not the default is sent: a seed writes it at the
    // floor clock (ADR 0023, decision 6), and a phone without that seed could not apply the record.
    let mut defaults = Vec::new();
    for (name, (value, clock)) in &fields {
        if clock == ZERO_CLOCK
            && name.starts_with("openjot.")
            && is_column_default(conn, columns, name, value)?
        {
            defaults.push(name.clone());
        }
    }
    for name in defaults {
        fields.remove(&name);
    }
    fields.insert(
        "deleted".to_string(),
        (JsonValue::Bool(deleted), clocks.deleted.clone()),
    );
    Ok(Read::State(RecordState {
        record_type: synced.record_type.to_string(),
        id: key.to_string(),
        fields,
    }))
}

/// The record ids of a table's live rows, and of its tombstones.
fn keys_of(conn: &Connection, synced: &Synced) -> Result<Vec<String>, String> {
    let names: Vec<String> = synced.key.iter().map(|name| quote(name)).collect();
    let mut stmt = conn
        .prepare(&format!(
            "SELECT {} FROM {}",
            names.join(", "),
            quote(synced.table)
        ))
        .map_err(|e| format!("list {}: {e}", synced.table))?;
    let rows = stmt
        .query_map([], |row| {
            (0..synced.key.len())
                .map(|i| row.get::<_, Value>(i))
                .collect::<Result<Vec<Value>, _>>()
        })
        .map_err(|e| format!("list {}: {e}", synced.table))?;
    let mut keys = Vec::new();
    for row in rows {
        let values = row.map_err(|e| format!("list {}: {e}", synced.table))?;
        if let Some(id) = columns::id_of_key(&values) {
            keys.push(id);
        }
    }
    let mut stmt = conn
        .prepare("SELECT row_id FROM sync_rows WHERE tbl = ?1 AND deleted = 1")
        .map_err(|e| format!("list tombstones of {}: {e}", synced.table))?;
    for id in stmt
        .query_map(params![synced.table], |r| r.get::<_, String>(0))
        .map_err(|e| format!("list tombstones of {}: {e}", synced.table))?
    {
        keys.push(id.map_err(|e| format!("list tombstones of {}: {e}", synced.table))?);
    }
    Ok(keys)
}

/// Every record the database holds, as the sync engine sends it (`sync-mapper.md`, "Listing"): each live row and
/// tombstone (with its unknown fields and shadows), the seven virtual accounts, and each held record. A held
/// record whose id has a local row is sent merged with it, field by field, so the hold's newer fields and the
/// row's newer edits both reach the list. A row whose legs cannot be written is not sent; it is in `skipped`
/// with its reason. Nothing is written.
pub fn list_records(conn: &Connection) -> Result<Listed, String> {
    let held = side::held_records(conn)?;
    let held_ids: BTreeSet<(String, String)> = held
        .iter()
        .map(|h| (h.record_type.clone(), h.record_id.clone()))
        .collect();
    let mut listed = Listed::default();
    for synced in tables_by_rank() {
        let columns = columns::columns_of(conn, synced.table)?;
        for key in keys_of(conn, synced)? {
            // A held id is listed once, below, merged with its hold.
            if held_ids.contains(&(synced.record_type.to_string(), key.clone())) {
                continue;
            }
            match read_row(conn, synced, &columns, &key)? {
                Read::State(state) => listed.records.push(sent(state)),
                Read::Absent => {}
                Read::Unpushable { table, reason } => listed.skipped.push(Skipped {
                    table,
                    id: key,
                    reason,
                }),
            }
        }
    }
    listed.records.extend(account::virtual_accounts());
    for hold in &held {
        let (state, skip) = listing(conn, &hold.record_type, &hold.record_id)?;
        listed.records.extend(state);
        listed.skipped.extend(skip);
    }
    Ok(listed)
}

/// The state of one record as `list_records` gives it: `None` when the database holds neither a row nor a hold for
/// it, or when its row cannot be pushed and no hold stands under its id (`list_records` names the skip).
pub fn read_record(
    conn: &Connection,
    record_type: &str,
    id: &str,
) -> Result<Option<RecordState>, String> {
    Ok(listing(conn, record_type, id)?.0)
}

/// The record under one id as `list_records` sends it, and the skip when its local row cannot be pushed. The local
/// state (a live row, else a tombstone, else a virtual account) and the hold under the id are merged field by field
/// when both exist.
fn listing(
    conn: &Connection,
    record_type: &str,
    id: &str,
) -> Result<(Option<RecordState>, Option<Skipped>), String> {
    let (local, skip) = match local_state(conn, record_type, id)? {
        Read::State(state) => (Some(state), None),
        Read::Absent => (None, None),
        Read::Unpushable { table, reason } => (
            None,
            Some(Skipped {
                table,
                id: id.to_string(),
                reason,
            }),
        ),
    };
    let hold = side::held_one(conn, record_type, id)?;
    let state = match (local, hold) {
        (Some(local), Some(hold)) => Some(
            merge_records(&local, &hold.state)
                .map_err(|e| e.message)?
                .state,
        ),
        (Some(local), None) => Some(local),
        (None, Some(hold)) => Some(hold.state),
        (None, None) => None,
    };
    Ok((state.map(sent), skip))
}

/// A record as it is sent: a zero-clock `openjot.created_at` or `openjot.updated_at` is left out, because each phone stamps
/// its own (`sync-mapper.md`, "Clocks on write"). The local view keeps it, so a merge keeps the row's own value. A
/// recurring posting's `created_at` is the exception and is sent: `wallet::counts_from` orders a same-day record against a
/// balance check by it, so a phone that receives the posting must date it as the posting phone did.
fn sent(mut state: RecordState) -> RecordState {
    let recurring = matches!(
        state.fields.get("openjot.source"),
        Some((JsonValue::Str(source), _)) if source == "recurring"
    );
    state.fields.retain(|name, (_, clock)| {
        !(columns::is_timestamp_bookkeeping(name) && clock.as_str() == ZERO_CLOCK)
            || (recurring && name == "openjot.created_at")
    });
    state
}

/// Gives a zero-clock `created_at` or `updated_at` of a merged record the value the local row holds at the zero clock. The
/// row keeps its own, so a version that differs only there merges to no change (`sync-mapper.md`, "Clocks on write").
fn keep_own_timestamps(merged: &mut RecordState, local: &RecordState) {
    for field in ["openjot.created_at", "openjot.updated_at"] {
        let own = local
            .fields
            .get(field)
            .filter(|(_, clock)| clock == ZERO_CLOCK);
        if let (Some((value, _)), Some(entry)) = (own, merged.fields.get_mut(field)) {
            if entry.1 == ZERO_CLOCK {
                entry.0 = value.clone();
            }
        }
    }
}

/// The local state of a record id: its live row, else its tombstone, else (for the seven virtual accounts) the
/// account itself. `Absent` when there is none.
fn local_state(conn: &Connection, record_type: &str, id: &str) -> Result<Read, String> {
    if record_type == "ledger.account" && account::is_virtual(id) {
        return Ok(account::virtual_accounts()
            .into_iter()
            .find(|r| r.id == id)
            .map_or(Read::Absent, Read::State));
    }
    if let Some(synced) = live_table(conn, record_type, id)? {
        let columns = columns::columns_of(conn, synced.table)?;
        return read_row(conn, synced, &columns, id);
    }
    for synced in SYNCED.iter().filter(|s| s.record_type == record_type) {
        if tombstoned(conn, synced.table, id)? {
            let columns = columns::columns_of(conn, synced.table)?;
            return read_row(conn, synced, &columns, id);
        }
    }
    Ok(Read::Absent)
}

/// The writes of a record's columns from its merged fields. A transaction reads its legs with the accounts
/// they name.
fn decode_fields(
    conn: &Connection,
    synced: &Synced,
    columns: &[ColumnMeta],
    merged: &RecordState,
) -> Result<Writes, Hold> {
    let mut writes = match synced.table {
        "accounts" | "categories" | "pockets" => account::decode_account(synced.table, merged)?,
        "tags" => account::decode_tag(merged)?,
        "records" => {
            let lookup = Lookup::of(conn, legs::leg_accounts(merged).iter().map(String::as_str))
                .map_err(|e| Hold::new(format!("read accounts: {e}")))?;
            legs::decode_tx(merged, &lookup)?
        }
        _ => Writes::default(),
    };
    columns::add_openjot_writes(
        synced,
        columns,
        merged,
        owned_columns(synced.table),
        &mut writes,
    )?;
    Ok(writes)
}

/// The fields of a merged record that are not columns' own: unknown fields, derived fields that a stored
/// shadow must keep (a ledger field, or an `openjot.<column>` at the zero clock), and nothing for a device-local
/// column or a derived column that carries its own clock.
fn extras_of(synced: &Synced, columns: &[ColumnMeta], merged: &RecordState) -> Vec<Extra> {
    merged
        .fields
        .iter()
        .filter(|(name, _)| name.as_str() != "deleted")
        // A zero-clock created_at or updated_at is the row's own value, never a shadow (`sync-mapper.md`, "Clocks on write").
        .filter(|(name, (_, clock))| {
            !(columns::is_timestamp_bookkeeping(name) && clock == ZERO_CLOCK)
        })
        .filter(|(name, _)| match name.strip_prefix("openjot.") {
            Some(column) if columns::is_device_local(synced, column) => false,
            Some(column) if columns::is_key(synced, column) => false,
            Some(column) => {
                let is_column = columns.iter().any(|c| c.name == column);
                let carries_own_clock = is_column && !owned_columns(synced.table).contains(&column);
                !(carries_own_clock && merged.fields[name.as_str()].1 != ZERO_CLOCK)
            }
            None => true,
        })
        .map(|(name, (value, clock))| Extra {
            field: name.clone(),
            value: value.clone(),
            clock: clock.clone(),
        })
        .collect()
}

/// Puts a held record aside, and flags it under Needs review with its reason.
fn hold_record(
    tx: &Transaction<'_>,
    state: RecordState,
    hold: Hold,
    mut reasons: Vec<String>,
    report: &mut ApplyReport,
) -> Result<(), String> {
    let record_type = state.record_type.clone();
    let id = state.id.clone();
    reasons.push(hold.reason.clone());
    side::put_held(
        tx,
        &Held {
            record_type: record_type.clone(),
            record_id: id.clone(),
            state,
            reason: hold.reason,
            waiting_on: hold.waiting_on,
        },
    )?;
    side::set_review(tx, &record_type, &id, &reasons)?;
    report.held += 1;
    Ok(())
}

/// True for a SQLite error that a stored value causes: a CHECK, NOT NULL, UNIQUE or foreign-key failure, or a type
/// mismatch. Such an error holds the record or refuses the value; any other error is a database fault.
fn is_value_error(error: &rusqlite::Error) -> bool {
    matches!(
        error,
        rusqlite::Error::SqliteFailure(code, _)
            if code.code == rusqlite::ErrorCode::ConstraintViolation
                || code.code == rusqlite::ErrorCode::TypeMismatch
    )
}

/// Writes a live row and its children inside a savepoint. A constraint failure rolls the row back and returns
/// the message, so the caller holds the record instead.
fn write_row(
    tx: &Transaction<'_>,
    synced: &Synced,
    key_cols: &[(&str, Value)],
    key: &str,
    writes: &Writes,
) -> Result<Option<String>, String> {
    tx.execute_batch("SAVEPOINT mapper_row")
        .map_err(|e| format!("begin a row write: {e}"))?;
    let result = (|| -> rusqlite::Result<()> {
        write::upsert_row(tx, synced, key_cols, writes)?;
        if synced.table == "records" {
            if let Some(tags) = &writes.tags {
                write::write_tags(tx, key, tags)?;
            }
            if let Some(claims) = &writes.claims {
                write::write_claims(tx, key, claims)?;
            }
            if let Some(legs) = &writes.legs {
                write::write_legs(tx, key, legs)?;
            }
        }
        Ok(())
    })();
    match result {
        Ok(()) => {
            tx.execute_batch("RELEASE mapper_row")
                .map_err(|e| format!("end a row write: {e}"))?;
            Ok(None)
        }
        Err(error) => {
            tx.execute_batch("ROLLBACK TO mapper_row; RELEASE mapper_row")
                .map_err(|e| format!("undo a row write: {e}"))?;
            if is_value_error(&error) {
                Ok(Some(error.to_string()))
            } else {
                Err(format!("write {} {key}: {error}", synced.table))
            }
        }
    }
}

/// The validation problems of a merged record, as their codes. A transaction is checked with its accounts
/// (`validate_transaction`), an account, category or pocket with `validate_account`.
fn problems_of(
    synced: &Synced,
    merged: &RecordState,
    lookup: &Lookup,
) -> Result<Vec<ProblemCode>, Hold> {
    let values = values_of(merged).map_err(|e| Hold::new(e.message))?;
    let verdict = match synced.table {
        "records" => validate_transaction(&values, Some(&lookup.accounts))
            .map_err(|e| Hold::new(e.message))?,
        "accounts" | "categories" | "pockets" => validate_account(&values),
        _ => Ok(()),
    };
    Ok(match verdict {
        Ok(()) => Vec::new(),
        Err(problems) => problems.iter().map(|problem| problem.code).collect(),
    })
}

/// The foreign-key parents of a child table: the record a debt, a payment or a slip belongs to. A parent that is
/// not there yet is held as waiting; one that was deleted is held as `parent-deleted`.
fn parent_hold(
    conn: &Connection,
    synced: &Synced,
    merged: &RecordState,
) -> Result<Option<Hold>, String> {
    let parents: &[(&str, &str, &str)] = match synced.table {
        "debts" => &[("record_id", "records", ""), ("person_id", "people", "")],
        "debt_payments" => &[("debt_id", "debts", ""), ("record_id", "records", "")],
        "slips" | "slip_corrections" => &[("record_id", "records", "")],
        _ => &[],
    };
    for (column, parent_table, _) in parents {
        let Some((JsonValue::Str(parent), _)) = merged.fields.get(&format!("openjot.{column}"))
        else {
            continue;
        };
        let parent_synced = table_named(parent_table);
        if row_exists_live(conn, parent_synced, parent)? {
            continue;
        }
        if tombstoned(conn, parent_table, parent)? {
            return Ok(Some(Hold::new("parent-deleted")));
        }
        return Ok(Some(Hold::waiting("missing-parent", parent.clone())));
    }
    Ok(None)
}

fn row_exists_live(conn: &Connection, synced: &Synced, id: &str) -> Result<bool, String> {
    let live: i64 = conn
        .query_row(
            &format!(
                "SELECT COUNT(*) FROM {} WHERE {} = ?1",
                quote(synced.table),
                key_expr(&quote(synced.table), synced.key)
            ),
            params![id],
            |r| r.get(0),
        )
        .map_err(|e| format!("look up {} {id}: {e}", synced.table))?;
    Ok(live > 0)
}

/// The columns a table's UNIQUE constraints name (and the partial one on slips). A row whose values for one of
/// these sets match another live row's is a collision.
fn unique_sets(table: &str) -> &'static [&'static [&'static str]] {
    match table {
        "tags" => &[&["name"]],
        "payee_rules" => &[&["pattern"]],
        "slips" => &[&["content_sha256"], &["sending_bank", "trans_ref"]],
        _ => &[],
    }
}

/// The key of another live row that holds the same UNIQUE values as this row, or `None`.
fn clash_of(
    conn: &Connection,
    synced: &Synced,
    writes: &Writes,
    key: &str,
) -> Result<Option<String>, String> {
    for set in unique_sets(synced.table) {
        let mut values: Vec<String> = Vec::new();
        for column in set.iter() {
            match writes
                .columns
                .iter()
                .rev()
                .find(|(name, _)| name.as_str() == *column)
            {
                Some((_, Value::Text(text))) => values.push(text.clone()),
                _ => break,
            }
        }
        if values.len() != set.len() {
            continue;
        }
        let expr = key_expr(&quote(synced.table), synced.key);
        let filters: Vec<String> = set
            .iter()
            .enumerate()
            .map(|(i, column)| format!("{} = ?{}", quote(column), i + 1))
            .collect();
        let sql = format!(
            "SELECT {expr} FROM {} WHERE {} AND {expr} <> ?{} LIMIT 1",
            quote(synced.table),
            filters.join(" AND "),
            set.len() + 1
        );
        let mut params: Vec<Value> = values.into_iter().map(Value::Text).collect();
        params.push(Value::Text(key.to_string()));
        let found: Option<String> = conn
            .query_row(&sql, params_from_iter(params), |r| r.get(0))
            .optional()
            .map_err(|e| format!("check {} for a duplicate: {e}", synced.table))?;
        if found.is_some() {
            return Ok(found);
        }
    }
    Ok(None)
}

/// A row moved out for a name clash. For a tag, `records` are the records that named it: they move to the keeper
/// once the keeper is written (`reroute_tags`), with the clocks they had.
struct Moved {
    loser: String,
    records: Vec<write::TagsClocks>,
}

/// Moves a live row out of the table to a held duplicate, with no tombstone: the lower id keeps the name. A tag's
/// records are saved here, before the cascade drops their rows, and put back under the keeper after the keeper is
/// written (`sync-mapper.md`, "UNIQUE collisions").
fn move_out(
    tx: &Transaction<'_>,
    synced: &Synced,
    columns: &[ColumnMeta],
    loser: &str,
    keeper: &str,
    report: &mut ApplyReport,
) -> Result<Option<Moved>, String> {
    let state = match read_row(tx, synced, columns, loser)? {
        Read::State(state) => state,
        Read::Absent | Read::Unpushable { .. } => return Ok(None),
    };
    let records = if synced.table == "tags" {
        write::preserve_tags_clocks(tx, loser)?
    } else {
        Vec::new()
    };
    let key_cols = columns::key_values(synced, loser).map_err(|h| h.reason)?;
    write::delete_row(tx, synced, &key_cols).map_err(|e| format!("move out {loser}: {e}"))?;
    write::purge_sync_state(tx, synced.table, loser).map_err(|e| format!("purge {loser}: {e}"))?;
    side::put_held(
        tx,
        &Held {
            record_type: synced.record_type.to_string(),
            record_id: loser.to_string(),
            state,
            reason: "duplicate".to_string(),
            waiting_on: Some(keeper.to_string()),
        },
    )?;
    side::set_review(tx, synced.record_type, loser, &["duplicate".to_string()])?;
    report.held += 1;
    Ok(Some(Moved {
        loser: loser.to_string(),
        records,
    }))
}

/// Writes a live merged record, or holds it. Order: decode, parents, validation, UNIQUE collisions, the row and
/// its children, then the clocks, the shadows and the Needs review flags.
fn write_live(
    tx: &Transaction<'_>,
    synced: &Synced,
    columns: &[ColumnMeta],
    key: &str,
    merged: RecordState,
    mut reasons: Vec<String>,
    now_ms: u64,
    report: &mut ApplyReport,
) -> Result<(), String> {
    let lookup = match synced.table {
        "records" => Lookup::of(tx, legs::leg_accounts(&merged).iter().map(String::as_str))?,
        _ => Lookup::default(),
    };
    let mut writes = match decode_fields(tx, synced, columns, &merged) {
        Ok(writes) => writes,
        Err(hold) => return hold_record(tx, merged, hold, reasons, report),
    };
    let base = match columns::live_snapshot(tx, synced, columns, key)? {
        Some(snapshot) => Some(snapshot_json(&snapshot)?),
        None => None,
    };
    if let Err(hold) =
        columns::finish_writes(synced, columns, &merged, base.as_ref(), now_ms, &mut writes)
    {
        return hold_record(tx, merged, hold, reasons, report);
    }
    if let Some(hold) = parent_hold(tx, synced, &merged)? {
        return hold_record(tx, merged, hold, reasons, report);
    }
    let problems = match problems_of(synced, &merged, &lookup) {
        Ok(problems) => problems,
        Err(hold) => return hold_record(tx, merged, hold, reasons, report),
    };
    let holdable = |code: &ProblemCode| {
        matches!(
            code,
            ProblemCode::UnknownAccount | ProblemCode::ZeroLeg | ProblemCode::CurrencyMismatch
        )
    };
    reasons.extend(problems.iter().map(|code| code.as_str().to_string()));
    if let Some(code) = problems.iter().find(|code| !holdable(code)) {
        return hold_record(tx, merged, Hold::new(code.as_str()), reasons, report);
    }
    let key_cols = match columns::key_values(synced, key) {
        Ok(key_cols) => key_cols,
        Err(hold) => return hold_record(tx, merged, hold, reasons, report),
    };
    let mut moved = None;
    let refused = match clash_of(tx, synced, &writes, key)? {
        Some(keeper) if key < keeper.as_str() => {
            // The loser's move and the keeper's write are one savepoint (`sync-mapper.md`, "UNIQUE collisions"). When the
            // keeper is refused, the loser keeps its name, its records keep their tags and clocks, and the record is held
            // as it would be without the clash.
            let held_before = report.held;
            tx.execute_batch("SAVEPOINT mapper_clash")
                .map_err(|e| format!("begin a tag clash: {e}"))?;
            let outcome = move_out(tx, synced, columns, &keeper, key, report)
                .and_then(|out| Ok((out, write_row(tx, synced, &key_cols, key, &writes)?)));
            match outcome {
                Ok((out, None)) => {
                    tx.execute_batch("RELEASE mapper_clash")
                        .map_err(|e| format!("end a tag clash: {e}"))?;
                    moved = out;
                    None
                }
                Ok((_, Some(message))) => {
                    tx.execute_batch("ROLLBACK TO mapper_clash; RELEASE mapper_clash")
                        .map_err(|e| format!("undo a tag clash: {e}"))?;
                    report.held = held_before;
                    Some(message)
                }
                Err(error) => {
                    tx.execute_batch("ROLLBACK TO mapper_clash; RELEASE mapper_clash")
                        .map_err(|e| format!("undo a tag clash: {e}"))?;
                    return Err(error);
                }
            }
        }
        Some(keeper) => {
            return hold_record(
                tx,
                merged,
                Hold::waiting("duplicate", keeper),
                reasons,
                report,
            );
        }
        None => write_row(tx, synced, &key_cols, key, &writes)?,
    };
    if let Some(message) = refused {
        return hold_record(
            tx,
            merged,
            Hold::new(format!("constraint: {message}")),
            reasons,
            report,
        );
    }
    if let Some(moved) = &moved {
        write::reroute_tags(tx, &moved.records, &moved.loser, key)?;
    }
    let deleted_clock = merged
        .fields
        .get("deleted")
        .map_or(ZERO_CLOCK.to_string(), |(_, clock)| clock.clone());
    side::write_extras(
        tx,
        synced.record_type,
        key,
        &extras_of(synced, columns, &merged),
    )?;
    write::set_clocks(
        tx,
        synced.table,
        key,
        false,
        &deleted_clock,
        &writes.stamps,
        None,
        None,
    )
    .map_err(|e| format!("set the clocks of {} {key}: {e}", synced.table))?;
    side::set_review(tx, synced.record_type, key, &reasons)?;
    report.written += 1;
    Ok(())
}

/// The values of a live row as JSON, in the shape a tombstone holds them.
fn snapshot_json(snapshot: &Snapshot) -> Result<Map<String, Json>, String> {
    snapshot
        .columns
        .iter()
        .map(|(name, value)| Ok((name.clone(), columns::sql_serde(value)?)))
        .collect()
}

/// Writes a tombstone: the row is deleted (its trigger writes a tombstone that is then overwritten) and the
/// tombstone JSON is the merged values, in the trigger's shape. A row this phone never had goes straight to
/// `sync_rows`.
fn write_deleted(
    tx: &Transaction<'_>,
    synced: &Synced,
    columns: &[ColumnMeta],
    key: &str,
    merged: RecordState,
    reasons: Vec<String>,
    now_ms: u64,
    report: &mut ApplyReport,
) -> Result<(), String> {
    let mut writes = decode_fields(tx, synced, columns, &merged).unwrap_or_default();
    let live = columns::live_snapshot(tx, synced, columns, key)?;
    let base: Option<Map<String, Json>> = match &live {
        Some(snapshot) => Some(snapshot_json(snapshot)?),
        None => columns::tombstone_json(tx, synced.table, key)?,
    };
    let _ = columns::finish_writes(synced, columns, &merged, base.as_ref(), now_ms, &mut writes);
    let object = columns::tombstone_object(tx, synced, columns, &writes, base.as_ref())?;
    let text = serde_json::to_string(&Json::Object(object))
        .map_err(|e| format!("encode a tombstone: {e}"))?;
    // A tag's delete cascades into the records that name it. Their clocks are put back after the cascade, so the
    // only change on this phone is the value (`sync-mapper.md`, "Cascades").
    let tags_clocks = if live.is_some() && synced.table == "tags" {
        write::preserve_tags_clocks(tx, key)?
    } else {
        Vec::new()
    };
    if live.is_some() {
        let key_cols = columns::key_values(synced, key).map_err(|h| h.reason)?;
        write::delete_row(tx, synced, &key_cols)
            .map_err(|e| format!("delete {} {key}: {e}", synced.table))?;
    }
    if synced.table == "tags" {
        write::restore_tags_clocks(tx, &tags_clocks, |tag| {
            (tag != key).then(|| tag.to_string())
        })?;
    }
    let deleted_clock = merged
        .fields
        .get("deleted")
        .map_or(ZERO_CLOCK.to_string(), |(_, clock)| clock.clone());
    let deleted_at = columns::timestamp_of(now_ms as i64);
    side::write_extras(
        tx,
        synced.record_type,
        key,
        &extras_of(synced, columns, &merged),
    )?;
    write::set_clocks(
        tx,
        synced.table,
        key,
        true,
        &deleted_clock,
        &writes.stamps,
        Some(&text),
        Some(&deleted_at),
    )
    .map_err(|e| format!("write the tombstone of {} {key}: {e}", synced.table))?;
    side::set_review(tx, synced.record_type, key, &reasons)?;
    report.written += 1;
    Ok(())
}

/// True when a peer's record can be held or merged: every value has a canonical JSON form (no float, no integer
/// outside ±(2^53 − 1), no lone surrogate) and every clock is in the clock format. A record that fails is not stored.
fn storable(record: &RecordState) -> bool {
    side::has_canonical_form(record) && checked_fields(record).is_ok()
}

/// Applies one record: merges it with a held copy and with the local row, then writes or holds the result. A record
/// that is not `storable` is flagged `invalid` and left alone, with its held copy and its row.
fn apply_one(
    tx: &Transaction<'_>,
    record: RecordState,
    now_ms: u64,
    report: &mut ApplyReport,
) -> Result<(), String> {
    if !storable(&record) {
        side::flag_review(tx, &record.record_type, &record.id, "invalid")?;
        report.skipped += 1;
        return Ok(());
    }
    let mut incoming = record;
    for held in side::take_held(tx, &incoming.record_type, &incoming.id)? {
        incoming = merge_records(&incoming, &held.state)
            .map_err(|e| e.message)?
            .state;
    }
    let Some(synced) = target_table(tx, &incoming)? else {
        return hold_record(tx, incoming, Hold::new("unmapped"), Vec::new(), report);
    };
    let key = incoming.id.clone();
    let columns = columns::columns_of(tx, synced.table)?;
    // A row whose legs cannot be written is not merged: the incoming record stands, as it did before.
    let local = match read_row(tx, synced, &columns, &key)? {
        Read::State(state) => Some(state),
        Read::Absent | Read::Unpushable { .. } => None,
    };
    let (mut merged, conflicts) = match &local {
        Some(local) => {
            let result = merge_records(local, &incoming).map_err(|e| e.message)?;
            (result.state, result.conflicts)
        }
        None => (incoming, Vec::new()),
    };
    // A zero-clock clash on created_at or updated_at is not flagged: each phone stamps its own, and the row keeps its own
    // (`sync-mapper.md`, "Clocks on write").
    let conflicts: Vec<String> = conflicts
        .into_iter()
        .filter(|field| {
            !(columns::is_timestamp_bookkeeping(field)
                && merged
                    .fields
                    .get(field.as_str())
                    .is_some_and(|(_, clock)| clock.as_str() == ZERO_CLOCK))
        })
        .collect();
    if let Some(own) = &local {
        keep_own_timestamps(&mut merged, own);
    }
    if local.as_ref() == Some(&merged) && conflicts.is_empty() {
        // The canonical version is applied and changes nothing. Every write and hold sets the record's Needs review flags
        // again, which drops an `invalid` flag an earlier invalid version left. This path writes none, so it clears it here.
        side::clear_review(tx, &merged.record_type, &merged.id, "invalid")?;
        report.skipped += 1;
        return Ok(());
    }
    let reasons: Vec<String> = conflicts
        .iter()
        .map(|field| format!("same-clock:{field}"))
        .collect();
    let deleted = matches!(
        merged.fields.get("deleted"),
        Some((JsonValue::Bool(true), _))
    );
    if deleted && synced.table == "people" && debts_use(tx, &key)? {
        // A person still used by a debt is not deleted: the delete is undone at a fresh tick.
        let fresh = clock::tick_db(tx)?;
        merged
            .fields
            .insert("deleted".to_string(), (JsonValue::Bool(false), fresh));
        return write_live(tx, synced, &columns, &key, merged, reasons, now_ms, report);
    }
    if deleted {
        return write_deleted(tx, synced, &columns, &key, merged, reasons, now_ms, report);
    }
    write_live(tx, synced, &columns, &key, merged, reasons, now_ms, report)
}

fn debts_use(conn: &Connection, person: &str) -> Result<bool, String> {
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM debts WHERE person_id = ?1",
            params![person],
            |r| r.get(0),
        )
        .map_err(|e| format!("count the debts of {person}: {e}"))?;
    Ok(count > 0)
}

/// Applies merged records inside the caller's transaction (`sync-mapper.md`, "Apply rules"). The records are
/// applied in dependency order. Held records wait for `retry_held`. Virtual accounts are never written, and the engine's
/// `sync.device` records are never mapped, held or flagged, so they are never counted either (`docs/sync-adapter.md`, N5).
///
/// `Err` is only for a local database fault. Nothing a peer sends makes it fail: a record that cannot be written is
/// held (`sync_held_records`), and a record with a value that has no canonical form is skipped and flagged `invalid`.
pub fn apply(
    tx: &Transaction<'_>,
    incoming: &[RecordState],
    now_ms: u64,
) -> Result<ApplyReport, String> {
    let mut ranked: Vec<(u8, &RecordState)> = Vec::new();
    for record in incoming {
        if record.record_type == ENGINE_DEVICE {
            continue;
        }
        if record.record_type == "ledger.account" && account::is_virtual(&record.id) {
            continue;
        }
        let rank = match target_table(tx, record)? {
            Some(synced) => table_rank(synced.table),
            None => u8::MAX,
        };
        ranked.push((rank, record));
    }
    ranked.sort_by_key(|(rank, _)| *rank);
    let mut report = ApplyReport::default();
    for (_, record) in ranked {
        apply_one(tx, record.clone(), now_ms, &mut report)?;
    }
    Ok(report)
}

/// Retries every held record once (`sync-mapper.md`, "Apply rules": held records are retried after each page and
/// on every start). A record that is still held is counted in this report, not in `apply`'s.
pub fn retry_held(tx: &Transaction<'_>, now_ms: u64) -> Result<ApplyReport, String> {
    let mut report = ApplyReport::default();
    for held in side::held_records(tx)? {
        apply_one(tx, held.state, now_ms, &mut report)?;
    }
    Ok(report)
}

/// Moves an OpenJot value that a later upgrade's column now holds into that column, with its clock
/// (`sync-mapper.md`, "Device-only tables"). A zero-clock value stays a shadow. Returns how many moved. A value the
/// column refuses (a CHECK, NOT NULL or type failure), or an extra that is not JSON, stays an extra and is flagged
/// `adopt-failed` under Needs review; the others still move. `Err` is only for a database fault.
pub fn adopt_extras(tx: &Transaction<'_>) -> Result<usize, String> {
    let rows: Vec<(String, String, String, String, String)> = {
        let mut stmt = tx
            .prepare(
                "SELECT record_type, record_id, field, value, hlc FROM sync_extra_fields
                 WHERE field LIKE 'openjot.%'",
            )
            .map_err(|e| format!("list extra fields: {e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
            })
            .map_err(|e| format!("list extra fields: {e}"))?;
        rows.collect::<Result<_, _>>()
            .map_err(|e| format!("list extra fields: {e}"))?
    };
    let mut adopted = 0;
    for (record_type, id, field, text, clock) in rows {
        if clock == ZERO_CLOCK {
            continue;
        }
        let Some(synced) = live_table(tx, &record_type, &id)? else {
            continue;
        };
        let Some(column) = field.strip_prefix("openjot.") else {
            continue;
        };
        let columns = columns::columns_of(tx, synced.table)?;
        if !columns.iter().any(|c| c.name == column)
            || columns::is_key(synced, column)
            || columns::is_device_local(synced, column)
        {
            continue;
        }
        if adopt_one(tx, synced, column, &id, &field, &text, &clock)? {
            adopted += 1;
        } else {
            side::flag_review(tx, &record_type, &id, "adopt-failed")?;
        }
    }
    Ok(adopted)
}

/// Moves one extra into its column, in a savepoint of its own. `Ok(false)` when the value is refused: the extra is
/// not JSON, has no column value, or the column refuses it. The savepoint is rolled back, so the extra stays.
fn adopt_one(
    tx: &Transaction<'_>,
    synced: &Synced,
    column: &str,
    id: &str,
    field: &str,
    text: &str,
    clock: &str,
) -> Result<bool, String> {
    let Ok(parsed) = serde_json::from_str::<Json>(text) else {
        return Ok(false);
    };
    let Some(value) = columns::json_sql(&from_serde(&parsed)) else {
        return Ok(false);
    };
    let Ok(key_cols) = columns::key_values(synced, id) else {
        return Ok(false);
    };
    let where_clause: Vec<String> = key_cols
        .iter()
        .enumerate()
        .map(|(i, (name, _))| format!("{} = ?{}", quote(name), i + 2))
        .collect();
    let mut params_list: Vec<Value> = vec![value];
    params_list.extend(key_cols.iter().map(|(_, v)| v.clone()));
    tx.execute_batch("SAVEPOINT mapper_adopt")
        .map_err(|e| format!("begin an adoption: {e}"))?;
    let result = (|| -> rusqlite::Result<()> {
        tx.execute(
            &format!(
                "UPDATE {} SET {} = ?1 WHERE {}",
                quote(synced.table),
                quote(column),
                where_clause.join(" AND ")
            ),
            params_from_iter(params_list),
        )?;
        tx.execute(
            "INSERT INTO sync_field_clocks (tbl, row_id, field, hlc) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT (tbl, row_id, field) DO UPDATE SET hlc = excluded.hlc",
            params![synced.table, id, column, clock],
        )?;
        tx.execute(
            "DELETE FROM sync_extra_fields WHERE record_type = ?1 AND record_id = ?2 AND field = ?3",
            params![synced.record_type, id, field],
        )?;
        Ok(())
    })();
    match result {
        Ok(()) => {
            tx.execute_batch("RELEASE mapper_adopt")
                .map_err(|e| format!("end an adoption: {e}"))?;
            Ok(true)
        }
        Err(error) => {
            tx.execute_batch("ROLLBACK TO mapper_adopt; RELEASE mapper_adopt")
                .map_err(|e| format!("undo an adoption: {e}"))?;
            if is_value_error(&error) {
                Ok(false)
            } else {
                Err(format!("adopt {field} of {id}: {error}"))
            }
        }
    }
}
