//! Tests of the sync state: the migration of a 1.12.0 database, the triggers, the restore and the
//! guard that every table is registered. Each test writes its own scratch database, which `Scratch`
//! removes when the test ends.

use std::collections::BTreeMap;
use std::path::PathBuf;

use rusqlite::{Connection, params};

use super::clock::CLOCK_SQL;
use super::store::{self, field_clock, restore_row, row_state};
use super::tables::{CHILDREN, DEVICE_ONLY, SYNCED, key_expr, quote};
use crate::db::init_db;

const FIXTURE: &str = include_str!("fixtures/openjot-1.12.0.sql");

struct Scratch(PathBuf);

impl Scratch {
    fn new() -> Self {
        Scratch(std::env::temp_dir().join(format!("openjot-sync-{}.sqlite3", uuid::Uuid::new_v4())))
    }

    /// The dump lists tables by name, so a child can come before its parent: foreign keys are off
    /// while it loads, and `foreign_key_check` still checks the result.
    fn from_fixture() -> Self {
        let scratch = Scratch::new();
        let conn = Connection::open(&scratch.0).unwrap();
        conn.execute_batch("PRAGMA foreign_keys = OFF;").unwrap();
        conn.execute_batch(FIXTURE).unwrap();
        scratch
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        for suffix in ["", "-wal", "-shm"] {
            let _ = std::fs::remove_file(format!("{}{suffix}", self.0.display()));
        }
    }
}

fn table_names(conn: &Connection) -> Vec<String> {
    let mut stmt = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .unwrap();
    stmt.query_map([], |r| r.get(0))
        .unwrap()
        .map(|r| r.unwrap())
        .collect()
}

fn column_names(conn: &Connection, table: &str) -> Vec<String> {
    let mut stmt = conn
        .prepare("SELECT name FROM pragma_table_info(?1) ORDER BY cid")
        .unwrap();
    stmt.query_map(params![table], |r| r.get(0))
        .unwrap()
        .map(|r| r.unwrap())
        .collect()
}

/// Every row of a table as text, sorted, so two snapshots compare whatever the row order.
fn rows(conn: &Connection, table: &str) -> Vec<String> {
    let mut stmt = conn
        .prepare(&format!("SELECT * FROM {}", quote(table)))
        .unwrap();
    let width = stmt.column_count();
    let mut out: Vec<String> = stmt
        .query_map([], |row| {
            let mut parts = Vec::new();
            for i in 0..width {
                parts.push(format!("{:?}", row.get_ref(i)?));
            }
            Ok(parts.join("|"))
        })
        .unwrap()
        .map(|r| r.unwrap())
        .collect();
    out.sort();
    out
}

fn clock_now(conn: &Connection) -> String {
    conn.query_row(&format!("SELECT {CLOCK_SQL}"), [], |r| r.get(0))
        .unwrap()
}

