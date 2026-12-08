//! Tests of the sync state: the migration of a 1.12.0 database, the triggers, the restore and the
//! guard that every table is registered. Each test writes its own scratch database, which `Scratch`
//! removes when the test ends.

use std::collections::BTreeMap;
use std::path::PathBuf;

use chrono::{Datelike, Local, NaiveDate};
use rusqlite::types::ValueRef;
use rusqlite::{Connection, params};

use super::clock::{CLOCK_SQL, FLOOR_CLOCK_SQL, OLD_FLOOR_CLOCK_SQL};
use super::store::{self, field_clock, restore_row, row_state};
use super::tables::{CHILDREN, DEVICE_ONLY, SYNCED, key_expr, quote};
use crate::db::{
    RecordInput, init_db, post_due_recurring, recurring_posting_id, save_typed_record,
};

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
                parts.push(match row.get_ref(i)? {
                    ValueRef::Null => "NULL".to_string(),
                    ValueRef::Integer(v) => v.to_string(),
                    ValueRef::Real(v) => v.to_string(),
                    ValueRef::Text(text) => format!("'{}'", String::from_utf8_lossy(text)),
                    ValueRef::Blob(blob) => format!("{blob:?}"),
                });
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

/// The summary period offset of a calendar month, counted from the month of `today`: -1 is the
/// month before it. The fixture's months are fixed, so the offset moves as the clock moves.
fn offset_of(today: NaiveDate, year: i32, month: u32) -> i32 {
    (year * 12 + month as i32) - (today.year() * 12 + today.month() as i32)
}

#[test]
fn the_period_offset_follows_today() {
    let today = NaiveDate::from_ymd_opt(2026, 12, 8).unwrap();
    assert_eq!(offset_of(today, 2026, 11), -1);
    assert_eq!(offset_of(today, 2026, 10), -2);
    let later = NaiveDate::from_ymd_opt(2027, 3, 15).unwrap();
    assert_eq!(offset_of(later, 2026, 11), -4);
    assert_eq!(offset_of(later, 2026, 10), -5);
    assert_eq!(offset_of(later, 2027, 3), 0);
}

#[test]
fn totals_and_exports_are_unchanged_by_the_migration() {
    let today = Local::now().date_naive();
    let scratch = Scratch::from_fixture();
    let before = Connection::open(&scratch.0).unwrap();
    // Today's report code reads record_legs (#1412), which 1.12.0 lacks. The table init_db adds is
    // empty, so creating it here changes no total; the comparison still isolates the sync install.
    before.execute_batch(RECORD_LEGS_DDL).unwrap();
    let report_before = report(&before, today);
    drop(before);

    for summary in &report_before[..4] {
        let total =
            summary["spendingSatang"].as_i64().unwrap() + summary["incomeSatang"].as_i64().unwrap();
        assert_ne!(total, 0, "a compared period holds money: {summary}");
    }
    let conn = init_db(&scratch.0).unwrap();
    assert_eq!(report(&conn, today), report_before);
}

