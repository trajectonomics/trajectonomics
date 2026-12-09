//! Tests of the sync mapper (`sync-mapper.md`). Each database is `init_db(":memory:")`, so no test writes a
//! file. `empty()` purges the seeds that `init_db` writes, so an apply into it starts from nothing.

use std::path::{Path, PathBuf};

use chrono::{Local, NaiveDate};
use rusqlite::{Connection, OptionalExtension, params};

use super::account;
use super::amount::{AmountError, from_decimal, to_decimal};
use super::columns::{Clocks, timestamp_of};
use super::side;
use super::{
    ApplyReport, Field, Skipped, UNPUSHABLE_AMOUNT, UNPUSHABLE_KIND, adopt_extras, apply,
    list_records, read_record, retry_held,
};
use crate::db::{init_db, post_due_recurring, recurring_posting_id};
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::ledger::{AccountIndex, AccountInfo};
use crate::sync::core::ledger_account::validate_account;
use crate::sync::core::ledger_validate::validate_transaction;
use crate::sync::core::merge::{RecordState, values_of};
use crate::sync::store;
use crate::sync::tables::{CHILDREN, DEVICE_ONLY, SYNCED};

/// The refusal paths: a bad peer record, a bad local row or a database fault, each with the outcome it must have.
mod refusal_tests;

const NOW: u64 = 1_800_000_000_000;
const DEVICE: &str = "aaaaaaaaaaaaaaaa";

/// A clock at `ms`, counter `counter`, on device `DEVICE`.
fn clock(ms: u64, counter: u64) -> String {
    format!("{ms:012x}{counter:04x}{DEVICE}")
}

fn text(value: &str) -> JsonValue {
    JsonValue::Str(value.to_string())
}

fn fresh() -> Connection {
    init_db(Path::new(":memory:")).expect("init_db in memory")
}

/// A database with no rows and no sync state: `init_db`'s seeds are purged and the triggers made again.
fn empty() -> Connection {
    let conn = fresh();
    conn.execute_batch("PRAGMA foreign_keys = OFF").unwrap();
    store::drop_triggers(&conn).unwrap();
    for table in [
        "record_legs",
        "record_tags",
        "record_claims",
        "debt_payments",
        "debts",
        "slip_corrections",
        "slips",
        "records",
        "recurring_rules",
        "budgets",
        "payee_rules",
        "balance_anchors",
        "holding_checks",
        "holdings",
        "own_bank_accounts",
        "pockets",
        "tags",
        "categories",
        "accounts",
        "people",
    ] {
        conn.execute(&format!("DELETE FROM {table}"), []).unwrap();
    }
    conn.execute_batch(
        "DELETE FROM sync_rows; DELETE FROM sync_field_clocks; DELETE FROM sync_extra_fields;
         DELETE FROM sync_held_records; DELETE FROM sync_review;",
    )
    .unwrap();
    store::install(&conn).unwrap();
    conn.execute_batch("PRAGMA foreign_keys = ON").unwrap();
    conn
}

/// Rows of every kind a synced table holds, written as an OpenJot user would leave them.
const SAMPLE: &str = "
INSERT INTO accounts (id, name_en, name_th, kind, bank_code, color, uses_shared_album, enabled)
  VALUES ('bank_test', 'Test Bank', 'ธนาคารทดสอบ', 'bank', '999', '#111111', 1, 1);
INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
  VALUES ('cat_test', 'Test cat', 'หมวดทดสอบ', 'spending', 'x', '#222222', 0, 3, 0);
INSERT INTO pockets (id, account_id, name, sort_order, archived, created_at, icon, color)
  VALUES ('pocket_test', 'bank_test', 'Savings', 1, 0, '2026-01-01T00:00:00.000Z', 'piggy', '#333333');
INSERT INTO pockets (id, account_id, name, sort_order, archived, created_at, icon, color)
  VALUES ('pocket_two', 'bank_test', 'Second', 2, 0, '2026-01-01T00:00:00.000Z', 'star', '#444444');
INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_test', 'Trip', '#555555', 0, 0);
INSERT INTO records (id, kind, amount_satang, currency, local_date, local_time, account_id, category_id,
    payee_raw, payee_normalized, note, source, parse_status, is_reviewed, category_confirmed, created_at, updated_at)
  VALUES ('rec_spend', 'spending', 12000, 'THB', '2026-01-02', '12:30', 'bank_test', 'cat_test', 'Shop', 'shop',
    'lunch', 'manual', 'ok', 1, 1, '2026-01-02T05:30:00.000Z', '2026-01-02T05:30:00.000Z');
INSERT INTO records (id, kind, amount_satang, currency, local_date, account_id, category_id, note, source,
    parse_status, is_reviewed, created_at, updated_at)
  VALUES ('rec_income', 'income', 50000, 'THB', '2026-01-03', 'bank_test', 'cat_wages', 'pay', 'manual', 'ok', 1,
    '2026-01-03T01:00:00.000Z', '2026-01-03T01:00:00.000Z');
INSERT INTO record_tags (record_id, tag_id) VALUES ('rec_spend', 'tag_test');
INSERT INTO record_claims (claim_key, record_id, amount_satang) VALUES ('stmt-1', 'rec_spend', 500);
INSERT INTO recurring_rules (id, kind, amount_satang, category_id, account_id, note, payee_raw, tag_ids,
    frequency, day_of_month, next_run_date, active)
  VALUES ('rule_test', 'spending', 5000, 'cat_test', 'bank_test', 'rent', 'Landlord', '[\"tag_test\"]',
    'monthly', 1, '2026-02-01', 1);
INSERT INTO budgets (id, scope_type, scope_id, period_type, limit_satang, alert_threshold_pct, active)
  VALUES ('budget_test', 'category', 'cat_test', 'monthly', 100000, 80, 1);
INSERT INTO payee_rules (id, pattern, category_id, kind_override, hit_count)
  VALUES ('rule_payee', 'coffee', 'cat_test', NULL, 2);
INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at, kept)
  VALUES ('anchor_test', 'bank_test', NULL, 500000, '2026-01-01', '2026-01-01T00:00:00.000Z', 0);
INSERT INTO holdings (id, account_id, asset_class, market, name, symbol, created_at)
  VALUES ('holding_test', 'bank_test', 'fund', NULL, 'Index fund', 'IDX', '2026-01-01T00:00:00.000Z');
INSERT INTO holding_checks (id, holding_id, units, value_satang, cost_satang, local_date, set_at)
  VALUES ('hcheck_test', 'holding_test', '10', 100000, NULL, '2026-01-01', '2026-01-01T00:00:00.000Z');
INSERT INTO people (id, name, contact_key, phone, note, photo_path, archived, created_at)
  VALUES ('person_test', 'Alice', 'contact-1', NULL, NULL, '/photos/a.jpg', 0, '2026-01-01T00:00:00.000Z');
INSERT INTO debts (id, record_id, person_id, kind, amount_satang, forgiven_at, photo_path, created_at)
  VALUES ('debt_test', 'rec_spend', 'person_test', 'lent', 5000, NULL, NULL, '2026-01-02T05:30:00.000Z');
INSERT INTO debt_payments (id, debt_id, record_id, amount_satang, created_at)
  VALUES ('dpay_test', 'debt_test', 'rec_income', 1000, '2026-01-03T01:00:00.000Z');
INSERT INTO slips (id, record_id, media_store_id, content_sha256, sending_bank, trans_ref, qr_raw, ocr_text,
    image_path, album_name, detected_bank, parsed_at)
  VALUES ('slip_test', 'rec_spend', 'media-1', 'sha-1', 'kbank', 'ref-1', NULL, NULL, '/img/1.jpg', NULL,
    'kbank', '2026-01-02T05:31:00.000Z');
INSERT INTO slip_corrections (record_id, detected_bank, corrected_to, corrected_at)
  VALUES ('rec_income', 'kbank', 'scb', '2026-01-03T01:05:00.000Z');
INSERT INTO own_bank_accounts (account_id, last4, pocket_id, seen_count, first_seen_at, taught_by_hand)
  VALUES ('bank_test', '4321', NULL, 1, '2026-01-01T00:00:00.000Z', 0);
";

/// A database holding `SAMPLE`: every synced table has at least one row.
fn sample() -> Connection {
    let conn = fresh();
    conn.execute_batch(SAMPLE).expect("sample rows");
    conn
}

fn count(conn: &Connection, table: &str) -> i64 {
    conn.query_row(&format!("SELECT COUNT(*) FROM \"{table}\""), [], |r| {
        r.get(0)
    })
    .unwrap()
}

/// The held records of `conn` as `type id reason`, for an assertion message.
fn held_reasons(conn: &Connection) -> Vec<String> {
    let mut stmt = conn
        .prepare("SELECT record_type, record_id, reason FROM sync_held_records ORDER BY 1, 2")
        .unwrap();
    let rows = stmt
        .query_map([], |r| {
            Ok(format!(
                "{} {} {}",
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?
            ))
        })
        .unwrap();
    rows.map(Result::unwrap).collect()
}

fn apply_to(conn: &mut Connection, records: &[RecordState]) -> ApplyReport {
    let tx = conn.transaction().unwrap();
    let report = apply(&tx, records, NOW).expect("apply");
    tx.commit().unwrap();
    report
}

/// The records `list_records` sends. Its skipped rows are checked where a test names them.
fn listed_records(conn: &Connection) -> Result<Vec<RecordState>, String> {
    list_records(conn).map(|listed| listed.records)
}