fn insert_record(conn: &Connection, id: &str) {
    conn.execute(
        "INSERT INTO records (id, kind, amount_satang, local_date, created_at, updated_at)
         VALUES (?1, 'spending', 10000, '2026-11-01', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z')",
        params![id],
    )
    .unwrap();
}

fn insert_tag(conn: &Connection, id: &str, name: &str) {
    conn.execute(
        "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES (?1, ?2, '#3b82f6', 0, 0)",
        params![id, name],
    )
    .unwrap();
}

#[test]
fn migration_keeps_every_row_of_a_1_12_0_database() {
    let scratch = Scratch::from_fixture();
    let before = Connection::open(&scratch.0).unwrap();
    let names = table_names(&before);
    let columns: BTreeMap<String, Vec<String>> = names
        .iter()
        .map(|t| (t.clone(), column_names(&before, t)))
        .collect();
    let contents: BTreeMap<String, Vec<String>> = names
        .iter()
        .map(|t| (t.clone(), rows(&before, t)))
        .collect();
    let foreign_keys_before = foreign_key_problems(&before);
    drop(before);

    let conn = init_db(&scratch.0).unwrap();
    assert_eq!(
        table_names(&conn)
            .iter()
            .filter(|t| names.contains(t))
            .count(),
        names.len()
    );
    for table in &names {
        assert_eq!(
            column_names(&conn, table),
            columns[table],
            "{table} columns"
        );
        assert_eq!(rows(&conn, table), contents[table], "{table} rows");
    }
    for synced in SYNCED {
        let key = key_expr(&quote(synced.table), synced.key);
        let missing: i64 = conn
            .query_row(
                &format!(
                    "SELECT COUNT(*) FROM {t} WHERE NOT EXISTS (SELECT 1 FROM sync_rows s
                        WHERE s.tbl = '{name}' AND s.row_id = {key} AND s.deleted = 0)",
                    t = quote(synced.table),
                    name = synced.table,
                ),
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(
            missing, 0,
            "{} has a row with no live sync entry",
            synced.table
        );
    }
    let integrity: String = conn
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .unwrap();
    assert_eq!(integrity, "ok");
    assert_eq!(foreign_key_problems(&conn), foreign_keys_before);
}

fn foreign_key_problems(conn: &Connection) -> Vec<String> {
    let mut stmt = conn.prepare("PRAGMA foreign_key_check").unwrap();
    stmt.query_map([], |r| {
        Ok(format!(
            "{:?}",
            (r.get::<_, String>(0)?, r.get::<_, i64>(1)?)
        ))
    })
    .unwrap()
    .map(|r| r.unwrap())
    .collect()
}

#[test]
fn totals_and_exports_are_unchanged_by_the_migration() {
    let scratch = Scratch::from_fixture();
    let before = Connection::open(&scratch.0).unwrap();
    let report_before = report(&before);
    drop(before);

    let conn = init_db(&scratch.0).unwrap();
    assert_eq!(report(&conn), report_before);
}

/// Everything a screen or an export shows: the summary totals for two months, every wallet
/// balance, the backup and the CSV.
fn report(conn: &Connection) -> Vec<serde_json::Value> {
    let mut out = Vec::new();
    for period in [-1, -2] {
        for kind in ["spending", "income"] {
            let summary =
                crate::analytics::build_summary_payload(conn, period, kind, None, true).unwrap();
            out.push(serde_json::to_value(summary).unwrap());
        }
    }
    out.push(serde_json::to_value(crate::wallet::build_wallets(conn).unwrap()).unwrap());
    let mut backup = crate::commands::backup_payload(conn).unwrap();
    backup.as_object_mut().unwrap().remove("exportedAt");
    out.push(backup);
    out.push(serde_json::Value::String(
        crate::analytics::export_csv(conn).unwrap(),
    ));
    out
}

#[test]
fn a_second_start_writes_no_schema_and_ticks_nothing() {
    let scratch = Scratch::from_fixture();
    let conn = init_db(&scratch.0).unwrap();
    let first = state_of_schema_and_sync(&conn);
    drop(conn);

    let conn = init_db(&scratch.0).unwrap();
    assert_eq!(state_of_schema_and_sync(&conn), first);
}

fn state_of_schema_and_sync(conn: &Connection) -> Vec<String> {
    let mut out = Vec::new();
    let mut stmt = conn
        .prepare("SELECT type, name, COALESCE(sql, '') FROM sqlite_master ORDER BY type, name")
        .unwrap();
    for row in stmt
        .query_map([], |r| {
            Ok(format!(
                "{}|{}|{}",
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?
            ))
        })
        .unwrap()
    {
        out.push(row.unwrap());
    }
    for table in ["sync_clock", "sync_rows", "sync_field_clocks"] {
        out.push(format!("{table}: {:?}", rows(conn, table)));
    }
    out
}

#[test]
fn every_table_is_registered_once_and_each_synced_table_has_its_triggers() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    for name in table_names(&conn) {
        let homes = SYNCED.iter().filter(|s| s.table == name).count()
            + CHILDREN.iter().filter(|c| c.table == name).count()
            + DEVICE_ONLY.iter().filter(|d| d.table == name).count();
        assert_eq!(
            homes, 1,
            "{name} must be in exactly one of SYNCED, CHILDREN, DEVICE_ONLY"
        );
    }
    let trigger_exists = |trigger: &str| -> bool {
        conn.query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'trigger' AND name = ?1",
            params![trigger],
            |r| r.get::<_, i64>(0),
        )
        .unwrap()
            > 0
    };
    for synced in SYNCED {
        for kind in ["ins", "upd", "del"] {
            let trigger = format!("sync_{kind}_{}", synced.table);
            assert!(trigger_exists(&trigger), "{trigger} exists");
        }
    }
    for child in CHILDREN {
        if !table_names(&conn).contains(&child.table.to_string()) {
            continue;
        }
        for kind in ["ins", "upd", "del"] {
            let trigger = format!("sync_child_{kind}_{}", child.table);
            assert!(trigger_exists(&trigger), "{trigger} exists");
        }
    }
}