/// Everything a screen or an export shows: the summary totals for the two fixture months, every
/// wallet balance, the backup and the CSV.
fn report(conn: &Connection, today: NaiveDate) -> Vec<serde_json::Value> {
    let mut out = Vec::new();
    for period in [offset_of(today, 2026, 11), offset_of(today, 2026, 10)] {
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
    // init_db creates record_legs since #1412; take it away to stand for a database without it.
    store::drop_triggers(&conn).unwrap();
    conn.execute_batch("DROP TABLE record_legs").unwrap();
    store::install(&conn).unwrap();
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

const RECORD_LEGS_DDL: &str = "CREATE TABLE IF NOT EXISTS record_legs (
    record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    kind TEXT NOT NULL,
    category_id TEXT,
    label TEXT,
    amount_satang INTEGER NOT NULL,
    PRIMARY KEY (record_id, position)
);";

fn spending_total(conn: &Connection, today: NaiveDate) -> i64 {
    let summary = crate::analytics::build_summary_payload(
        conn,
        offset_of(today, 2026, 11),
        "spending",
        None,
        true,
    )
    .unwrap();
    serde_json::to_value(summary).unwrap()["spendingSatang"]
        .as_i64()
        .unwrap()
}

#[test]
fn deleting_a_record_tombstones_it_and_hides_it_everywhere() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    conn.execute_batch(RECORD_LEGS_DDL).unwrap();
    store::install(&conn).unwrap();
    insert_record(&conn, "rec_a");
    insert_record(&conn, "rec_b");
    insert_record(&conn, "rec_pay");
    insert_tag(&conn, "tag_a", "Alpha");
    insert_tag(&conn, "tag_b", "Beta");
    conn.execute_batch(
        "INSERT INTO record_tags (record_id, tag_id) VALUES ('rec_a', 'tag_a'), ('rec_a', 'tag_b');
         INSERT INTO record_legs (record_id, position, kind, category_id, label, amount_satang) VALUES
            ('rec_a', 1, 'debit', NULL, 'food', 6000),
            ('rec_a', 2, 'debit', NULL, 'drink', 4000);
         INSERT INTO slips (id, record_id, content_sha256, parsed_at)
            VALUES ('slip_a', 'rec_a', 'sha-a', '2026-11-01T00:00:00Z');
         INSERT INTO slip_corrections (record_id, detected_bank, corrected_to, corrected_at)
            VALUES ('rec_a', 'scb', 'kbank', '2026-11-01T00:00:00Z');
         INSERT INTO record_claims (claim_key, record_id, amount_satang) VALUES ('stmt:1', 'rec_a', 10000);
         INSERT INTO people (id, name, created_at) VALUES ('person_a', 'Ann', '2026-11-01T00:00:00Z');
         INSERT INTO debts (id, record_id, person_id, kind, amount_satang, created_at)
            VALUES ('debt_a', 'rec_a', 'person_a', 'lent', 5000, '2026-11-01T00:00:00Z');
         INSERT INTO debt_payments (id, debt_id, record_id, amount_satang, created_at)
            VALUES ('dpay_a', 'debt_a', 'rec_pay', 5000, '2026-11-01T00:00:00Z');",
    )
    .unwrap();
    let today = Local::now().date_naive();
    let lines_before = crate::analytics::export_csv(&conn).unwrap().lines().count();
    let spending_before = spending_total(&conn, today);
    assert_ne!(
        spending_before, 0,
        "the November spending the delete changes is not zero"
    );
    let untouched = rows(&conn, "records")
        .into_iter()
        .filter(|r| r.contains("'rec_b'"))
        .collect::<Vec<_>>();

    crate::commands::delete_record_in_db(&conn, "rec_a").unwrap();

    assert!(
        rows(&conn, "records")
            .iter()
            .all(|r| !r.contains("'rec_a'"))
    );
    let in_range =
        crate::analytics::query_records_in_range(&conn, "2026-11-01", "2026-11-30", None).unwrap();
    assert!(in_range.iter().all(|r| r.id != "rec_a"));
    assert_eq!(
        crate::analytics::export_csv(&conn).unwrap().lines().count(),
        lines_before - 1
    );
    let backup = crate::commands::backup_payload(&conn).unwrap();
    assert!(
        backup["records"]
            .as_array()
            .unwrap()
            .iter()
            .all(|r| r["id"] != "rec_a")
    );
    assert_eq!(spending_total(&conn, today), spending_before - 10_000);

    let state = row_state(&conn, "records", "rec_a").unwrap().unwrap();
    assert!(state.deleted);
    let tombstone = state.tombstone.unwrap();
    for column in column_names(&conn, "records") {
        if column != "id" {
            assert!(
                tombstone.get(&column).is_some() || column == "record_id",
                "{column} is in the tombstone"
            );
        }
    }
    assert_eq!(tombstone["id"], "rec_a");
    let tags = tombstone["_tags"].as_array().unwrap();
    assert_eq!(
        tags.iter()
            .map(|t| t["tag_id"].as_str().unwrap())
            .collect::<Vec<_>>(),
        ["tag_a", "tag_b"]
    );
    assert_eq!(tombstone["_claims"].as_array().unwrap().len(), 1);
    let legs = tombstone["_legs"].as_array().unwrap();
    assert_eq!(
        legs.iter()
            .map(|l| l["label"].as_str().unwrap())
            .collect::<Vec<_>>(),
        ["food", "drink"]
    );

    assert!(
        row_state(&conn, "slips", "slip_a")
            .unwrap()
            .unwrap()
            .deleted
    );
    assert!(
        row_state(&conn, "slip_corrections", r#"rec_a"#)
            .unwrap()
            .unwrap()
            .deleted
    );
    assert!(
        row_state(&conn, "debts", "debt_a")
            .unwrap()
            .unwrap()
            .deleted
    );
    assert!(
        row_state(&conn, "debt_payments", "dpay_a")
            .unwrap()
            .unwrap()
            .deleted
    );

    assert!(
        !row_state(&conn, "records", "rec_b")
            .unwrap()
            .unwrap()
            .deleted
    );
    assert_eq!(
        rows(&conn, "records")
            .into_iter()
            .filter(|r| r.contains("'rec_b'"))
            .collect::<Vec<_>>(),
        untouched
    );
}

#[test]
fn deleting_a_category_tombstones_its_payee_rules_and_budgets() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    conn.execute_batch(
        "INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
            VALUES ('cat_x', 'X', 'เอ็กซ์', 'spending', 'star', '#000000', 0, 20, 0);
         INSERT INTO payee_rules (id, pattern, category_id, hit_count) VALUES ('pr_x', 'pattern x', 'cat_x', 1);
         INSERT INTO budgets (id, scope_type, scope_id, period_type, limit_satang, alert_threshold_pct, active)
            VALUES ('bud_x', 'category', 'cat_x', 'monthly', 10000, 80, 1);",
    )
    .unwrap();
    insert_record(&conn, "rec_c");
    conn.execute(
        "UPDATE records SET category_id = 'cat_x', category_confirmed = 1 WHERE id = 'rec_c'",
        [],
    )
    .unwrap();
    let base = row_state(&conn, "records", "rec_c")
        .unwrap()
        .unwrap()
        .base_hlc;

    crate::commands::delete_category_in_db(&conn, "cat_x").unwrap();

    assert!(
        rows(&conn, "categories")
            .iter()
            .all(|r| !r.contains("cat_x"))
    );
    let rule = row_state(&conn, "payee_rules", "pr_x").unwrap().unwrap();
    assert!(rule.deleted);
    assert_eq!(rule.tombstone.unwrap()["pattern"], "pattern x");
    let budget = row_state(&conn, "budgets", "bud_x").unwrap().unwrap();
    assert!(budget.deleted);
    assert_eq!(budget.tombstone.unwrap()["limit_satang"], 10_000);
    let record = row_state(&conn, "records", "rec_c").unwrap().unwrap();
    assert!(!record.deleted);
    assert!(record.field_clocks.contains_key("category_id"));
    assert!(record.field_clocks["category_confirmed"] > base);
    let category: Option<String> = conn
        .query_row(
            "SELECT category_id FROM records WHERE id = 'rec_c'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(category, None);
}

#[test]
fn deleting_a_holding_tombstones_its_checks() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    conn.execute_batch(
        "INSERT INTO holdings (id, account_id, asset_class, market, name, symbol, created_at)
            VALUES ('hold_a', 'cash', 'fund', NULL, 'Index fund', 'IDX', '2026-11-01T00:00:00Z');
         INSERT INTO holding_checks (id, holding_id, units, value_satang, cost_satang, local_date, set_at)
            VALUES ('hc_a', 'hold_a', '10', 100000, NULL, '2026-11-01', '2026-11-01T00:00:00Z');",
    )
    .unwrap();

    crate::holdings::remove_holding(&conn, "hold_a").unwrap();

    assert!(
        row_state(&conn, "holdings", "hold_a")
            .unwrap()
            .unwrap()
            .deleted
    );
    let check = row_state(&conn, "holding_checks", "hc_a").unwrap().unwrap();
    assert!(check.deleted);
    assert_eq!(check.tombstone.unwrap()["units"], "10");
}