/// The records with each cascaded tombstone's `deleted` clock set to a constant. A cascade keeps the tick its own
/// delete made on this phone (`sync-mapper.md`, "Deletes"), so those clocks differ from A's by design.
fn masked(records: Vec<RecordState>) -> Vec<RecordState> {
    records
        .into_iter()
        .map(|mut record| {
            if matches!(record.id.as_str(), "debt_test" | "dpay_test" | "slip_test") {
                if let Some((value, _)) = record.fields.get("deleted").cloned() {
                    record
                        .fields
                        .insert("deleted".to_string(), (value, "cascade".to_string()));
                }
            }
            record
        })
        .collect()
}

fn sorted(mut records: Vec<RecordState>) -> Vec<RecordState> {
    records.sort_by(|a, b| (&a.record_type, &a.id).cmp(&(&b.record_type, &b.id)));
    records
}

fn one(records: &[RecordState], record_type: &str, id: &str) -> RecordState {
    records
        .iter()
        .find(|r| r.record_type == record_type && r.id == id)
        .unwrap_or_else(|| panic!("no {record_type} {id} in the list"))
        .clone()
}

fn field<'a>(record: &'a RecordState, name: &str) -> &'a (JsonValue, String) {
    record
        .fields
        .get(name)
        .unwrap_or_else(|| panic!("{} {} has no field {name}", record.record_type, record.id))
}

fn state(conn: &Connection, record_type: &str, id: &str) -> RecordState {
    read_record(conn, record_type, id)
        .unwrap()
        .unwrap_or_else(|| panic!("no {record_type} {id} in the database"))
}

/// The database's row text for each table, minus the device-local columns (which never travel).
fn rows_of(conn: &Connection, table: &str) -> Vec<String> {
    let synced = SYNCED.iter().find(|s| s.table == table).unwrap();
    let columns: Vec<String> = super::columns::columns_of(conn, table)
        .unwrap()
        .into_iter()
        .map(|c| c.name)
        .filter(|name| !synced.device_local.contains(&name.as_str()))
        .collect();
    let names: Vec<String> = columns.iter().map(|c| format!("quote(\"{c}\")")).collect();
    let mut stmt = conn
        .prepare(&format!(
            "SELECT {} FROM \"{table}\" ORDER BY 1",
            names.join(" || '|' || ")
        ))
        .unwrap();
    stmt.query_map([], |r| r.get::<_, String>(0))
        .unwrap()
        .map(|row| row.unwrap())
        .collect()
}

fn account_index_of(records: &[RecordState]) -> AccountIndex {
    let mut index = AccountIndex::new();
    for record in records.iter().filter(|r| r.record_type == "ledger.account") {
        let text_of = |name: &str| match record.fields.get(name) {
            Some((JsonValue::Str(value), _)) => Some(value.clone()),
            _ => None,
        };
        index.insert(
            record.id.clone(),
            AccountInfo {
                account_type: text_of("type"),
                currency: text_of("currency"),
                kind: text_of("kind"),
            },
        );
    }
    index
}

/// Every record of a type, with its values, checked by a validator.
/// A transaction's sync record with its clocks, for the tests that build an incoming version by hand.
fn with_field(record: &RecordState, name: &str, value: JsonValue, at: &str) -> RecordState {
    let mut edited = record.clone();
    edited
        .fields
        .insert(name.to_string(), (value, at.to_string()));
    edited
}

fn legs_of(record: &RecordState) -> JsonValue {
    field(record, "legs").0.clone()
}

fn assert_valid_transaction(record: &RecordState, accounts: &AccountIndex) {
    let values = values_of(record).unwrap();
    assert_eq!(
        validate_transaction(&values, Some(accounts)).unwrap(),
        Ok(()),
        "{} is not a valid transaction",
        record.id
    );
}

// ---------------------------------------------------------------------------------------------------------
// 1. Round trip of every table in the registry.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn every_synced_table_round_trips_through_an_empty_database() {
    let a = sample();
    let records = listed_records(&a).unwrap();
    let mut b = empty();
    let report = apply_to(&mut b, &records);
    assert_eq!(report.held, 0, "nothing is held: {:?}", held_reasons(&b));
    let mut tables = Vec::new();
    for synced in SYNCED {
        tables.push(synced.table);
        assert!(
            count(&a, synced.table) >= 1,
            "{} has no sample row",
            synced.table
        );
        assert_eq!(
            rows_of(&a, synced.table),
            rows_of(&b, synced.table),
            "the rows of {} differ",
            synced.table
        );
    }
    assert_eq!(sorted(listed_records(&b).unwrap()), sorted(records));
    println!("round trip iterated the registry: {}", tables.join(", "));
    let review: i64 = b
        .query_row("SELECT COUNT(*) FROM sync_review", [], |r| r.get(0))
        .unwrap();
    assert_eq!(review, 0, "no record is flagged");
}

// ---------------------------------------------------------------------------------------------------------
// 2. Tombstones.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn a_tombstone_round_trips_and_restores() {
    let a = sample();
    let before = listed_records(&a).unwrap();
    let mut b = empty();
    apply_to(&mut b, &before);
    assert_eq!(
        sorted(listed_records(&b).unwrap()),
        sorted(before.clone()),
        "the first apply writes A's rows and clocks"
    );
    a.execute("DELETE FROM records WHERE id = 'rec_spend'", [])
        .unwrap();
    let after = listed_records(&a).unwrap();
    let deleted = one(&after, "ledger.transaction", "rec_spend");
    assert_eq!(field(&deleted, "deleted").0, JsonValue::Bool(true));
    apply_to(&mut b, &after);
    assert_eq!(count(&b, "records"), 1, "rec_spend is gone from B");
    assert_eq!(
        sorted(masked(listed_records(&b).unwrap())),
        sorted(masked(after.clone()))
    );
    assert!(
        super::columns::tombstone_json(&b, "records", "rec_spend")
            .unwrap()
            .is_some(),
        "B keeps a tombstone"
    );
    assert!(
        store::restore_row(&b, "records", "rec_spend").unwrap(),
        "restore_row brings it back"
    );
    assert_eq!(count(&b, "record_tags"), 1, "its tag comes back");
    assert_eq!(count(&b, "record_claims"), 1, "its claim comes back");
    assert_eq!(count(&b, "record_legs"), 0);
}

// ---------------------------------------------------------------------------------------------------------
// 3. Transaction shapes: each emitted record passes core's transaction validation with its accounts.
// ---------------------------------------------------------------------------------------------------------

fn add_shapes(conn: &Connection) {
    conn.execute_batch(
        "INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, note, created_at, updated_at)
           VALUES ('shape_income', 'income', 80000, '2026-01-04', 'bank_test', 'cat_wages', NULL, 'x', 'x');
         INSERT INTO records (id, kind, amount_satang, local_date, account_id, to_account_id, created_at, updated_at)
           VALUES ('shape_transfer', 'transfer', 3000, '2026-01-04', 'bank_test', 'cash', 'x', 'x');
         INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('shape_card', 'spending', 7000, '2026-01-05', 'card_ktc', 'cat_test', 'x', 'x');
         INSERT INTO records (id, kind, amount_satang, local_date, account_id, to_account_id, created_at, updated_at)
           VALUES ('shape_card_payment', 'transfer', 9000, '2026-01-05', NULL, 'card_ktc', 'x', 'x');
         INSERT INTO records (id, kind, amount_satang, local_date, account_id, to_account_id, to_holding_id, units, created_at, updated_at)
           VALUES ('shape_buy', 'transfer', 4000, '2026-01-06', 'bank_test', 'bank_test', 'holding_test', '2.5', 'x', 'x');
         INSERT INTO records (id, kind, amount_satang, local_date, account_id, pocket_id, to_account_id, to_pocket_id, created_at, updated_at)
           VALUES ('shape_pockets', 'transfer', 1000, '2026-01-06', 'bank_test', 'pocket_test', 'bank_test', 'pocket_two', 'x', 'x');
         INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('shape_uncategorised', 'spending', 2500, '2026-01-07', 'bank_test', NULL, 'x', 'x');
         INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('shape_salary', 'income', 100000, '2026-01-08', 'bank_test', 'cat_salary', 'x', 'x');
         INSERT INTO record_legs (record_id, position, kind, category_id, label, amount_satang)
           VALUES ('shape_salary', 0, 'tax-withheld', NULL, NULL, 5000),
                  ('shape_salary', 1, 'other-deduction', NULL, 'Gym', 750);
         INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('shape_split', 'spending', 10000, '2026-01-09', 'bank_test', 'cat_food', 'x', 'x');
         INSERT INTO record_legs (record_id, position, kind, category_id, label, amount_satang)
           VALUES ('shape_split', 0, 'category', 'cat_transport', NULL, 3000),
                  ('shape_split', 1, 'category', 'cat_shopping', NULL, 2000);
         INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('shape_income_split', 'income', 9000, '2026-01-09', 'bank_test', 'cat_wages', 'x', 'x');
         INSERT INTO record_legs (record_id, position, kind, category_id, label, amount_satang)
           VALUES ('shape_income_split', 0, 'category', 'cat_gifts_in', NULL, -2000);",
    )
    .expect("transaction shapes");
}

#[test]
fn each_transaction_shape_is_valid_with_its_accounts() {
    let conn = sample();
    add_shapes(&conn);
    // card_ktc is one of the seeded accounts, so the card shapes' legs have an account.
    let records = listed_records(&conn).unwrap();
    let accounts = account_index_of(&records);
    for id in [
        "shape_income",
        "shape_transfer",
        "shape_card",
        "shape_card_payment",
        "shape_buy",
        "shape_pockets",
        "shape_uncategorised",
        "shape_salary",
        "shape_split",
        "shape_income_split",
    ] {
        let record = one(&records, "ledger.transaction", id);
        assert_valid_transaction(&record, &accounts);
    }
    // The shapes also survive a round trip.
    let mut b = empty();
    apply_to(&mut b, &records);
    assert_eq!(sorted(listed_records(&b).unwrap()), sorted(records));
}