#[test]
fn an_insert_sets_the_base_clock_and_a_live_row() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    insert_tag(&conn, "tag_a", "Alpha");
    let state = row_state(&conn, "tags", "tag_a").unwrap().unwrap();
    assert!(!state.deleted);
    assert_eq!(state.base_hlc, clock_now(&conn));
    assert_eq!(state.deleted_hlc, state.base_hlc);
    assert!(state.tombstone.is_none());
    assert!(state.field_clocks.is_empty());
}

#[test]
fn an_update_stamps_only_the_columns_that_changed() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    insert_tag(&conn, "tag_a", "Alpha");
    conn.execute("UPDATE tags SET color = '#000000' WHERE id = 'tag_a'", [])
        .unwrap();
    let state = row_state(&conn, "tags", "tag_a").unwrap().unwrap();
    assert_eq!(state.field_clocks.keys().collect::<Vec<_>>(), vec!["color"]);
    assert_eq!(
        field_clock(&conn, "tags", "tag_a", "name")
            .unwrap()
            .unwrap(),
        state.base_hlc
    );
}

#[test]
fn an_update_that_changes_nothing_does_not_tick() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    insert_tag(&conn, "tag_a", "Alpha");
    let before = clock_now(&conn);
    conn.execute("UPDATE tags SET color = color WHERE id = 'tag_a'", [])
        .unwrap();
    assert_eq!(clock_now(&conn), before);
}

#[test]
fn a_tag_on_a_record_stamps_the_records_tags_field() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    insert_record(&conn, "rec_a");
    insert_tag(&conn, "tag_a", "Alpha");
    let before = clock_now(&conn);
    conn.execute(
        "INSERT INTO record_tags (record_id, tag_id) VALUES ('rec_a', 'tag_a')",
        [],
    )
    .unwrap();
    let stamped = field_clock(&conn, "records", "rec_a", "_tags")
        .unwrap()
        .unwrap();
    assert_eq!(stamped, clock_now(&conn));
    assert!(stamped > before);
}

#[test]
fn a_cascade_from_a_deleted_record_does_not_stamp_it() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    insert_record(&conn, "rec_a");
    insert_tag(&conn, "tag_a", "Alpha");
    conn.execute(
        "INSERT INTO record_tags (record_id, tag_id) VALUES ('rec_a', 'tag_a')",
        [],
    )
    .unwrap();
    let before = row_state(&conn, "records", "rec_a").unwrap().unwrap();
    conn.execute("DELETE FROM records WHERE id = 'rec_a'", [])
        .unwrap();
    let after = row_state(&conn, "records", "rec_a").unwrap().unwrap();
    assert!(after.deleted);
    assert_eq!(after.field_clocks, before.field_clocks);
    assert_eq!(after.base_hlc, before.base_hlc);
}

#[test]
fn a_tombstoned_id_inserted_again_is_live_with_a_newer_deleted_clock() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    insert_tag(&conn, "tag_a", "Alpha");
    conn.execute("DELETE FROM tags WHERE id = 'tag_a'", [])
        .unwrap();
    let deleted = row_state(&conn, "tags", "tag_a").unwrap().unwrap();
    assert!(deleted.deleted);
    insert_tag(&conn, "tag_a", "Alpha again");
    let live = row_state(&conn, "tags", "tag_a").unwrap().unwrap();
    assert!(!live.deleted);
    assert!(live.tombstone.is_none());
    let deleted_clock = field_clock(&conn, "tags", "tag_a", "_deleted")
        .unwrap()
        .unwrap();
    assert!(deleted_clock > deleted.deleted_hlc);
}