fn floor_clock(conn: &Connection) -> String {
    conn.query_row(&format!("SELECT {FLOOR_CLOCK_SQL}"), [], |r| r.get(0))
        .unwrap()
}

fn record_input(id: Option<&str>, tag_ids: &[&str]) -> RecordInput {
    RecordInput {
        out_of_budget: false,
        id: id.map(str::to_string),
        kind: "spending".to_string(),
        amount_satang: 10_000,
        local_date: "2026-11-01".to_string(),
        local_time: None,
        account_id: Some("cash".to_string()),
        category_id: None,
        payee_raw: None,
        note: None,
        tag_ids: tag_ids.iter().map(|t| t.to_string()).collect(),
        recurring_frequency: None,
        pocket_id: None,
        to_account_id: None,
        to_pocket_id: None,
        to_holding_id: None,
        units: None,
        counts_as_income: true,
        debts: None,
        payback: None,
        legs: None,
    }
}

#[test]
fn a_fresh_install_seeds_carry_the_floor_clock_and_no_field_clocks() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    let floor = floor_clock(&conn);
    assert!(floor < clock_now(&conn));
    let wallets = crate::banks::ALL_BANKS.len()
        + 1
        + crate::invest_apps::ALL_INVEST_APPS.len()
        + crate::cards::ALL_CARD_ISSUERS.len();
    for (table, seeds) in [
        ("accounts", wallets),
        ("categories", 21),
        ("payee_rules", 32),
    ] {
        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sync_rows WHERE tbl = ?1",
                params![table],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(count, seeds as i64, "{table} seeds");
        let off_floor: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sync_rows WHERE tbl = ?1 AND base_hlc <> ?2",
                params![table, floor],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(off_floor, 0, "{table} seeds at the floor");
    }
    let field_clocks: i64 = conn
        .query_row("SELECT COUNT(*) FROM sync_field_clocks", [], |r| r.get(0))
        .unwrap();
    assert_eq!(field_clocks, 0);
}