// ---------------------------------------------------------------------------------------------------------
// 4. Accounts: every emitted account passes core's account validation, the virtual ones included.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn every_emitted_account_is_valid_including_the_virtual_ones() {
    let conn = sample();
    let records = listed_records(&conn).unwrap();
    let mut checked = 0;
    for record in records.iter().filter(|r| r.record_type == "ledger.account") {
        let values = values_of(record).unwrap();
        assert_eq!(
            validate_account(&values),
            Ok(()),
            "{} is invalid",
            record.id
        );
        checked += 1;
    }
    for id in [
        account::NO_WALLET,
        account::NO_SPENDING,
        account::NO_INCOME,
        "openjot-deduction-tax-withheld",
        "openjot-deduction-social-security",
        "openjot-deduction-provident-fund",
        "openjot-deduction-other-deduction",
    ] {
        assert!(records.iter().any(|r| r.id == id), "{id} is emitted");
    }
    assert!(
        checked > 100,
        "the seeds and the sample were checked: {checked}"
    );
}

// ---------------------------------------------------------------------------------------------------------
// 5. Unknown fields are kept with their clocks and sent back unchanged.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn unknown_fields_and_unmapped_records_are_sent_back_unchanged() {
    let a = sample();
    let records = listed_records(&a).unwrap();
    let spend = one(&records, "ledger.transaction", "rec_spend");

    // An extra key on a leg, carried by a newer legs field.
    let mut legs = legs_of(&spend);
    if let JsonValue::Array(items) = &mut legs {
        if let JsonValue::Object(members) = &mut items[0] {
            members.push(("x-future".to_string(), text("kept")));
        }
    }
    let newer = with_field(&spend, "legs", legs.clone(), &clock(9_000_000_000_000, 1));
    // A field called __proto__, and a record of a type the mapper does not map.
    let proto = with_field(
        &newer,
        "__proto__",
        text("plain data"),
        &clock(9_000_000_000_000, 2),
    );
    let entity = RecordState {
        record_type: "ledger.entity".to_string(),
        id: "entity-1".to_string(),
        fields: [
            (
                "name".to_string(),
                (text("Household"), clock(9_000_000_000_000, 3)),
            ),
            (
                "deleted".to_string(),
                (JsonValue::Bool(false), clock(9_000_000_000_000, 3)),
            ),
        ]
        .into_iter()
        .collect(),
    };

    let mut b = empty();
    apply_to(&mut b, &records);
    let report = apply_to(&mut b, &[proto.clone(), entity.clone()]);
    assert_eq!(
        report.held, 1,
        "the entity is held as unmapped; the transaction is written"
    );
    let back = listed_records(&b).unwrap();
    assert_eq!(
        legs_of(&one(&back, "ledger.transaction", "rec_spend")),
        legs,
        "the extra leg key survives"
    );
    assert_eq!(
        field(&one(&back, "ledger.transaction", "rec_spend"), "__proto__").0,
        text("plain data")
    );
    let held = side::held_records(&b).unwrap();
    assert_eq!(held.len(), 1, "only the entity is held");
    assert_eq!(held[0].state, entity, "the unmapped record is kept whole");
}

// ---------------------------------------------------------------------------------------------------------
// 6. adopt_extras moves a stored openjot.<column> into a column an upgrade added.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn adopt_extras_moves_a_stored_value_into_the_new_column() {
    let mut conn = sample();
    conn.execute(
        "INSERT INTO sync_extra_fields (record_type, record_id, field, value, hlc)
         VALUES ('ledger.transaction', 'rec_spend', 'openjot.reviewer_note', '\"checked\"', ?1)",
        params![clock(9_000_000_000_000, 4)],
    )
    .unwrap();
    conn.execute_batch("ALTER TABLE records ADD COLUMN reviewer_note TEXT")
        .unwrap();
    store::install(&conn).unwrap();
    let tx = conn.transaction().unwrap();
    assert_eq!(adopt_extras(&tx).unwrap(), 1, "one value moves");
    tx.commit().unwrap();
    let value: Option<String> = conn
        .query_row(
            "SELECT reviewer_note FROM records WHERE id = 'rec_spend'",
            [],
            |r| r.get(0),
        )
        .optional()
        .unwrap()
        .flatten();
    assert_eq!(value.as_deref(), Some("checked"));
    let left: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_extra_fields WHERE field = 'openjot.reviewer_note'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(left, 0, "the extra field is gone");
    let clock_of: String = conn
        .query_row(
            "SELECT hlc FROM sync_field_clocks WHERE tbl = 'records' AND row_id = 'rec_spend' AND field = 'reviewer_note'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(
        clock_of,
        clock(9_000_000_000_000, 4),
        "the value keeps its clock"
    );
    let read = state(&conn, "ledger.transaction", "rec_spend");
    assert_eq!(field(&read, "openjot.reviewer_note").0, text("checked"));
}

// ---------------------------------------------------------------------------------------------------------
// 7. Device-local columns never appear in any record, live or deleted, and apply never overwrites them.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn device_local_columns_never_appear_and_apply_never_overwrites_them() {
    let a = sample();
    a.execute("DELETE FROM slips WHERE id = 'slip_test'", [])
        .unwrap();
    let records = listed_records(&a).unwrap();
    let local_names: Vec<&str> = DEVICE_ONLY
        .iter()
        .map(|d| d.table)
        .chain(SYNCED.iter().flat_map(|s| s.device_local.iter().copied()))
        .collect();
    for record in &records {
        for name in record.fields.keys() {
            if let Some(column) = name.strip_prefix("openjot.") {
                assert!(
                    !SYNCED
                        .iter()
                        .any(|s| s.device_local.contains(&column)
                            && s.record_type == record.record_type),
                    "{} {} carries the device-local column {column}",
                    record.record_type,
                    record.id
                );
            }
        }
    }
    assert!(local_names.contains(&"uses_shared_album"));
    // The deleted slip's tombstone holds image_path on A, but no record shows it.
    let slip = one(&records, "openjot.slip", "slip_test");
    assert!(!slip.fields.contains_key("openjot.image_path"));
    assert!(!slip.fields.contains_key("openjot.media_store_id"));

    // B holds its own photo for the person; an incoming person that names one does not overwrite it.
    let mut b = empty();
    apply_to(&mut b, &records);
    b.execute(
        "UPDATE people SET photo_path = '/local/b.jpg' WHERE id = 'person_test'",
        [],
    )
    .unwrap();
    let person = one(&records, "openjot.person", "person_test");
    let edited = with_field(
        &person,
        "openjot.photo_path",
        text("/incoming.jpg"),
        &clock(9_000_000_000_000, 5),
    );
    apply_to(&mut b, &[edited]);
    let kept: String = b
        .query_row(
            "SELECT photo_path FROM people WHERE id = 'person_test'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(kept, "/local/b.jpg", "the device keeps its photo");
    assert!(
        !state(&b, "openjot.person", "person_test")
            .fields
            .contains_key("openjot.photo_path")
    );
}

// ---------------------------------------------------------------------------------------------------------
// 8. Amounts round-trip with the currency's digits, and the refusals hold.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn amounts_use_the_currency_digits_and_refuse_what_the_core_refuses() {
    assert_eq!(to_decimal(12_000, "THB").unwrap(), "120.00");
    assert_eq!(to_decimal(-12_005, "THB").unwrap(), "-120.05");
    assert_eq!(to_decimal(120, "JPY").unwrap(), "120");
    assert_eq!(to_decimal(1_234, "BHD").unwrap(), "1.234");
    let max = 9_007_199_254_740_991_i64;
    assert_eq!(to_decimal(max, "THB").unwrap(), "90071992547409.91");
    assert_eq!(to_decimal(-max, "THB").unwrap(), "-90071992547409.91");
    assert_eq!(from_decimal("-90071992547409.91", "THB").unwrap(), -max);
    assert_eq!(to_decimal(max + 1, "THB"), Err(AmountError::OutOfRange));
    assert_eq!(
        from_decimal("90071992547409.92", "THB"),
        Err(AmountError::Malformed)
    );
    assert_eq!(from_decimal("-0.00", "THB"), Err(AmountError::Malformed));
    assert_eq!(from_decimal("120.5", "THB"), Err(AmountError::Malformed));
}