#[test]
fn restore_brings_back_a_record_with_its_children_and_moves_only_its_deleted_clock() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    insert_record(&conn, "rec_a");
    insert_tag(&conn, "tag_a", "Alpha");
    insert_tag(&conn, "tag_b", "Beta");
    conn.execute(
        "INSERT INTO record_tags (record_id, tag_id) VALUES ('rec_a', 'tag_a'), ('rec_a', 'tag_b')",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO record_claims (claim_key, record_id, amount_satang) VALUES ('stmt:1', 'rec_a', 10000)",
        [],
    )
    .unwrap();
    conn.execute("UPDATE records SET note = 'สวัสดี' WHERE id = 'rec_a'", [])
        .unwrap();
    let records_before = rows(&conn, "records");
    let tags_before = rows(&conn, "record_tags");
    let claims_before = rows(&conn, "record_claims");
    let state_before = row_state(&conn, "records", "rec_a").unwrap().unwrap();

    conn.execute("DELETE FROM records WHERE id = 'rec_a'", [])
        .unwrap();
    assert!(rows(&conn, "records").is_empty());
    assert!(restore_row(&conn, "records", "rec_a").unwrap());

    assert_eq!(rows(&conn, "records"), records_before);
    assert_eq!(rows(&conn, "record_tags"), tags_before);
    assert_eq!(rows(&conn, "record_claims"), claims_before);
    let state_after = row_state(&conn, "records", "rec_a").unwrap().unwrap();
    assert!(!state_after.deleted);
    assert_eq!(state_after.base_hlc, state_before.base_hlc);
    assert_eq!(state_after.field_clocks, state_before.field_clocks);
    assert!(state_after.deleted_hlc > state_before.base_hlc);
}

#[test]
fn restore_reports_false_for_a_row_with_no_tombstone() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    insert_tag(&conn, "tag_a", "Alpha");
    assert!(!restore_row(&conn, "tags", "tag_a").unwrap());
    assert!(!restore_row(&conn, "tags", "missing").unwrap());
}

#[test]
fn own_bank_accounts_key_is_a_json_array() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    conn.execute(
        "INSERT INTO own_bank_accounts (account_id, last4, first_seen_at) VALUES ('kbank', '4321', 'x')",
        [],
    )
    .unwrap();
    assert!(
        row_state(&conn, "own_bank_accounts", r#"["kbank","4321"]"#)
            .unwrap()
            .is_some()
    );
}

#[test]
fn a_key_change_moves_the_clock_state() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    insert_tag(&conn, "tag_a", "Alpha");
    conn.execute("UPDATE tags SET color = '#000000' WHERE id = 'tag_a'", [])
        .unwrap();
    let before = row_state(&conn, "tags", "tag_a").unwrap().unwrap();
    conn.execute("UPDATE tags SET id = 'tag_z' WHERE id = 'tag_a'", [])
        .unwrap();
    assert!(row_state(&conn, "tags", "tag_a").unwrap().is_none());
    let moved = row_state(&conn, "tags", "tag_z").unwrap().unwrap();
    assert_eq!(moved.base_hlc, before.base_hlc);
    assert_eq!(moved.field_clocks, before.field_clocks);
}

#[test]
fn without_record_legs_the_triggers_install_and_a_delete_works() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    assert!(!table_names(&conn).contains(&"record_legs".to_string()));
    insert_record(&conn, "rec_a");
    conn.execute("DELETE FROM records WHERE id = 'rec_a'", [])
        .unwrap();
    let state = row_state(&conn, "records", "rec_a").unwrap().unwrap();
    assert!(state.deleted);
    assert!(state.tombstone.unwrap().get("_legs").is_none());
}

#[test]
fn creating_record_legs_then_installing_again_adds_legs_to_the_tombstone() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS record_legs (
            record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
            position INTEGER NOT NULL,
            kind TEXT NOT NULL,
            category_id TEXT,
            label TEXT,
            amount_satang INTEGER NOT NULL,
            PRIMARY KEY (record_id, position)
        );",
    )
    .unwrap();
    store::install(&conn).unwrap();
    insert_record(&conn, "rec_a");
    conn.execute(
        "INSERT INTO record_legs (record_id, position, kind, category_id, label, amount_satang)
         VALUES ('rec_a', 1, 'debit', NULL, 'food', 10000)",
        [],
    )
    .unwrap();
    conn.execute("DELETE FROM records WHERE id = 'rec_a'", [])
        .unwrap();
    let tombstone = row_state(&conn, "records", "rec_a")
        .unwrap()
        .unwrap()
        .tombstone
        .unwrap();
    let legs = tombstone["_legs"].as_array().unwrap();
    assert_eq!(legs.len(), 1);
    assert_eq!(legs[0]["label"], "food");
    assert_eq!(legs[0]["amount_satang"], 10000);
    assert!(legs[0].get("record_id").is_none());
}