#[test]
fn a_seed_the_person_deleted_is_never_seeded_again() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    conn.execute("DELETE FROM payee_rules WHERE id = 'seed_grab'", [])
        .unwrap();
    drop(conn);

    let conn = init_db(&scratch.0).unwrap();
    let live: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM payee_rules WHERE id = 'seed_grab'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(live, 0);
    let state = row_state(&conn, "payee_rules", "seed_grab")
        .unwrap()
        .unwrap();
    assert!(state.deleted);
    assert!(state.tombstone.is_some());
}

#[test]
fn a_seed_the_person_hid_keeps_its_real_clock_when_seeded_again() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    conn.execute("UPDATE accounts SET enabled = 0 WHERE id = 'cash'", [])
        .unwrap();
    drop(conn);

    let conn = init_db(&scratch.0).unwrap();
    let floor = floor_clock(&conn);
    let enabled = field_clock(&conn, "accounts", "cash", "enabled")
        .unwrap()
        .unwrap();
    assert!(enabled > floor);
    let value: i64 = conn
        .query_row("SELECT enabled FROM accounts WHERE id = 'cash'", [], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(value, 0);
}

#[test]
fn on_upgrade_an_untouched_seed_gets_the_floor_and_a_changed_one_keeps_its_tick() {
    let scratch = Scratch::from_fixture();
    let before = Connection::open(&scratch.0).unwrap();
    before
        .execute(
            "UPDATE categories SET name_en = 'Groceries' WHERE id = 'cat_food'",
            [],
        )
        .unwrap();
    drop(before);

    let conn = init_db(&scratch.0).unwrap();
    let floor = floor_clock(&conn);
    let changed = row_state(&conn, "categories", "cat_food").unwrap().unwrap();
    assert!(changed.base_hlc > floor);
    let untouched = row_state(&conn, "categories", "cat_transport")
        .unwrap()
        .unwrap();
    assert_eq!(untouched.base_hlc, floor);
    assert!(untouched.field_clocks.is_empty());
}

const RENT_RULE: &str = "INSERT INTO recurring_rules (id, kind, amount_satang, account_id, payee_raw,
    tag_ids, frequency, next_run_date, active, counts_as_income)
    VALUES ('rule_rent', 'spending', 500000, 'cash', 'Landlord', '[]', 'monthly', '2026-11-01', 1, 1)";

#[test]
fn a_recurring_posting_carries_the_floor_clock_and_an_edit_beats_it() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    conn.execute(RENT_RULE, []).unwrap();
    let due = NaiveDate::from_ymd_opt(2026, 11, 1).unwrap();
    assert_eq!(post_due_recurring(&conn, due).unwrap(), 1);

    let id = recurring_posting_id("rule_rent", due);
    let floor = floor_clock(&conn);
    let state = row_state(&conn, "records", &id).unwrap().unwrap();
    assert_eq!(state.base_hlc, floor);
    assert!(state.field_clocks.is_empty());

    conn.execute(
        "UPDATE records SET amount_satang = 600000 WHERE id = ?1",
        params![id],
    )
    .unwrap();
    let amount = field_clock(&conn, "records", &id, "amount_satang")
        .unwrap()
        .unwrap();
    assert!(amount > floor);
}