#[test]
fn a_record_with_a_currency_round_trips_with_its_digits() {
    let a = sample();
    a.execute_batch(
        "INSERT INTO records (id, kind, amount_satang, currency, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('rec_yen', 'spending', 120, 'JPY', '2026-01-10', 'bank_test', 'cat_test', 'x', 'x');
         INSERT INTO records (id, kind, amount_satang, currency, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('rec_dinar', 'spending', 1234, 'BHD', '2026-01-10', 'bank_test', 'cat_test', 'x', 'x');",
    )
    .unwrap();
    let records = listed_records(&a).unwrap();
    let yen = one(&records, "ledger.transaction", "rec_yen");
    let dinar = one(&records, "ledger.transaction", "rec_dinar");
    let JsonValue::Array(yen_legs) = legs_of(&yen) else {
        panic!("legs is a list")
    };
    assert_eq!(
        yen_legs[0].get("amount"),
        Some(&text("-120")),
        "JPY has no minor digits"
    );
    let JsonValue::Array(dinar_legs) = legs_of(&dinar) else {
        panic!("legs is a list")
    };
    assert_eq!(
        dinar_legs[0].get("amount"),
        Some(&text("-1.234")),
        "BHD has three minor digits"
    );
    let mut b = empty();
    let report = apply_to(&mut b, &records);
    // A currency other than THB is held whole, not written (sync-mapper.md, "Legs"), so an upgrade can pick it up.
    assert_eq!(
        report.held,
        2,
        "the JPY and BHD records are held: {:?}",
        held_reasons(&b)
    );
    assert_eq!(
        count(&b, "records"),
        2,
        "only the two sample records are written"
    );
    let held: Vec<RecordState> = side::held_records(&b)
        .unwrap()
        .into_iter()
        .map(|h| h.state)
        .collect();
    assert_eq!(
        sorted(held),
        sorted(vec![yen, dinar]),
        "each held state is the record as pulled"
    );
    let tx = b.transaction().unwrap();
    let retried = retry_held(&tx, NOW).unwrap();
    tx.commit().unwrap();
    assert_eq!(
        retried.held, 2,
        "the currency is still not THB, so both stay held"
    );
}

#[test]
fn a_row_whose_legs_cannot_be_written_is_skipped_with_its_reason() {
    let a = sample();
    a.execute_batch(
        "INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('rec_huge', 'spending', 9007199254740992, '2026-01-10', 'bank_test', 'cat_test', 'x', 'x');
         INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('rec_odd', 'refund', 500, '2026-01-10', 'bank_test', 'cat_test', 'x', 'x');",
    )
    .unwrap();
    let listed = list_records(&a).unwrap();
    let mut skipped = listed.skipped.clone();
    skipped.sort_by(|x, y| x.id.cmp(&y.id));
    assert_eq!(
        skipped,
        vec![
            Skipped {
                table: "records",
                id: "rec_huge".to_string(),
                reason: UNPUSHABLE_AMOUNT,
            },
            Skipped {
                table: "records",
                id: "rec_odd".to_string(),
                reason: UNPUSHABLE_KIND,
            },
        ],
        "each row names its reason"
    );
    assert!(
        !listed
            .records
            .iter()
            .any(|r| r.id == "rec_huge" || r.id == "rec_odd"),
        "neither row is pushed"
    );
    assert!(
        listed.records.iter().any(|r| r.id == "rec_spend"),
        "the other records are listed"
    );
}

// ---------------------------------------------------------------------------------------------------------
// 9. Derived clocks.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn legs_takes_the_largest_of_its_sources_and_a_note_leaves_it_alone() {
    let a = sample();
    let legs_clock = |conn: &Connection| {
        state(conn, "ledger.transaction", "rec_spend").fields["legs"]
            .1
            .clone()
    };
    let before = legs_clock(&a);
    let memo_before = field(&state(&a, "ledger.transaction", "rec_spend"), "memo")
        .1
        .clone();
    a.execute(
        "UPDATE records SET note = 'dinner' WHERE id = 'rec_spend'",
        [],
    )
    .unwrap();
    let after = state(&a, "ledger.transaction", "rec_spend");
    assert_eq!(
        legs_clock(&a),
        before,
        "a note edit leaves the legs clock alone"
    );
    assert!(
        field(&after, "memo").1 > memo_before,
        "the memo clock moved"
    );
    // A child edit alone (a part on the record) stamps _legs, so the legs clock moves.
    a.execute(
        "INSERT INTO record_legs (record_id, position, kind, category_id, label, amount_satang)
         VALUES ('rec_spend', 0, 'category', 'cat_food', NULL, 1000)",
        [],
    )
    .unwrap();
    let moved = legs_clock(&a);
    assert!(moved > before, "a _legs-only edit moves the legs clock");
    let clocks = Clocks::read(&a, "records", "rec_spend").unwrap();
    assert_eq!(clocks.of("_legs"), moved, "the _legs field carries it");
}

// ---------------------------------------------------------------------------------------------------------
// 10. Merge of two databases: one whole legs field from the newer side, no flag.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn two_phones_edits_to_one_transaction_merge_into_one_whole_legs_field() {
    let a0 = sample();
    let shared = listed_records(&a0).unwrap();
    let mut a = sample();
    let mut b = empty();
    apply_to(&mut b, &shared);
    // Phone A edits the amount; phone B moves the wallet.
    a.execute(
        "UPDATE records SET amount_satang = 15000 WHERE id = 'rec_spend'",
        [],
    )
    .unwrap();
    b.execute(
        "UPDATE records SET account_id = 'cash' WHERE id = 'rec_spend'",
        [],
    )
    .unwrap();
    let a_rec = one(
        &listed_records(&a).unwrap(),
        "ledger.transaction",
        "rec_spend",
    );
    let b_rec = one(
        &listed_records(&b).unwrap(),
        "ledger.transaction",
        "rec_spend",
    );
    let newer = if a_rec.fields["legs"].1 > b_rec.fields["legs"].1 {
        &a_rec
    } else {
        &b_rec
    };
    let expected_legs = legs_of(newer);

    let a_all = listed_records(&a).unwrap();
    let b_all = listed_records(&b).unwrap();
    let report_a = apply_to(&mut a, &b_all);
    let report_b = apply_to(&mut b, &a_all);
    assert_eq!((report_a.held, report_b.held), (0, 0));
    let merged_a = one(
        &listed_records(&a).unwrap(),
        "ledger.transaction",
        "rec_spend",
    );
    let merged_b = one(
        &listed_records(&b).unwrap(),
        "ledger.transaction",
        "rec_spend",
    );
    assert_eq!(
        legs_of(&merged_a),
        expected_legs,
        "A holds the newer legs whole"
    );
    assert_eq!(
        legs_of(&merged_b),
        expected_legs,
        "B holds the newer legs whole"
    );
    assert_eq!(
        merged_a, merged_b,
        "equal once each applied the other's record"
    );
    let flags: i64 = a
        .query_row("SELECT COUNT(*) FROM sync_review", [], |r| r.get(0))
        .unwrap();
    assert_eq!(flags, 0, "no conflict flag");
}

// ---------------------------------------------------------------------------------------------------------
// 11. Foreign edits: a newer legs rewrites the columns; a newer name renames both Languages.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn a_newer_legs_field_alone_rewrites_the_columns() {
    let a = sample();
    let records = listed_records(&a).unwrap();
    let mut b = empty();
    apply_to(&mut b, &records);
    let spend = one(&records, "ledger.transaction", "rec_spend");
    let mut moved = legs_of(&spend);
    if let JsonValue::Array(items) = &mut moved {
        for item in items.iter_mut() {
            if let JsonValue::Object(members) = item {
                for (key, value) in members.iter_mut() {
                    if key == "account" && *value == text("bank_test") {
                        *value = text("cash");
                    }
                }
            }
        }
    }
    let foreign = with_field(&spend, "legs", moved.clone(), &clock(9_000_000_000_000, 6));
    apply_to(&mut b, &[foreign]);
    let account: String = b
        .query_row(
            "SELECT account_id FROM records WHERE id = 'rec_spend'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(account, "cash", "the wallet column follows the newer legs");
    assert_eq!(
        legs_of(&state(&b, "ledger.transaction", "rec_spend")),
        moved
    );
}

#[test]
fn a_newer_name_alone_renames_both_languages() {
    let a = sample();
    let records = listed_records(&a).unwrap();
    let mut b = empty();
    apply_to(&mut b, &records);
    let bank = one(&records, "ledger.account", "bank_test");
    let renamed = with_field(
        &bank,
        "name",
        text("Renamed Bank"),
        &clock(9_000_000_000_000, 7),
    );
    apply_to(&mut b, &[renamed]);
    let names: (String, String) = b
        .query_row(
            "SELECT name_en, name_th FROM accounts WHERE id = 'bank_test'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(
        names,
        ("Renamed Bank".to_string(), "Renamed Bank".to_string())
    );
}

// ---------------------------------------------------------------------------------------------------------
// 12. No local ticks: exactly the merged clocks; applying twice is a no-op; a later edit beats the clock.
// ---------------------------------------------------------------------------------------------------------

fn sync_state(conn: &Connection) -> Vec<String> {
    let mut out = Vec::new();
    for sql in [
        "SELECT tbl || '|' || row_id || '|' || base_hlc || '|' || deleted || '|' || IFNULL(deleted_hlc, '') FROM sync_rows ORDER BY tbl, row_id",
        "SELECT tbl || '|' || row_id || '|' || field || '|' || hlc FROM sync_field_clocks ORDER BY tbl, row_id, field",
        "SELECT device_id || '|' || ms || '|' || counter FROM sync_clock",
    ] {
        let mut stmt = conn.prepare(sql).unwrap();
        out.extend(
            stmt.query_map([], |r| r.get::<_, String>(0))
                .unwrap()
                .map(|r| r.unwrap()),
        );
    }
    out
}

#[test]
fn apply_leaves_the_merged_clocks_and_a_second_apply_changes_nothing() {
    let a = sample();
    let records = listed_records(&a).unwrap();
    let mut b = empty();
    apply_to(&mut b, &records);
    let once = sync_state(&b);
    let report = apply_to(&mut b, &records);
    assert_eq!(
        sync_state(&b),
        once,
        "a second apply writes no clock, row or flag"
    );
    assert_eq!(report.written, 0, "nothing is written twice: {report:?}");
    assert_eq!(sorted(listed_records(&b).unwrap()), sorted(records.clone()));

    // A later local edit beats the applied clock.
    let applied = one(&records, "ledger.transaction", "rec_spend");
    b.execute(
        "UPDATE records SET note = 'local edit' WHERE id = 'rec_spend'",
        [],
    )
    .unwrap();
    let edited = state(&b, "ledger.transaction", "rec_spend");
    assert!(
        field(&edited, "memo").1 > field(&applied, "memo").1,
        "the local tick is newer"
    );
    assert_eq!(field(&edited, "memo").0, text("local edit"));
}