#[test]
fn a_recurring_posting_the_person_deleted_is_not_posted_again_and_the_rule_advances() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    conn.execute(RENT_RULE, []).unwrap();
    let due = NaiveDate::from_ymd_opt(2026, 11, 1).unwrap();
    assert_eq!(post_due_recurring(&conn, due).unwrap(), 1);
    let id = recurring_posting_id("rule_rent", due);
    conn.execute("DELETE FROM records WHERE id = ?1", params![id])
        .unwrap();
    conn.execute(
        "UPDATE recurring_rules SET next_run_date = '2026-11-01' WHERE id = 'rule_rent'",
        [],
    )
    .unwrap();

    assert_eq!(post_due_recurring(&conn, due).unwrap(), 0);
    let live: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM records WHERE id = ?1",
            params![id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(live, 0);
    let next: String = conn
        .query_row(
            "SELECT next_run_date FROM recurring_rules WHERE id = 'rule_rent'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(next, "2026-12-01");
}

#[test]
fn a_note_only_save_leaves_the_tags_clock_alone_and_a_tag_change_moves_it() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    insert_tag(&conn, "tag_a", "Alpha");
    insert_tag(&conn, "tag_b", "Beta");
    let saved = save_typed_record(&conn, &record_input(None, &["tag_a"])).unwrap();
    let id = saved.id;
    let tags = |conn: &Connection| field_clock(conn, "records", &id, "_tags").unwrap().unwrap();
    let first = tags(&conn);

    let mut note = record_input(Some(&id), &["tag_a"]);
    note.note = Some("lunch".to_string());
    save_typed_record(&conn, &note).unwrap();
    assert_eq!(tags(&conn), first);

    let added = save_typed_record(&conn, &record_input(Some(&id), &["tag_a", "tag_b"])).unwrap();
    assert_eq!(added.id, id);
    let after_add = tags(&conn);
    assert!(after_add > first);

    save_typed_record(&conn, &record_input(Some(&id), &["tag_b"])).unwrap();
    let after_remove = tags(&conn);
    assert!(after_remove > after_add);
    let kept: Vec<String> = conn
        .prepare("SELECT tag_id FROM record_tags WHERE record_id = ?1")
        .unwrap()
        .query_map(params![id], |r| r.get(0))
        .unwrap()
        .map(|r| r.unwrap())
        .collect();
    assert_eq!(kept, ["tag_b"]);
}

#[test]
fn restore_skips_a_child_whose_tag_was_deleted_since_and_keeps_the_rest() {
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
    conn.execute("DELETE FROM records WHERE id = 'rec_a'", [])
        .unwrap();
    conn.execute("DELETE FROM tags WHERE id = 'tag_a'", [])
        .unwrap();

    assert!(restore_row(&conn, "records", "rec_a").unwrap());
    let kept: Vec<String> = conn
        .prepare("SELECT tag_id FROM record_tags WHERE record_id = 'rec_a'")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(|r| r.unwrap())
        .collect();
    assert_eq!(kept, ["tag_b"]);
    assert!(
        !row_state(&conn, "records", "rec_a")
            .unwrap()
            .unwrap()
            .deleted
    );
}

#[test]
fn a_row_with_a_null_key_is_never_synced_and_blocks_no_write_or_start() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    let sync_before = rows(&conn, "sync_rows");
    conn.execute(
        "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES (NULL, 'Nameless', '#3b82f6', 0, 0)",
        [],
    )
    .unwrap();
    conn.execute(
        "UPDATE tags SET color = '#000000' WHERE name = 'Nameless'",
        [],
    )
    .unwrap();
    conn.execute("DELETE FROM tags WHERE name = 'Nameless'", [])
        .unwrap();
    assert_eq!(rows(&conn, "sync_rows"), sync_before);
    drop(conn);

    init_db(&scratch.0).expect("a start with a NULL-key row still runs");
}

#[test]
fn the_floor_clock_is_the_zero_clock_below_every_real_clock() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    let floor = floor_clock(&conn);
    insert_tag(&conn, "tag_a", "Alpha");
    let real = row_state(&conn, "tags", "tag_a").unwrap().unwrap().base_hlc;
    // The same on every phone (ADR 0023, decision 6), so the same seed on two phones merges to no change.
    assert_eq!(floor, "00000000000000000000000000000000");
    assert!(floor < real);
    assert_ne!(
        &real[16..],
        "0000000000000000",
        "a real clock carries this device's id"
    );
}