// ---------------------------------------------------------------------------------------------------------
// 13. Edge cases.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn a_transaction_pulled_before_its_wallet_is_written_at_once() {
    let mut b = empty();
    let records = listed_records(&sample()).unwrap();
    let spend = one(&records, "ledger.transaction", "rec_spend");
    let mut legs = legs_of(&spend);
    if let JsonValue::Array(items) = &mut legs {
        for item in items.iter_mut() {
            if let JsonValue::Object(members) = item {
                for (key, value) in members.iter_mut() {
                    if key == "account" && *value == text("bank_test") {
                        *value = text("wallet-not-yet-here");
                    }
                }
            }
        }
    }
    let early = with_field(&spend, "legs", legs, &clock(9_000_000_000_000, 8));
    let report = apply_to(&mut b, &[early]);
    assert_eq!(report.held, 0, "the hinted record is not held");
    assert_eq!(count(&b, "records"), 1);
}

#[test]
fn a_delete_on_one_phone_and_an_edit_on_the_other_end_as_a_tombstone() {
    let shared = listed_records(&sample()).unwrap();
    let mut a = sample();
    let mut b = empty();
    apply_to(&mut b, &shared);
    // B edits the note; A deletes the record later.
    b.execute(
        "UPDATE records SET note = 'edited on B' WHERE id = 'rec_spend'",
        [],
    )
    .unwrap();
    a.execute("DELETE FROM records WHERE id = 'rec_spend'", [])
        .unwrap();
    apply_to(&mut b, &listed_records(&a).unwrap());
    assert_eq!(
        count(&b, "records"),
        1,
        "B's record is deleted by A's later delete"
    );
    apply_to(&mut a, &listed_records(&b).unwrap());
    let a_view = state(&a, "ledger.transaction", "rec_spend");
    assert_eq!(
        field(&a_view, "deleted").0,
        JsonValue::Bool(true),
        "A stays deleted"
    );
    assert_eq!(
        field(&a_view, "memo").0,
        text("edited on B"),
        "B's edit is kept in the tombstone"
    );
}

#[test]
fn a_pulled_live_record_restores_a_tombstone_without_restore_row() {
    let shared = listed_records(&sample()).unwrap();
    let a = sample();
    let mut b = empty();
    apply_to(&mut b, &shared);
    let live = count(&b, "records");
    a.execute("DELETE FROM records WHERE id = 'rec_spend'", [])
        .unwrap();
    apply_to(&mut b, &listed_records(&a).unwrap());
    assert_eq!(
        count(&b, "records"),
        live - 1,
        "B keeps rec_spend's tombstone and no row for it"
    );
    assert!(store::restore_row(&a, "records", "rec_spend").unwrap());
    let restored = listed_records(&a).unwrap();
    let report = apply_to(&mut b, &restored);
    assert_eq!(report.held, 0, "held: {:?}", held_reasons(&b));
    assert_eq!(
        count(&b, "records"),
        live,
        "B's tombstone is replaced by the live record"
    );
    assert_eq!(
        field(&state(&b, "ledger.transaction", "rec_spend"), "deleted").0,
        JsonValue::Bool(false)
    );
}

#[test]
fn a_tag_delete_cascades_into_the_records_tags() {
    // One origin for both lists: each database has its own device id in its seeds' clocks.
    let a = sample();
    let shared = listed_records(&a).unwrap();
    let mut b = empty();
    apply_to(&mut b, &shared);
    a.execute("DELETE FROM tags WHERE id = 'tag_test'", [])
        .unwrap();
    let report = apply_to(&mut b, &listed_records(&a).unwrap());
    assert_eq!(report.held, 0);
    assert_eq!(count(&b, "tags"), 0, "the tag is gone on B");
    assert_eq!(count(&b, "record_tags"), 0, "the record no longer names it");
    let tags = field(&state(&b, "ledger.transaction", "rec_spend"), "tags")
        .0
        .clone();
    assert_eq!(tags, JsonValue::Array(vec![]));
    assert_eq!(
        sorted(listed_records(&b).unwrap()),
        sorted(listed_records(&a).unwrap()),
        "B's records and clocks are A's, record for record"
    );
}

/// A pulled tag tombstone with no record that names the tag: the record loses the tag, and keeps every clock it had.
/// Its `tags` shadow is the one the cascade rewrites, so a stale list would show the tag back.
#[test]
fn a_pulled_tag_delete_alone_drops_the_tag_and_keeps_the_records_clocks() {
    let a = sample();
    let shared = listed_records(&a).unwrap();
    let mut b = empty();
    apply_to(&mut b, &shared);
    let before = state(&b, "ledger.transaction", "rec_spend");
    a.execute("DELETE FROM tags WHERE id = 'tag_test'", [])
        .unwrap();
    let tombstone: Vec<RecordState> = listed_records(&a)
        .unwrap()
        .into_iter()
        .filter(|r| r.record_type == "ledger.tag")
        .collect();
    assert_eq!(apply_to(&mut b, &tombstone).held, 0);
    let after = state(&b, "ledger.transaction", "rec_spend");
    assert_eq!(
        field(&after, "tags").0,
        JsonValue::Array(vec![]),
        "the record no longer names the tag"
    );
    assert_eq!(
        field(&after, "tags").1,
        field(&before, "tags").1,
        "the tags clock is the one the record had"
    );
    let (mut without_tags, mut kept) = (after.clone(), before.clone());
    without_tags.fields.remove("tags");
    kept.fields.remove("tags");
    assert_eq!(without_tags, kept, "no other field moves");
}

/// Two phones each create a row under the same UNIQUE value with different ids. The lower id keeps the row on
/// both phones; the other is held as a duplicate, never deleted.
fn collision(table_sql_a: &str, table_sql_b: &str, record_type: &str, loser: &str, keeper: &str) {
    let mut a = sample();
    let mut b = sample();
    a.execute_batch(table_sql_a).unwrap();
    b.execute_batch(table_sql_b).unwrap();
    let from_b = listed_records(&b).unwrap();
    let from_a = listed_records(&a).unwrap();
    apply_to(&mut a, &from_b);
    apply_to(&mut b, &from_a);
    for conn in [&a, &b] {
        let live: Option<String> = conn
            .query_row(
                &format!(
                    "SELECT id FROM {} WHERE id IN ('{keeper}', '{loser}')",
                    record_table(record_type)
                ),
                [],
                |r| r.get(0),
            )
            .optional()
            .unwrap();
        assert_eq!(live.as_deref(), Some(keeper), "{keeper} keeps the row");
        let held: String = conn
            .query_row(
                "SELECT waiting_on FROM sync_held_records WHERE record_id = ?1 AND reason = 'duplicate'",
                params![loser],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(held, keeper, "{loser} waits on {keeper}");
    }
}

fn record_table(record_type: &str) -> &'static str {
    match record_type {
        "ledger.tag" => "tags",
        "openjot.payee-rule" => "payee_rules",
        _ => "slips",
    }
}

#[test]
fn a_tag_name_clash_keeps_the_lower_id() {
    collision(
        "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_z', 'Holiday', '#000000', 0, 0);",
        "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_a', 'Holiday', '#000000', 0, 0);",
        "ledger.tag",
        "tag_z",
        "tag_a",
    );
}

#[test]
fn a_payee_rule_pattern_clash_keeps_the_lower_id() {
    collision(
        "INSERT INTO payee_rules (id, pattern, category_id, kind_override, hit_count) VALUES ('rule_z', 'tea', 'cat_test', NULL, 1);",
        "INSERT INTO payee_rules (id, pattern, category_id, kind_override, hit_count) VALUES ('rule_a', 'tea', 'cat_test', NULL, 1);",
        "openjot.payee-rule",
        "rule_z",
        "rule_a",
    );
}

#[test]
fn a_slip_hash_clash_keeps_the_lower_id() {
    collision(
        "INSERT INTO slips (id, record_id, content_sha256, sending_bank, trans_ref, parsed_at)
           VALUES ('slip_z', 'rec_income', 'sha-same', NULL, NULL, '2026-01-01T00:00:00.000Z');",
        "INSERT INTO slips (id, record_id, content_sha256, sending_bank, trans_ref, parsed_at)
           VALUES ('slip_a', 'rec_income', 'sha-same', NULL, NULL, '2026-01-01T00:00:00.000Z');",
        "openjot.slip",
        "slip_z",
        "slip_a",
    );
}

#[test]
fn a_slip_bank_reference_clash_keeps_the_lower_id() {
    collision(
        "INSERT INTO slips (id, record_id, content_sha256, sending_bank, trans_ref, parsed_at)
           VALUES ('slip_z', 'rec_income', 'sha-z', 'kbank', 'ref-same', '2026-01-01T00:00:00.000Z');",
        "INSERT INTO slips (id, record_id, content_sha256, sending_bank, trans_ref, parsed_at)
           VALUES ('slip_a', 'rec_income', 'sha-a', 'kbank', 'ref-same', '2026-01-01T00:00:00.000Z');",
        "openjot.slip",
        "slip_z",
        "slip_a",
    );
}