#[test]
fn an_install_that_wrote_the_old_floor_moves_it_to_the_zero_clock_once() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    let zero = floor_clock(&conn);
    let device: String = conn
        .query_row("SELECT device_id FROM sync_clock WHERE id = 1", [], |r| {
            r.get(0)
        })
        .unwrap();
    // The floor an install wrote before the zero clock: millisecond 0, counter 0 and this device's id.
    let old = format!("{}{device}", "0".repeat(16));
    let (tbl, key): (String, String) = conn
        .query_row(
            "SELECT tbl, row_id FROM sync_rows WHERE base_hlc = ?1 LIMIT 1",
            params![zero],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    conn.execute(
        "UPDATE sync_rows SET base_hlc = ?3 WHERE tbl = ?1 AND row_id = ?2",
        params![tbl, key, old],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO sync_field_clocks (tbl, row_id, field, hlc) VALUES (?1, ?2, 'name_en', ?3)",
        params![tbl, key, old],
    )
    .unwrap();
    super::store::move_old_floor(&conn).unwrap();
    assert_eq!(
        row_state(&conn, &tbl, &key).unwrap().unwrap().base_hlc,
        zero
    );
    let field: String = conn
        .query_row(
            "SELECT hlc FROM sync_field_clocks WHERE tbl = ?1 AND row_id = ?2 AND field = 'name_en'",
            params![tbl, key],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(field, zero);
    // The first start left no row at the old floor, and a second start changes nothing.
    let left_at_old: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_rows WHERE base_hlc = ?1",
            params![old],
            |r| r.get::<_, i64>(0),
        )
        .unwrap();
    assert_eq!(left_at_old, 0);
    super::store::move_old_floor(&conn).unwrap();
    assert_eq!(
        row_state(&conn, &tbl, &key).unwrap().unwrap().base_hlc,
        zero
    );
}

#[test]
fn init_db_moves_an_old_floor_when_the_database_opens() {
    let scratch = Scratch::new();
    let field_row: String;
    {
        let conn = init_db(&scratch.0).unwrap();
        // An install from before the zero clock: every row, and one field clock, carries this device's old floor.
        conn.execute_batch(&format!(
            "UPDATE sync_rows SET base_hlc = {old};
             INSERT INTO sync_field_clocks (tbl, row_id, field, hlc)
                 SELECT tbl, row_id, 'name_en', {old} FROM sync_rows WHERE tbl = 'accounts' LIMIT 1;",
            old = OLD_FLOOR_CLOCK_SQL
        ))
        .unwrap();
        field_row = conn
            .query_row(
                "SELECT row_id FROM sync_field_clocks WHERE tbl = 'accounts' AND field = 'name_en'",
                [],
                |r| r.get(0),
            )
            .unwrap();
    }
    // Opening the database again is what moves the floor.
    let conn = init_db(&scratch.0).unwrap();
    let zero = floor_clock(&conn);
    let old: String = conn
        .query_row(&format!("SELECT {OLD_FLOOR_CLOCK_SQL}"), [], |r| r.get(0))
        .unwrap();
    let left: i64 = conn
        .query_row(
            "SELECT (SELECT COUNT(*) FROM sync_rows WHERE base_hlc = ?1)
                  + (SELECT COUNT(*) FROM sync_field_clocks WHERE hlc = ?1)",
            params![old],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(left, 0, "no clock is left at this device's old floor");
    assert_eq!(
        row_state(&conn, "accounts", &field_row)
            .unwrap()
            .unwrap()
            .base_hlc,
        zero
    );
    let hlc: String = conn
        .query_row(
            "SELECT hlc FROM sync_field_clocks WHERE tbl = 'accounts' AND field = 'name_en' AND row_id = ?1",
            params![field_row],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(hlc, zero, "the field clock is the zero clock");
}

#[test]
fn set_floor_clears_the_field_clocks_and_writes_no_tick() {
    let scratch = Scratch::new();
    let conn = init_db(&scratch.0).unwrap();
    insert_tag(&conn, "tag_a", "Alpha");
    conn.execute("UPDATE tags SET color = '#000000' WHERE id = 'tag_a'", [])
        .unwrap();
    let before = clock_now(&conn);
    store::set_floor(&conn, "tags", "tag_a").unwrap();
    assert_eq!(clock_now(&conn), before);
    let state = row_state(&conn, "tags", "tag_a").unwrap().unwrap();
    assert_eq!(state.base_hlc, floor_clock(&conn));
    assert!(state.field_clocks.is_empty());
}