#[test]
fn an_invalid_record_is_written_and_flagged_or_held_when_it_cannot_be_written() {
    let mut b = empty();
    let records = listed_records(&sample()).unwrap();
    apply_to(&mut b, &records);
    // An unknown account is written and flagged: the rows can hold it.
    let spend = one(&records, "ledger.transaction", "rec_spend");
    let mut legs = legs_of(&spend);
    if let JsonValue::Array(items) = &mut legs {
        for item in items.iter_mut() {
            if let JsonValue::Object(members) = item {
                for (key, value) in members.iter_mut() {
                    if key == "account" && *value == text("bank_test") {
                        *value = text("no-such-account");
                    }
                }
            }
        }
    }
    apply_to(
        &mut b,
        &[with_field(
            &spend,
            "legs",
            legs,
            &clock(9_000_000_000_000, 9),
        )],
    );
    let flag: String = b
        .query_row(
            "SELECT reason FROM sync_review WHERE record_id = 'rec_spend'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(flag, "unknown-account");
    let written: i64 = b
        .query_row(
            "SELECT COUNT(*) FROM records WHERE id = 'rec_spend'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(written, 1, "the record is written");

    // Unbalanced legs cannot be written: the record is held and flagged.
    let mut unbalanced = legs_of(&spend);
    if let JsonValue::Array(items) = &mut unbalanced {
        if let JsonValue::Object(members) = &mut items[1] {
            for (key, value) in members.iter_mut() {
                if key == "amount" {
                    *value = text("999.00");
                }
            }
        }
    }
    let report = apply_to(
        &mut b,
        &[with_field(
            &spend,
            "legs",
            unbalanced,
            &clock(9_000_000_000_000, 10),
        )],
    );
    assert_eq!(report.held, 1);
    let held: i64 = b
        .query_row(
            "SELECT COUNT(*) FROM sync_held_records WHERE record_id = 'rec_spend'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(held, 1, "the unbalanced record is held");
}

#[test]
fn a_child_under_a_deleted_parent_is_held_as_parent_deleted() {
    let shared = listed_records(&sample()).unwrap();
    // B never had the debt, so deleting its record cascades to nothing. A's live debt then arrives under it.
    let without_debt: Vec<RecordState> = shared
        .iter()
        .filter(|r| r.id != "debt_test" && r.id != "dpay_test")
        .cloned()
        .collect();
    let mut b = empty();
    apply_to(&mut b, &without_debt);
    b.execute("DELETE FROM records WHERE id = 'rec_spend'", [])
        .unwrap();
    let debt = one(&shared, "openjot.debt", "debt_test");
    let report = apply_to(&mut b, &[debt]);
    assert_eq!(report.held, 1, "held: {:?}", held_reasons(&b));
    let reason: String = b
        .query_row(
            "SELECT reason FROM sync_held_records WHERE record_id = 'debt_test'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(reason, "parent-deleted");
}

#[test]
fn a_held_child_is_written_by_retry_once_its_parent_arrives() {
    let all = listed_records(&sample()).unwrap();
    let debt = one(&all, "openjot.debt", "debt_test");
    let rest: Vec<RecordState> = all
        .iter()
        .filter(|r| r.id != "debt_test" && r.id != "dpay_test")
        .cloned()
        .collect();
    let mut b = empty();
    // The debt comes before its record, so it is held as waiting on the record.
    let first = apply_to(&mut b, &[debt]);
    assert_eq!(first.held, 1, "held: {:?}", held_reasons(&b));
    apply_to(&mut b, &rest);
    assert_eq!(
        count(&b, "debts"),
        0,
        "apply does not retry: the debt waits for retry_held"
    );
    let tx = b.transaction().unwrap();
    let retried = retry_held(&tx, NOW).unwrap();
    tx.commit().unwrap();
    assert_eq!(
        (retried.written, retried.held),
        (1, 0),
        "retry writes the debt: {retried:?}"
    );
    assert_eq!(count(&b, "debts"), 1);
    assert!(
        held_reasons(&b).is_empty(),
        "nothing is left held: {:?}",
        held_reasons(&b)
    );
}

#[test]
fn a_person_still_used_by_a_debt_is_not_deleted() {
    let shared = listed_records(&sample()).unwrap();
    let mut b = empty();
    apply_to(&mut b, &shared);
    let person = one(&shared, "openjot.person", "person_test");
    let deleted = with_field(
        &person,
        "deleted",
        JsonValue::Bool(true),
        &clock(9_000_000_000_000, 11),
    );
    apply_to(&mut b, &[deleted]);
    let (live, deleted_flag): (i64, JsonValue) = (
        count(&b, "people"),
        field(&state(&b, "openjot.person", "person_test"), "deleted")
            .0
            .clone(),
    );
    assert_eq!(live, 1, "the person stays");
    assert_eq!(
        deleted_flag,
        JsonValue::Bool(false),
        "the delete is undone at a fresh tick"
    );
}

// ---------------------------------------------------------------------------------------------------------
// 14. Seeds: two fresh databases exchange records with no duplicates and no flags; a restart does not re-floor.
// ---------------------------------------------------------------------------------------------------------

struct Scratch(PathBuf);

impl Scratch {
    fn new() -> Scratch {
        Scratch(
            std::env::temp_dir().join(format!("openjot-mapper-{}.sqlite3", uuid::Uuid::new_v4())),
        )
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        for suffix in ["", "-wal", "-shm"] {
            let _ = std::fs::remove_file(format!("{}{suffix}", self.0.display()));
        }
    }
}

#[test]
fn two_fresh_databases_exchange_seeds_with_no_duplicates_and_a_restart_keeps_them() {
    let scratch = Scratch::new();
    let mut a = fresh();
    let mut b = init_db(&scratch.0).expect("a file database");
    let from_a = listed_records(&a).unwrap();
    let from_b = listed_records(&b).unwrap();
    let report_b = apply_to(&mut b, &from_a);
    let report_a = apply_to(&mut a, &from_b);
    assert_eq!((report_a.held, report_b.held), (0, 0), "no record is held");
    for conn in [&a, &b] {
        let review: i64 = conn
            .query_row("SELECT COUNT(*) FROM sync_review", [], |r| r.get(0))
            .unwrap();
        assert_eq!(review, 0, "no flag");
    }
    assert_eq!(
        count(&a, "accounts"),
        count(&b, "accounts"),
        "no duplicate accounts"
    );
    assert_eq!(
        count(&a, "categories"),
        count(&b, "categories"),
        "no duplicate categories"
    );
    assert_eq!(
        sorted(listed_records(&a).unwrap()),
        sorted(listed_records(&b).unwrap())
    );

    // A restart (init_db again) gives a merged seed no fresh floor.
    let before = sync_state(&b);
    drop(b);
    let restarted = init_db(&scratch.0).expect("restart");
    assert_eq!(sync_state(&restarted), before, "a restart changes no clock");
}

#[test]
fn the_side_tables_are_device_only_and_the_virtual_accounts_are_listed() {
    for table in ["sync_extra_fields", "sync_held_records", "sync_review"] {
        assert!(
            DEVICE_ONLY.iter().any(|d| d.table == table),
            "{table} is registered"
        );
    }
    assert!(CHILDREN.iter().any(|c| c.field == "_legs"));
    assert_eq!(account::virtual_accounts().len(), 7);
    assert!(side::held_records(&fresh()).unwrap().is_empty());
    let _: Option<Field> = None;
}

// ---------------------------------------------------------------------------------------------------------
// 15. Review fixes: a refused adoption is flagged and the rest still move; a held version is listed merged with
// the local row; a value with no canonical form is refused, not an error; a tag clash moves a tag with no tick.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn a_refused_adoption_is_rolled_back_and_flagged_while_the_others_adopt() {
    let mut conn = sample();
    conn.execute_batch(
        "ALTER TABLE records ADD COLUMN reviewer_note TEXT CHECK (reviewer_note IN ('checked'));
         ALTER TABLE records ADD COLUMN reviewer_seen TEXT;",
    )
    .unwrap();
    store::install(&conn).unwrap();
    let extras = [
        ("rec_spend", "openjot.reviewer_note", "\"bogus\""),
        ("rec_income", "openjot.payee_normalized", "not json"),
        ("rec_spend", "openjot.reviewer_seen", "\"yes\""),
    ];
    for (i, (id, field, value)) in extras.iter().enumerate() {
        conn.execute(
            "INSERT INTO sync_extra_fields (record_type, record_id, field, value, hlc)
             VALUES ('ledger.transaction', ?1, ?2, ?3, ?4)",
            params![id, field, value, clock(9_000_000_000_000, 40 + i as u64)],
        )
        .unwrap();
    }
    let tx = conn.transaction().unwrap();
    assert_eq!(adopt_extras(&tx).unwrap(), 1, "only the good extra moves");
    tx.commit().unwrap();
    let rows = |sql: &str| -> Vec<String> {
        let mut stmt = conn.prepare(sql).unwrap();
        stmt.query_map([], |r| r.get::<_, String>(0))
            .unwrap()
            .map(|row| row.unwrap())
            .collect()
    };
    assert_eq!(
        rows("SELECT record_id || ' ' || field FROM sync_extra_fields ORDER BY 1"),
        [
            "rec_income openjot.payee_normalized",
            "rec_spend openjot.reviewer_note"
        ],
        "the refused and the corrupt extras stay"
    );
    assert_eq!(
        rows(
            "SELECT record_id || ' ' || reason FROM sync_review WHERE reason = 'adopt-failed' ORDER BY 1"
        ),
        ["rec_income adopt-failed", "rec_spend adopt-failed"],
        "both are flagged"
    );
    let seen: Option<String> = conn
        .query_row(
            "SELECT reviewer_seen FROM records WHERE id = 'rec_spend'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(
        seen.as_deref(),
        Some("yes"),
        "the good value is in its column"
    );
    let note: Option<String> = conn
        .query_row(
            "SELECT reviewer_note FROM records WHERE id = 'rec_spend'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(note, None, "the refused value is not in its column");
}

#[test]
fn a_held_version_is_listed_merged_with_the_local_row() {
    let mut b = sample();
    let local = state(&b, "ledger.transaction", "rec_spend");
    // The peer's tags do not parse, so its version is held. Its memo is older than the local edit made below.
    let future = clock(9_000_000_000_000, 30);
    let peer = with_field(
        &with_field(&local, "tags", text("not a list"), &future),
        "memo",
        text("from the peer"),
        &clock(1_000, 0),
    );
    assert_eq!(
        apply_to(&mut b, &[peer]).held,
        1,
        "held: {:?}",
        held_reasons(&b)
    );
    b.execute(
        "UPDATE records SET note = 'edited here' WHERE id = 'rec_spend'",
        [],
    )
    .unwrap();
    let listed = list_records(&b).unwrap();
    assert!(listed.skipped.is_empty(), "nothing is skipped");
    let merged = one(&listed.records, "ledger.transaction", "rec_spend");
    assert_eq!(
        field(&merged, "memo").0,
        text("edited here"),
        "the local edit is sent"
    );
    assert!(
        field(&merged, "memo").1 > clock(1_000, 0),
        "with its newer clock"
    );
    assert_eq!(
        field(&merged, "tags"),
        &(text("not a list"), future),
        "the hold's newer field is kept"
    );
    assert_eq!(
        state(&b, "ledger.transaction", "rec_spend"),
        merged,
        "read_record gives the state list_records sends"
    );
}

#[test]
fn a_value_with_no_canonical_form_is_skipped_and_flagged_and_the_rest_apply() {
    let a = sample();
    let records = listed_records(&a).unwrap();
    let spend = one(&records, "ledger.transaction", "rec_spend");
    let income = one(&records, "ledger.transaction", "rec_income");
    let float_memo = with_field(
        &spend,
        "memo",
        JsonValue::Float(1.5),
        &clock(9_000_000_000_000, 50),
    );
    let huge_payee = with_field(
        &income,
        "payee",
        JsonValue::Int(i64::MAX),
        &clock(9_000_000_000_000, 51),
    );
    let mut incoming: Vec<RecordState> = records
        .iter()
        .filter(|r| r.id != "rec_spend" && r.id != "rec_income")
        .cloned()
        .collect();
    incoming.push(float_memo);
    incoming.push(huge_payee);
    let mut b = empty();
    let report = apply_to(&mut b, &incoming);
    assert_eq!(report.skipped, 2, "both are refused: {report:?}");
    // The debt, its payment and the slip name the two refused transactions, so they wait for them.
    assert_eq!(
        held_reasons(&b),
        [
            "openjot.debt debt_test missing-parent",
            "openjot.debt-payment dpay_test missing-parent",
            "openjot.slip slip_test missing-parent",
        ],
        "only the records that name a refused transaction are held"
    );
    assert_eq!(report.held, 3);
    assert!(report.written > 0, "the other records are written");
    assert_eq!(
        count(&b, "records"),
        0,
        "the two transactions are not written"
    );
    let flagged: Vec<String> = {
        let mut stmt = b
            .prepare("SELECT record_id || ' ' || reason FROM sync_review WHERE reason = 'invalid' ORDER BY 1")
            .unwrap();
        stmt.query_map([], |r| r.get::<_, String>(0))
            .unwrap()
            .map(|row| row.unwrap())
            .collect()
    };
    assert_eq!(flagged, ["rec_income invalid", "rec_spend invalid"]);
}

#[test]
fn a_canonical_version_applied_after_an_invalid_one_clears_the_invalid_flag() {
    let a = sample();
    let records = listed_records(&a).unwrap();
    let spend = one(&records, "ledger.transaction", "rec_spend");
    let mut b = empty();
    apply_to(&mut b, &records);
    let invalid_flags = |conn: &Connection| -> i64 {
        conn.query_row(
            "SELECT COUNT(*) FROM sync_review WHERE record_id = 'rec_spend' AND reason = 'invalid'",
            [],
            |r| r.get(0),
        )
        .unwrap()
    };

    // A version with a float memo arrives: it is flagged invalid, and the row stays as it was.
    let float_memo = with_field(
        &spend,
        "memo",
        JsonValue::Float(1.5),
        &clock(9_000_000_000_000, 50),
    );
    apply_to(&mut b, &[float_memo]);
    assert_eq!(invalid_flags(&b), 1, "the invalid version is flagged");

    // The canonical version arrives after it. It equals the row, so nothing is written, but it is applied: the flag goes.
    let report = apply_to(&mut b, std::slice::from_ref(&spend));
    assert_eq!(
        report.skipped, 1,
        "the unchanged row is skipped: {report:?}"
    );
    assert_eq!(
        invalid_flags(&b),
        0,
        "a canonical version applied later clears the invalid flag"
    );
}

#[test]
fn a_tag_clash_moves_the_records_tag_without_a_tick() {
    let mut b = sample();
    // The record names tag_z, which clashes by name with the incoming tag_a. The lower id, tag_a, keeps the name.
    b.execute_batch(
        "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_z', 'Holiday', '#000000', 0, 0);
         INSERT INTO record_tags (record_id, tag_id) VALUES ('rec_spend', 'tag_z');",
    )
    .unwrap();
    let before = state(&b, "ledger.transaction", "rec_spend");
    let mut incoming = one(&listed_records(&b).unwrap(), "ledger.tag", "tag_test");
    incoming.id = "tag_a".to_string();
    let incoming = with_field(
        &incoming,
        "name",
        text("Holiday"),
        &clock(9_000_000_000_000, 60),
    );
    let report = apply_to(&mut b, &[incoming]);
    assert_eq!(
        report.held,
        1,
        "tag_z waits as the duplicate: {:?}",
        held_reasons(&b)
    );
    let after = state(&b, "ledger.transaction", "rec_spend");
    assert_eq!(
        *field(&after, "tags"),
        (
            JsonValue::Array(vec![text("tag_a"), text("tag_test")]),
            field(&before, "tags").1.clone()
        ),
        "the record names the keeper, and its tags clock is the one it had"
    );
}

#[test]
fn a_tag_clash_whose_keeper_is_refused_leaves_the_loser_and_its_records_as_they_were() {
    let mut b = sample();
    // The keeper's row is refused by a trigger, so the clash cannot be settled: the loser must keep its name and its
    // record's tag, and only the keeper is held.
    b.execute_batch(
        "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_z', 'Holiday', '#000000', 0, 0);
         INSERT INTO record_tags (record_id, tag_id) VALUES ('rec_spend', 'tag_z');
         CREATE TRIGGER refuse_keeper BEFORE INSERT ON tags WHEN NEW.id = 'tag_a'
         BEGIN SELECT RAISE(ABORT, 'refused by the test'); END;",
    )
    .unwrap();
    let before = state(&b, "ledger.transaction", "rec_spend");
    let mut incoming = one(&listed_records(&b).unwrap(), "ledger.tag", "tag_test");
    incoming.id = "tag_a".to_string();
    let incoming = with_field(
        &incoming,
        "name",
        text("Holiday"),
        &clock(9_000_000_000_000, 60),
    );
    let report = apply_to(&mut b, &[incoming]);
    assert_eq!(
        report.held,
        1,
        "only the keeper is held: {:?}",
        held_reasons(&b)
    );
    let named: i64 = b
        .query_row(
            "SELECT COUNT(*) FROM tags WHERE id = 'tag_z' AND name = 'Holiday'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(named, 1, "the loser keeps its name");
    let tagged: i64 = b
        .query_row(
            "SELECT COUNT(*) FROM record_tags WHERE record_id = 'rec_spend' AND tag_id = 'tag_z'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(tagged, 1, "the record keeps its tag");
    let after = state(&b, "ledger.transaction", "rec_spend");
    assert_eq!(
        field(&after, "tags"),
        field(&before, "tags"),
        "its tags and their clock do not move"
    );
    assert!(
        held_reasons(&b)
            .iter()
            .any(|reason| reason.contains("constraint")),
        "the keeper is held for its constraint: {:?}",
        held_reasons(&b)
    );
}

// ---------------------------------------------------------------------------------------------------------
// 16. Zero-clock timestamps and claims (`sync-mapper.md`, "Clocks on write"): two phones that post the same due rule
// each send their own created_at and flag nothing; a ledger-only transaction lists back unchanged; a posting a phone
// never made keeps the poster's created_at; a zero-clock timestamp that wins the tie is neither flagged nor written; an
// empty claims list is no field.
// ---------------------------------------------------------------------------------------------------------

const RENT_RULE: &str = "INSERT INTO recurring_rules (id, kind, amount_satang, account_id, payee_raw,
    tag_ids, frequency, next_run_date, active, counts_as_income)
    VALUES ('rule_rent', 'spending', 500000, 'cash', 'Landlord', '[]', 'monthly', '2026-11-01', 1, 1)";

/// Posts the rent rule on its due day, as a phone does, and gives the posting's id.
fn post_rent(conn: &Connection) -> String {
    conn.execute(RENT_RULE, []).unwrap();
    let due = NaiveDate::from_ymd_opt(2026, 11, 1).unwrap();
    assert_eq!(post_due_recurring(conn, due).unwrap(), 1, "one posting");
    recurring_posting_id("rule_rent", due)
}

/// A record row's `created_at` and `updated_at`.
fn stamps(conn: &Connection, id: &str) -> (String, String) {
    conn.query_row(
        "SELECT created_at, updated_at FROM records WHERE id = ?1",
        params![id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .unwrap()
}

/// The record with its `openjot.*` fields taken out: what a transaction written by the CLI carries.
fn ledger_only(mut record: RecordState) -> RecordState {
    record
        .fields
        .retain(|name, _| !name.starts_with("openjot."));
    record
}

/// The records of `shared` with the transaction `rec_spend` replaced by `tx`.
fn with_transaction(shared: Vec<RecordState>, tx: RecordState) -> Vec<RecordState> {
    let mut records: Vec<RecordState> = shared
        .into_iter()
        .filter(|r| !(r.record_type == "ledger.transaction" && r.id == "rec_spend"))
        .collect();
    records.push(tx);
    records
}

#[test]
fn two_phones_that_post_the_same_due_rule_send_the_same_created_at_and_flag_nothing() {
    let (scratch_a, scratch_b) = (Scratch::new(), Scratch::new());
    let mut a = init_db(&scratch_a.0).expect("phone A");
    let mut b = init_db(&scratch_b.0).expect("phone B");
    let id = post_rent(&a);
    // B posts a few milliseconds later, so the two phones' wall clocks differ. The stamp does not follow them.
    std::thread::sleep(std::time::Duration::from_millis(5));
    post_rent(&b);
    let from_a = listed_records(&a).unwrap();
    let from_b = listed_records(&b).unwrap();
    let report_b = apply_to(&mut b, &from_a);
    let report_a = apply_to(&mut a, &from_b);
    assert_eq!((report_a.held, report_b.held), (0, 0), "no record is held");
    assert_eq!(count(&a, "sync_review"), 0, "phone A flags nothing");
    assert_eq!(count(&b, "sync_review"), 0, "phone B flags nothing");
    let mut posting_a = one(&listed_records(&a).unwrap(), "ledger.transaction", &id);
    let mut posting_b = one(&listed_records(&b).unwrap(), "ledger.transaction", &id);
    let sent_a = posting_a
        .fields
        .remove("openjot.created_at")
        .expect("A sends it");
    let sent_b = posting_b
        .fields
        .remove("openjot.created_at")
        .expect("B sends it");
    let due_day_start = local_midnight(NaiveDate::from_ymd_opt(2026, 11, 1).unwrap());
    assert_eq!(
        sent_a,
        (text(&due_day_start), super::ZERO_CLOCK.to_string()),
        "A sends the due day's start"
    );
    assert_eq!(sent_b, sent_a, "B sends the same stamp");
    assert_eq!(stamps(&a, &id).0, due_day_start, "A's row keeps it");
    assert_eq!(stamps(&b, &id).0, due_day_start, "B's row keeps it");
    assert_eq!(posting_a, posting_b, "the rest of the posting is the same");
    assert!(
        !posting_a.fields.contains_key("openjot.updated_at"),
        "updated_at is not sent"
    );
}

/// A day in milliseconds.
const DAY_MS: i64 = 86_400_000;

/// The local midnight of `day`, which is how a recurring posting is dated (ADR 0009).
fn local_midnight(day: NaiveDate) -> String {
    day.and_hms_opt(0, 0, 0)
        .unwrap()
        .and_local_timezone(Local)
        .earliest()
        .unwrap()
        .to_rfc3339()
}

/// The `created_at` a phone that has never had A's rent gives the new row, when A sends `received` in place of its stamp
/// at the zero clock.
fn new_row_created_at(received: JsonValue) -> String {
    let scratch_a = Scratch::new();
    let a = init_db(&scratch_a.0).expect("phone A");
    let id = post_rent(&a);
    let posting = one(&listed_records(&a).unwrap(), "ledger.transaction", &id);
    let sent = with_field(&posting, "openjot.created_at", received, super::ZERO_CLOCK);
    let scratch_b = Scratch::new();
    let mut b = init_db(&scratch_b.0).expect("phone B");
    let report = apply_to(&mut b, &[sent]);
    assert_eq!(report.held, 0, "{:?}", held_reasons(&b));
    stamps(&b, &id).0
}

#[test]
fn a_new_row_does_not_take_a_received_created_at_that_is_not_a_timestamp() {
    assert_eq!(
        new_row_created_at(text("garbage")),
        timestamp_of(NOW as i64)
    );
}

#[test]
fn a_new_row_does_not_take_a_received_created_at_more_than_a_day_after_the_apply() {
    let two_days_ahead = timestamp_of(NOW as i64 + 2 * DAY_MS);
    assert_eq!(
        new_row_created_at(text(&two_days_ahead)),
        timestamp_of(NOW as i64)
    );
}

#[test]
fn a_new_row_takes_a_received_created_at_that_is_within_a_day_of_the_apply() {
    let due_day_start = local_midnight(NaiveDate::from_ymd_opt(2027, 1, 14).unwrap());
    assert_eq!(new_row_created_at(text(&due_day_start)), due_day_start);
    let a_day_ahead = timestamp_of(NOW as i64 + DAY_MS);
    assert_eq!(
        new_row_created_at(text(&a_day_ahead)),
        a_day_ahead,
        "a value exactly a day ahead is kept"
    );
}

#[test]
fn a_transaction_applied_with_only_ledger_fields_lists_back_with_exactly_those_fields() {
    let shared = listed_records(&sample()).unwrap();
    let tx = ledger_only(one(&shared, "ledger.transaction", "rec_spend"));
    let mut conn = empty();
    let report = apply_to(&mut conn, &with_transaction(shared, tx.clone()));
    assert_eq!(report.held, 0, "{:?}", held_reasons(&conn));
    let listed = one(
        &listed_records(&conn).unwrap(),
        "ledger.transaction",
        "rec_spend",
    );
    assert_eq!(listed, tx, "the phone sends back what it was given");
    assert_eq!(count(&conn, "sync_review"), 0, "no flag");
}

#[test]
fn a_posting_a_phone_never_generated_keeps_the_posters_created_at() {
    let a = fresh();
    let id = post_rent(&a);
    let posting = one(&listed_records(&a).unwrap(), "ledger.transaction", &id);
    let mut b = fresh();
    let report = apply_to(&mut b, std::slice::from_ref(&posting));
    assert_eq!(report.held, 0, "{:?}", held_reasons(&b));
    let now = timestamp_of(NOW as i64);
    assert_eq!(
        stamps(&b, &id),
        (stamps(&a, &id).0, now.clone()),
        "created_at is A's, updated_at is the apply's time"
    );
    assert_eq!(
        one(&listed_records(&b).unwrap(), "ledger.transaction", &id),
        posting,
        "B sends back what it was given"
    );
    // A posting that carries no created_at is dated when it arrives, never 1970.
    let mut undated = posting;
    undated.fields.remove("openjot.created_at");
    let mut c = fresh();
    apply_to(&mut c, &[undated]);
    assert_eq!(stamps(&c, &id), (now.clone(), now));
}

#[test]
fn a_zero_clock_timestamp_that_wins_the_tie_is_not_flagged_and_the_row_keeps_its_own() {
    let mut a = fresh();
    let id = post_rent(&a);
    let own = one(&listed_records(&a).unwrap(), "ledger.transaction", &id);
    let before = stamps(&a, &id);
    // The other record differs only in these two zero-clock values. Both are greater than the row's own, so the merge's
    // tie rule would take them.
    let later = text("2999-01-01T00:00:00.000Z");
    let mut other = own;
    for field in ["openjot.created_at", "openjot.updated_at"] {
        other = with_field(&other, field, later.clone(), super::ZERO_CLOCK);
    }
    // A flag the record already has must survive a version that changes nothing.
    a.execute(
        "INSERT INTO sync_review (record_type, record_id, reason) VALUES ('ledger.transaction', ?1, 'kept-flag')",
        params![id],
    )
    .unwrap();
    let report = apply_to(&mut a, &[other]);
    assert_eq!(report.held, 0, "{:?}", held_reasons(&a));
    let flags: Vec<String> = {
        let mut stmt = a.prepare("SELECT reason FROM sync_review").unwrap();
        let rows = stmt.query_map([], |r| r.get(0)).unwrap();
        rows.map(Result::unwrap).collect()
    };
    assert_eq!(
        flags,
        vec!["kept-flag".to_string()],
        "no same-clock flag is added, and the record's own flag stays"
    );
    assert_eq!(stamps(&a, &id), before, "the row keeps its own timestamps");
}

#[test]
fn an_edit_from_a_phone_that_sends_no_timestamp_leaves_the_rows_own_timestamps() {
    let mut a = fresh();
    let id = post_rent(&a);
    let own = one(&listed_records(&a).unwrap(), "ledger.transaction", &id);
    let before = stamps(&a, &id);
    // Another phone edits the posting's memo at a real clock. The posting it sends has no timestamp.
    let edited = with_field(
        &own,
        "memo",
        text("edited on another phone"),
        &clock(9_000_000_000_000, 0),
    );
    let report = apply_to(&mut a, &[edited]);
    assert_eq!(report.held, 0, "{:?}", held_reasons(&a));
    let memo: String = a
        .query_row("SELECT note FROM records WHERE id = ?1", params![id], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(memo, "edited on another phone", "the edit is applied");
    assert_eq!(stamps(&a, &id), before, "the row keeps its own timestamps");
}

#[test]
fn an_empty_claims_list_at_the_zero_clock_is_never_sent() {
    let shared = listed_records(&sample()).unwrap();
    let tx = with_field(
        &one(&shared, "ledger.transaction", "rec_spend"),
        "openjot.claims",
        JsonValue::Array(Vec::new()),
        super::ZERO_CLOCK,
    );
    let mut conn = empty();
    apply_to(&mut conn, &with_transaction(shared, tx));
    let listed = one(
        &listed_records(&conn).unwrap(),
        "ledger.transaction",
        "rec_spend",
    );
    assert!(
        !listed.fields.contains_key("openjot.claims"),
        "an empty claims list is the default: {:?}",
        listed.fields.keys().collect::<Vec<_>>()
    );
}
