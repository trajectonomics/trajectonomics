//! Money owed, in both directions (ADR 0013, ADR 0015): a Person, and a debt that is part of
//! one record. `lent` and `reimbursement` debts belong to a spending record and are owed to the
//! person; `borrowed` debts belong to an income record and are owed by them.
//!
//! A debt is derived state: its paid amount is the sum of its `debt_payments` rows, its
//! outstanding amount is what is left, and its status follows from those. Nothing here is
//! stored twice, so deleting or editing a record can never leave an "owed" total wrong.

use std::collections::HashMap;

use chrono::Local;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::db::{PaybackLink, RecordInput, RecordItem};

/// Someone who owes money back, or is owed money, as the pickers list them.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonItem {
    pub id: String,
    pub name: String,
    pub contact_key: Option<String>,
    pub phone: Option<String>,
    pub note: Option<String>,
    pub photo_path: Option<String>,
    pub archived: bool,
    /// What the Person still owes the person, over `lent` and `reimbursement` debts.
    pub open_satang: i64,
    pub open_count: i64,
    /// What the person still owes the Person, over `borrowed` debts (ADR 0015).
    pub you_owe_satang: i64,
    pub you_owe_count: i64,
    pub last_kind: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonInput {
    #[serde(default)]
    pub id: Option<String>,
    pub name: String,
    #[serde(default)]
    pub contact_key: Option<String>,
    #[serde(default)]
    pub phone: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub photo_path: Option<String>,
}

/// One debt, with the record it belongs to and the payments that paid it.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DebtItem {
    pub id: String,
    pub kind: String,
    /// "owedToYou" for `lent` and `reimbursement`, "youOwe" for `borrowed`.
    pub direction: String,
    pub amount_satang: i64,
    pub paid_satang: i64,
    pub outstanding_satang: i64,
    pub non_budget_satang: i64,
    pub status: String,
    pub forgiven_at: Option<String>,
    pub photo_path: Option<String>,
    pub created_at: String,
    pub person_id: String,
    pub person_name: String,
    pub record: DebtRecordRef,
    pub payments: Vec<DebtPaymentRef>,
}

/// The record a debt belongs to, as the Debts screen lists it.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DebtRecordRef {
    pub id: String,
    pub local_date: String,
    pub amount_satang: i64,
    pub payee_raw: Option<String>,
    pub note: Option<String>,
    pub category_id: Option<String>,
    pub account_id: Option<String>,
    pub pocket_id: Option<String>,
}

/// One payment that paid a debt.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DebtPaymentRef {
    pub record_id: String,
    pub local_date: String,
    pub amount_satang: i64,
}

/// Writing a payment: pay these debts (or the Person's open ones of one direction, oldest
/// first) with a new record. `lent` and `reimbursement` debts get a payback income record;
/// `borrowed` debts get a repayment spending record.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PayBackInput {
    pub person_id: String,
    #[serde(default)]
    pub debt_ids: Option<Vec<String>>,
    pub amount_satang: i64,
    #[serde(default)]
    pub account_id: Option<String>,
    #[serde(default)]
    pub pocket_id: Option<String>,
    pub local_date: String,
    /// Which direction to pay when no `debtIds` are given: "owedToYou" (the default) or
    /// "youOwe". Listed debts decide their own direction (ADR 0015).
    #[serde(default)]
    pub direction: Option<String>,
}

/// Creates the three tables, their indexes and the one view every SQL total reads, and adds
/// the columns and kinds later versions need. Idempotent, so `init_db` may run on a database
/// that already has them (ADR 0013, ADR 0015).
pub fn add_debt_schema(conn: &Connection) -> Result<(), String> {
    // `debts.kind`'s CHECK cannot be altered in SQLite, so a database whose stored CREATE
    // TABLE text predates `borrowed` is rebuilt once (ADR 0015).
    let stored: Option<String> = conn
        .query_row(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'debts'",
            [],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("read debts schema: {e}"))?;
    if let Some(sql) = stored
        && !sql.contains("'borrowed'") {
            // The view references `debts`, so it is dropped before the table is rebuilt and
            // recreated at the end.
            conn.execute_batch("DROP VIEW IF EXISTS record_non_budget")
                .map_err(|e| format!("drop the debt view: {e}"))?;
            // Give the old table the new column first, so the copy carries every row's value.
            crate::db::add_columns(
                conn,
                "debts",
                &[("photo_path", "ALTER TABLE debts ADD COLUMN photo_path TEXT")],
            )?;
            // A failed rebuild rolls back and keeps the old table: the app still opens, and only
            // a borrowed debt is refused by the old CHECK until a later start succeeds.
            if let Err(error) = rebuild_debts_table(conn) {
                eprintln!("debts rebuild skipped: {error}");
            }
        }

    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS people (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            contact_key TEXT,
            phone TEXT,
            note TEXT,
            photo_path TEXT,
            archived INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS debts (
            id TEXT PRIMARY KEY,
            record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
            person_id TEXT NOT NULL REFERENCES people(id),
            kind TEXT NOT NULL CHECK (kind IN ('lent', 'reimbursement', 'borrowed')),
            amount_satang INTEGER NOT NULL CHECK (amount_satang > 0),
            forgiven_at TEXT,
            photo_path TEXT,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_debts_record ON debts(record_id);
        CREATE INDEX IF NOT EXISTS idx_debts_person ON debts(person_id);
        CREATE TABLE IF NOT EXISTS debt_payments (
            id TEXT PRIMARY KEY,
            debt_id TEXT NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
            record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
            amount_satang INTEGER NOT NULL CHECK (amount_satang > 0),
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_debt_payments_debt ON debt_payments(debt_id);
        CREATE INDEX IF NOT EXISTS idx_debt_payments_record ON debt_payments(record_id);
        "#,
    )
    .map_err(|e| format!("create debt tables: {e}"))?;

    // Columns an older database lacks. Each ALTER runs only when `pragma_table_info` lacks it.
    crate::db::add_columns(
        conn,
        "people",
        &[
            ("phone", "ALTER TABLE people ADD COLUMN phone TEXT"),
            ("note", "ALTER TABLE people ADD COLUMN note TEXT"),
            ("photo_path", "ALTER TABLE people ADD COLUMN photo_path TEXT"),
        ],
    )?;
    crate::db::add_columns(
        conn,
        "debts",
        &[("photo_path", "ALTER TABLE debts ADD COLUMN photo_path TEXT")],
    )?;

    // The view is dropped and recreated on every start, so an installed app picks up the new
    // definition (ADR 0015, ADR 0019): each debt's non-budget part, plus a repayment's
    // payments, plus a spending record the person set wholly outside the budget by hand.
    conn.execute_batch(
        r#"
        DROP VIEW IF EXISTS record_non_budget;
        CREATE VIEW record_non_budget AS
        SELECT record_id, SUM(part) AS non_budget_satang FROM (
            -- A hand-marked spending record is wholly outside the budget (ADR 0019); its
            -- debts are part of that same amount, so they are not counted again below.
            SELECT r.id AS record_id, r.amount_satang AS part
            FROM records r
            WHERE r.kind = 'spending' AND r.out_of_budget = 1
            UNION ALL
            SELECT d.record_id AS record_id,
                   CASE WHEN d.forgiven_at IS NULL THEN d.amount_satang
                        ELSE MIN(d.amount_satang,
                                 COALESCE((SELECT SUM(p.amount_satang) FROM debt_payments p
                                           WHERE p.debt_id = d.id), 0))
                   END AS part
            FROM debts d JOIN records r ON r.id = d.record_id
            WHERE NOT (r.kind = 'spending' AND r.out_of_budget = 1)
            UNION ALL
            SELECT p.record_id, p.amount_satang
            FROM debt_payments p
            JOIN debts d ON d.id = p.debt_id
            JOIN records r ON r.id = p.record_id
            WHERE d.kind = 'borrowed'
              AND NOT (r.kind = 'spending' AND r.out_of_budget = 1)
        ) GROUP BY record_id;
        "#,
    )
    .map_err(|e| format!("create the debt view: {e}"))
}

/// Rebuilds `debts` with the three-kind CHECK and its `photo_path` column, as SQLite's
/// documented table-rebuild procedure says. `debt_payments` references `debts` by name, so its
/// rows stay linked.
fn rebuild_debts_table(conn: &Connection) -> Result<(), String> {
    // The pragma is a no-op inside a transaction, so it is set before one opens.
    let previous: i64 = conn
        .query_row("PRAGMA foreign_keys", [], |r| r.get(0))
        .map_err(|e| format!("read foreign_keys: {e}"))?;
    conn.execute_batch("PRAGMA foreign_keys = OFF")
        .map_err(|e| format!("disable foreign keys: {e}"))?;

    let rebuilt = (|| -> Result<(), String> {
        let tx = conn
            .unchecked_transaction()
            .map_err(|e| format!("begin debts rebuild: {e}"))?;
        tx.execute_batch(
            r#"
            CREATE TABLE debts_new (
                id TEXT PRIMARY KEY,
                record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
                person_id TEXT NOT NULL REFERENCES people(id),
                kind TEXT NOT NULL CHECK (kind IN ('lent', 'reimbursement', 'borrowed')),
                amount_satang INTEGER NOT NULL CHECK (amount_satang > 0),
                forgiven_at TEXT,
                photo_path TEXT,
                created_at TEXT NOT NULL
            );
            INSERT INTO debts_new (id, record_id, person_id, kind, amount_satang, forgiven_at, photo_path, created_at)
                SELECT id, record_id, person_id, kind, amount_satang, forgiven_at, photo_path, created_at
                FROM debts;
            DROP TABLE debts;
            ALTER TABLE debts_new RENAME TO debts;
            CREATE INDEX IF NOT EXISTS idx_debts_record ON debts(record_id);
            CREATE INDEX IF NOT EXISTS idx_debts_person ON debts(person_id);
            "#,
        )
        .map_err(|e| format!("rebuild debts: {e}"))?;
        // Nothing may commit with a debt or payment whose foreign key no longer resolves. The
        // check covers only these two tables, so an unrelated dangling key elsewhere cannot
        // block the rebuild.
        let broken: i64 = tx
            .query_row(
                "SELECT (SELECT COUNT(*) FROM pragma_foreign_key_check('debts'))
                      + (SELECT COUNT(*) FROM pragma_foreign_key_check('debt_payments'))",
                [],
                |r| r.get(0),
            )
            .map_err(|e| format!("check rebuilt debts: {e}"))?;
        if broken > 0 {
            return Err(format!("rebuilt debts left {broken} broken foreign keys"));
        }
        tx.commit().map_err(|e| format!("commit debts rebuild: {e}"))
    })();

    // Restore the previous setting whether the rebuild worked or rolled back.
    let _ = conn.execute_batch(&format!(
        "PRAGMA foreign_keys = {}",
        if previous != 0 { "ON" } else { "OFF" }
    ));
    rebuilt
}

fn now_rfc3339() -> String {
    Local::now().to_rfc3339()
}

/// The computed Summary entries that carry the non-budget part (ADR 0013, ADR 0015, ADR 0019).
pub const NON_BUDGET_LENT: &str = "nonbudget:lent";
pub const NON_BUDGET_REIMBURSEMENT: &str = "nonbudget:reimbursement";
pub const NON_BUDGET_PAYBACK: &str = "nonbudget:payback";
pub const NON_BUDGET_BORROWED: &str = "nonbudget:borrowed";
pub const NON_BUDGET_REPAYMENT: &str = "nonbudget:repayment";
/// A spending record the person set outside the budget by hand (ADR 0019).
pub const NON_BUDGET_MANUAL: &str = "nonbudget:manual";

/// The label, icon and colour of one computed non-budget entry.
pub(crate) fn non_budget_meta(id: &str) -> Option<(&'static str, &'static str, &'static str, &'static str)> {
    match id {
        NON_BUDGET_LENT => Some(("Lent", "ให้ยืม", "hand-coins", "#94a3b8")),
        NON_BUDGET_REIMBURSEMENT => Some(("To reimburse", "รอเบิกคืน", "briefcase", "#a1a1aa")),
        NON_BUDGET_PAYBACK => Some(("Paid back", "ได้เงินคืน", "rotate-ccw", "#94a3b8")),
        NON_BUDGET_BORROWED => Some(("Borrowed", "ยืมมา", "hand-coins", "#94a3b8")),
        NON_BUDGET_REPAYMENT => Some(("Paid back", "คืนเงินแล้ว", "rotate-ccw", "#a1a1aa")),
        NON_BUDGET_MANUAL => Some(("Not in budget", "นอกงบ", "eye-off", "#94a3b8")),
        _ => None,
    }
}

/// The direction a debt kind is owed in (ADR 0015). Direction is derived from the kind,
/// never stored.
pub(crate) fn debt_direction(kind: &str) -> &'static str {
    if kind == "borrowed" { "youOwe" } else { "owedToYou" }
}

/// A debt kind's record kind: `lent` and `reimbursement` belong to spending, `borrowed` to
/// income.
fn debt_record_kind(kind: &str) -> Option<&'static str> {
    match kind {
        "lent" | "reimbursement" => Some("spending"),
        "borrowed" => Some("income"),
        _ => None,
    }
}

/// A Person's phone: trimmed, empty is NULL, at most 32 characters of digits, spaces and
/// `+ - ( )` (ADR 0015).
fn clean_phone(value: Option<&str>) -> Result<Option<String>, String> {
    let Some(phone) = value.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    let valid = phone.chars().count() <= 32
        && phone
            .chars()
            .all(|c| c.is_ascii_digit() || matches!(c, ' ' | '+' | '-' | '(' | ')'));
    if !valid {
        return Err("invalid_phone".to_string());
    }
    Ok(Some(phone.to_string()))
}

/// A Person's note: trimmed, empty is NULL, at most 500 characters (ADR 0015).
fn clean_note(value: Option<&str>) -> Result<Option<String>, String> {
    let Some(note) = value.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    if note.chars().count() > 500 {
        return Err("invalid_note".to_string());
    }
    Ok(Some(note.to_string()))
}

/// A photo's relative path: NULL, or `photos/` and 1 to 64 of `[A-Za-z0-9_-]` then `.jpg`
/// (ADR 0015). The Android side owns the file; the engine stores the path only.
pub(crate) fn valid_photo_path(path: &str) -> bool {
    let Some(stem) = path.strip_prefix("photos/").and_then(|rest| rest.strip_suffix(".jpg")) else {
        return false;
    };
    let count = stem.chars().count();
    (1..=64).contains(&count)
        && stem
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn clean_photo_path(value: Option<&str>) -> Result<Option<String>, String> {
    let Some(path) = value.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    if !valid_photo_path(path) {
        return Err("invalid_photo".to_string());
    }
    Ok(Some(path.to_string()))
}

/// A debt's non-budget part (ADR 0013 rule 5): its amount, or what was paid on it once
/// forgiven. A forgiven remainder was never coming back, so it becomes own spending again.
pub(crate) fn non_budget_part(amount_satang: i64, paid_satang: i64, forgiven_at: Option<&str>) -> i64 {
    if forgiven_at.is_some() {
        paid_satang.clamp(0, amount_satang)
    } else {
        amount_satang
    }
}

pub(crate) fn debt_status(amount_satang: i64, paid_satang: i64, forgiven_at: Option<&str>) -> &'static str {
    if forgiven_at.is_some() {
        "forgiven"
    } else if amount_satang - paid_satang <= 0 {
        "paid"
    } else {
        "open"
    }
}

pub(crate) fn outstanding_of(amount_satang: i64, paid_satang: i64) -> i64 {
    (amount_satang - paid_satang).max(0)
}

/// A debt as the write paths need it: enough to check payments and order the allocation.
#[derive(Debug, Clone)]
pub(crate) struct DebtRow {
    pub id: String,
    pub record_id: String,
    pub person_id: String,
    pub kind: String,
    pub amount_satang: i64,
    pub paid_satang: i64,
    pub forgiven_at: Option<String>,
    pub created_at: String,
    pub record_date: String,
}

impl DebtRow {
    /// What a payment may still settle: nothing once the debt is let go, so a forgiven
    /// debt can never take a payback, an allocation or a balance check's payment.
    pub(crate) fn outstanding(&self) -> i64 {
        if self.forgiven_at.is_some() {
            return 0;
        }
        outstanding_of(self.amount_satang, self.paid_satang)
    }

    /// Oldest first: the debt's record date, then when the debt was written, then its id.
    fn fifo_cmp(&self, other: &Self) -> std::cmp::Ordering {
        self.record_date
            .cmp(&other.record_date)
            .then_with(|| self.created_at.cmp(&other.created_at))
            .then_with(|| self.id.cmp(&other.id))
    }
}

fn query_debts(conn: &Connection, where_sql: &str, param: &dyn rusqlite::ToSql) -> Result<Vec<DebtRow>, String> {
    let sql = format!(
        "SELECT d.id, d.record_id, d.person_id, d.kind, d.amount_satang,
                COALESCE((SELECT SUM(x.amount_satang) FROM debt_payments x WHERE x.debt_id = d.id), 0),
                d.forgiven_at, d.created_at, r.local_date
         FROM debts d JOIN records r ON r.id = d.record_id
         WHERE {where_sql}"
    );
    let mut stmt = conn.prepare(&sql).map_err(|e| format!("prepare debts: {e}"))?;
    let rows = stmt
        .query_map(params![param], |r| {
            Ok(DebtRow {
                id: r.get(0)?,
                record_id: r.get(1)?,
                person_id: r.get(2)?,
                kind: r.get(3)?,
                amount_satang: r.get(4)?,
                paid_satang: r.get(5)?,
                forgiven_at: r.get(6)?,
                created_at: r.get(7)?,
                record_date: r.get(8)?,
            })
        })
        .map_err(|e| format!("query debts: {e}"))?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

fn debts_for_record(conn: &Connection, record_id: &str) -> Result<Vec<DebtRow>, String> {
    query_debts(conn, "d.record_id = ?1", &record_id)
}

/// One debt by id, as the write paths need it.
pub(crate) fn debt_by_id(conn: &Connection, debt_id: &str) -> Result<Option<DebtRow>, String> {
    Ok(query_debts(conn, "d.id = ?1", &debt_id)?.into_iter().next())
}

fn payments_sum(conn: &Connection, record_id: &str) -> Result<i64, String> {
    conn.query_row(
        "SELECT COALESCE(SUM(amount_satang), 0) FROM debt_payments WHERE record_id = ?1",
        params![record_id],
        |r| r.get(0),
    )
    .map_err(|e| format!("sum paybacks: {e}"))
}

/// Fills `debts`, `non_budget_satang` and `payback` for a batch of records in a fixed
/// number of queries: the ids are one JSON parameter expanded with `json_each`.
pub fn attach(conn: &Connection, records: &mut [RecordItem]) -> Result<(), String> {
    if records.is_empty() {
        return Ok(());
    }
    let ids: Vec<String> = records.iter().map(|r| r.id.clone()).collect();
    let ids_json = serde_json::to_string(&ids).map_err(|e| e.to_string())?;

    let mut by_record: HashMap<String, Vec<crate::db::RecordDebt>> = HashMap::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT d.id, d.record_id, d.person_id, p.name, d.kind, d.amount_satang,
                        COALESCE((SELECT SUM(x.amount_satang) FROM debt_payments x WHERE x.debt_id = d.id), 0),
                        d.forgiven_at, d.photo_path
                 FROM debts d
                 JOIN people p ON p.id = d.person_id
                 WHERE d.record_id IN (SELECT value FROM json_each(?1))
                 ORDER BY d.created_at, d.id",
            )
            .map_err(|e| format!("prepare record debts: {e}"))?;
        let rows = stmt
            .query_map(params![ids_json], |r| {
                Ok((
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, i64>(5)?,
                    r.get::<_, i64>(6)?,
                    r.get::<_, Option<String>>(7)?,
                    r.get::<_, Option<String>>(8)?,
                ))
            })
            .map_err(|e| format!("query record debts: {e}"))?;
        for row in rows {
            let (record_id, id, person_id, person_name, kind, amount, paid, forgiven, photo_path) =
                row.map_err(|e| e.to_string())?;
            let debt = crate::db::RecordDebt {
                id,
                person_id,
                person_name,
                kind,
                amount_satang: amount,
                paid_satang: paid,
                outstanding_satang: outstanding_of(amount, paid),
                non_budget_satang: non_budget_part(amount, paid, forgiven.as_deref()),
                status: debt_status(amount, paid, forgiven.as_deref()).to_string(),
                photo_path,
            };
            by_record.entry(record_id).or_default().push(debt);
        }
    }

    // Every record's non-budget part comes from the one view (ADR 0013 rule 5, ADR 0015): its
    // debts' parts, plus a repayment's payments.
    let mut non_budget: HashMap<String, i64> = HashMap::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT record_id, non_budget_satang FROM record_non_budget
                 WHERE record_id IN (SELECT value FROM json_each(?1))",
            )
            .map_err(|e| format!("prepare non-budget parts: {e}"))?;
        let rows = stmt
            .query_map(params![ids_json], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))
            })
            .map_err(|e| format!("query non-budget parts: {e}"))?;
        for row in rows {
            let (record_id, part) = row.map_err(|e| e.to_string())?;
            non_budget.insert(record_id, part);
        }
    }

    let mut paybacks: HashMap<String, crate::db::RecordPayback> = HashMap::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT p.record_id, d.person_id, pe.name, SUM(p.amount_satang)
                 FROM debt_payments p
                 JOIN debts d ON d.id = p.debt_id
                 JOIN people pe ON pe.id = d.person_id
                 WHERE p.record_id IN (SELECT value FROM json_each(?1))
                 GROUP BY p.record_id, d.person_id, pe.name
                 ORDER BY p.record_id, d.person_id",
            )
            .map_err(|e| format!("prepare record paybacks: {e}"))?;
        let rows = stmt
            .query_map(params![ids_json], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    crate::db::RecordPayback {
                        person_id: r.get(1)?,
                        person_name: r.get(2)?,
                        allocated_satang: 0,
                    },
                    r.get::<_, i64>(3)?,
                ))
            })
            .map_err(|e| format!("query record paybacks: {e}"))?;
        for row in rows {
            let (record_id, mut payback, allocated) = row.map_err(|e| e.to_string())?;
            payback.allocated_satang = allocated;
            paybacks.entry(record_id).or_insert(payback);
        }
    }

    for record in records.iter_mut() {
        record.debts = by_record.remove(&record.id).unwrap_or_default();
        record.non_budget_satang = *non_budget.get(&record.id).unwrap_or(&0);
        record.payback = paybacks.remove(&record.id);
    }
    Ok(())
}

/// True when this record carries debts or pays any back, so a slip re-read must not rewrite
/// its kind or amount from under them.
pub fn has_debt_links(conn: &Connection, record_id: &str) -> bool {
    let linked: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM debts WHERE record_id = ?1
             UNION ALL
             SELECT 1 FROM debt_payments WHERE record_id = ?1
             LIMIT 1",
            params![record_id],
            |r| r.get(0),
        )
        .optional()
        .ok()
        .flatten();
    linked.is_some()
}

fn person_exists(conn: &Connection, id: &str) -> Result<bool, String> {
    conn.query_row("SELECT 1 FROM people WHERE id = ?1", params![id], |_| Ok(true))
        .optional()
        .map_err(|e| format!("check person: {e}"))
        .map(|row| row.unwrap_or(false))
}

fn person_by_id(conn: &Connection, id: &str) -> Result<Option<(String, bool)>, String> {
    conn.query_row(
        "SELECT name, archived FROM people WHERE id = ?1",
        params![id],
        |r| Ok((r.get::<_, String>(0)?, r.get::<_, i32>(1)? != 0)),
    )
    .optional()
    .map_err(|e| format!("query person: {e}"))
}

fn person_name(conn: &Connection, id: &str) -> Result<String, String> {
    person_by_id(conn, id)?
        .map(|(name, _)| name)
        .ok_or_else(|| "unknown_person".to_string())
}

/// Replaces a record's debts from `input.debts`, or refuses the write (ADR 0013, ADR 0015).
pub(crate) fn apply_debts(conn: &Connection, record_id: &str, input: &RecordInput) -> Result<(), String> {
    let existing = debts_for_record(conn, record_id)?;
    let amount = input.amount_satang;
    // A record is either a debt carrier or a payback / repayment, never both.
    let links_payback = matches!(input.payback.as_ref(), Some(PaybackLink { person_id: Some(_) }));
    if links_payback && !existing.is_empty() {
        return Err("payback_with_debts".to_string());
    }

    match input.debts.as_ref() {
        None => {
            // Keeping the debts means the record's kind may not move to the other direction.
            let fits = existing
                .iter()
                .all(|row| debt_record_kind(&row.kind) == Some(input.kind.as_str()));
            if !existing.is_empty() && !fits {
                return Err("debts_need_spending".to_string());
            }
            let sum: i64 = existing.iter().map(|d| d.amount_satang).sum();
            if amount < sum {
                return Err("debts_exceed_amount".to_string());
            }
            Ok::<(), String>(())
        }
        Some(list) => {
            if !list.is_empty()
                && (links_payback || payments_sum(conn, record_id)? > 0) {
                    return Err("payback_with_debts".to_string());
                }
            // A transfer carries no debts; a debt's kind decides the record kind it fits.
            if input.kind == "transfer" && !list.is_empty() {
                return Err("debts_need_spending".to_string());
            }
            let mut sum = 0i64;
            for debt in list {
                if debt_record_kind(&debt.kind).is_none() || debt.amount_satang <= 0 {
                    return Err("invalid_debt".to_string());
                }
                if debt_record_kind(&debt.kind) != Some(input.kind.as_str()) {
                    return Err("debt_kind_mismatch".to_string());
                }
                if !person_exists(conn, &debt.person_id)? {
                    return Err("unknown_person".to_string());
                }
                sum += debt.amount_satang;
            }
            if sum > amount {
                return Err("debts_exceed_amount".to_string());
            }

            let mut keep: Vec<String> = Vec::new();
            for debt in list {
                // A listed debt takes the listed photo, absent counted as NULL, so the record
                // sheet sends each debt's current photo back.
                let photo_path = clean_photo_path(debt.photo_path.as_deref())?;
                let current = debt
                    .id
                    .as_deref()
                    .and_then(|id| existing.iter().find(|row| row.id == id));
                match current {
                    Some(row) => {
                        // A debt keeps its direction: its payments belong to a payback or a
                        // repayment, and flipping the kind would hand them to the other side.
                        if debt_direction(&row.kind) != debt_direction(&debt.kind) {
                            return Err("debt_kind_mismatch".to_string());
                        }
                        if debt.amount_satang < row.paid_satang {
                            return Err("debt_has_paybacks".to_string());
                        }
                        conn.execute(
                            "UPDATE debts SET person_id = ?2, kind = ?3, amount_satang = ?4, photo_path = ?5
                             WHERE id = ?1",
                            params![row.id, debt.person_id, debt.kind, debt.amount_satang, photo_path],
                        )
                        .map_err(|e| format!("update debt: {e}"))?;
                        keep.push(row.id.clone());
                    }
                    None => {
                        let id = Uuid::now_v7().to_string();
                        conn.execute(
                            "INSERT INTO debts (id, record_id, person_id, kind, amount_satang, forgiven_at, photo_path, created_at)
                             VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6, ?7)",
                            params![id, record_id, debt.person_id, debt.kind, debt.amount_satang, photo_path, now_rfc3339()],
                        )
                        .map_err(|e| format!("insert debt: {e}"))?;
                        keep.push(id);
                    }
                }
            }
            for row in &existing {
                if keep.contains(&row.id) {
                    continue;
                }
                if row.paid_satang > 0 {
                    return Err("debt_has_paybacks".to_string());
                }
                conn.execute("DELETE FROM debts WHERE id = ?1", params![row.id])
                    .map_err(|e| format!("delete debt: {e}"))?;
            }
            Ok(())
        }
    }?;

    // An income record that carries borrowed debts always counts as income: its borrowed part
    // is what stays out, and the rest (if any) is real income (ADR 0015 rule 2).
    if input.kind == "income" {
        let borrowed: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM debts WHERE record_id = ?1 AND kind = 'borrowed'",
                params![record_id],
                |r| r.get(0),
            )
            .map_err(|e| format!("count borrowed debts: {e}"))?;
        if borrowed > 0 {
            conn.execute("UPDATE records SET counts_as_income = 1 WHERE id = ?1", params![record_id])
                .map_err(|e| format!("mark borrowed income: {e}"))?;
        }
    }
    Ok(())
}

/// The Person's open debts, newest payment allocation first: oldest record first.
pub(crate) fn open_debts_for_person(conn: &Connection, person_id: &str) -> Result<Vec<DebtRow>, String> {
    let mut rows = query_debts(conn, "d.person_id = ?1 AND d.forgiven_at IS NULL", &person_id)?;
    rows.retain(|row| row.outstanding() > 0);
    rows.sort_by(DebtRow::fifo_cmp);
    Ok(rows)
}

/// Writes one payment per allocation, skipping a zero amount.
fn write_payments(
    conn: &Connection,
    record_id: &str,
    allocations: &[(String, i64)],
) -> Result<(), String> {
    let now = now_rfc3339();
    for (debt_id, amount) in allocations {
        if *amount <= 0 {
            continue;
        }
        conn.execute(
            "INSERT INTO debt_payments (id, debt_id, record_id, amount_satang, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![Uuid::now_v7().to_string(), debt_id, record_id, amount, now],
        )
        .map_err(|e| format!("insert debt payment: {e}"))?;
    }
    Ok(())
}

/// Allocates `amount` over the given debts in order, each `min(outstanding, left)`.
pub(crate) fn allocate(debts: &[DebtRow], amount: i64) -> Vec<(String, i64)> {
    let mut left = amount.max(0);
    let mut out = Vec::new();
    for debt in debts {
        if left <= 0 {
            break;
        }
        let take = debt.outstanding().min(left);
        if take > 0 {
            out.push((debt.id.clone(), take));
            left -= take;
        }
    }
    out
}

/// The Person's open debts in one direction, oldest first (ADR 0015).
pub(crate) fn open_debts_for_person_in(
    conn: &Connection,
    person_id: &str,
    direction: &str,
) -> Result<Vec<DebtRow>, String> {
    let mut rows = open_debts_for_person(conn, person_id)?;
    rows.retain(|row| debt_direction(&row.kind) == direction);
    Ok(rows)
}

/// Deletes the payments that no longer fit the record's kind (ADR 0015): an income record pays
/// debts owed to the person, a spending record repays borrowed debts, and a transfer has none.
fn delete_payments_that_no_longer_fit(
    conn: &Connection,
    record_id: &str,
    record_kind: &str,
) -> Result<(), String> {
    let mut stmt = conn
        .prepare(
            "SELECT p.id, d.kind FROM debt_payments p JOIN debts d ON d.id = p.debt_id
             WHERE p.record_id = ?1",
        )
        .map_err(|e| format!("prepare payment kinds: {e}"))?;
    let rows = stmt
        .query_map(params![record_id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })
        .map_err(|e| format!("query payment kinds: {e}"))?;
    let mut stale = Vec::new();
    for row in rows {
        let (payment_id, debt_kind) = row.map_err(|e| e.to_string())?;
        let fits = match record_kind {
            "income" => debt_direction(&debt_kind) == "owedToYou",
            "spending" => debt_direction(&debt_kind) == "youOwe",
            _ => false,
        };
        if !fits {
            stale.push(payment_id);
        }
    }
    for payment_id in stale {
        conn.execute("DELETE FROM debt_payments WHERE id = ?1", params![payment_id])
            .map_err(|e| format!("delete mismatched payment: {e}"))?;
    }
    Ok(())
}

/// Applies `input.payback` to a record that was just written (ADR 0013, ADR 0015).
pub(crate) fn apply_payback(conn: &Connection, record_id: &str, input: &RecordInput) -> Result<(), String> {
    match input.payback.as_ref() {
        None => {
            // A record keeps only payments that fit its kind; a changed kind drops the rest.
            delete_payments_that_no_longer_fit(conn, record_id, &input.kind)?;
            // When the amount drops below the payments' sum, the newest are trimmed first.
            if matches!(input.kind.as_str(), "income" | "spending") {
                let paid = payments_sum(conn, record_id)?;
                if paid > input.amount_satang {
                    trim_payments(conn, record_id, input.amount_satang)?;
                }
            }
            Ok(())
        }
        Some(PaybackLink { person_id: None }) => {
            conn.execute("DELETE FROM debt_payments WHERE record_id = ?1", params![record_id])
                .map_err(|e| format!("delete payback rows: {e}"))?;
            Ok(())
        }
        Some(PaybackLink { person_id: Some(person) }) => {
            // A transfer is neither a payback nor a repayment.
            if input.kind == "transfer" {
                return Err("payback_needs_income".to_string());
            }
            if !person_exists(conn, person)? {
                return Err("unknown_person".to_string());
            }
            // An income payback never counts as income; a repayment leaves the record alone.
            let direction = if input.kind == "income" {
                conn.execute(
                    "UPDATE records SET counts_as_income = 0 WHERE id = ?1",
                    params![record_id],
                )
                .map_err(|e| format!("mark payback: {e}"))?;
                "owedToYou"
            } else {
                "youOwe"
            };
            let allocations =
                payback_allocation(conn, record_id, person, direction, input.amount_satang)?;
            reconcile_payments(conn, record_id, &allocations)
        }
    }
}

/// The savepoint `payback_allocation` opens and rolls back.
const ALLOCATION_SAVEPOINT: &str = "payback_allocation";

/// The id of a payment of `record_id` to `debt_id` (#1415). A UUIDv8 of the pair, so two phones
/// that allocate the same record to the same debt write one payment (ADR 0023).
fn payment_id(record_id: &str, debt_id: &str) -> String {
    crate::db::stable_uuid_v8("openjot.debt-payment", &[record_id, debt_id])
}

/// The allocation a payback of `amount` makes over the Person's open debts in `direction`, as if
/// the record's own payments were not there. They are deleted inside a savepoint, the debts are
/// read, and the savepoint is rolled back. The rollback also undoes the triggers' writes to
/// `sync_rows`, `sync_field_clocks` and `sync_clock` (ADR 0023), so the read leaves no tombstone
/// and no tick behind.
fn payback_allocation(
    conn: &Connection,
    record_id: &str,
    person_id: &str,
    direction: &str,
    amount: i64,
) -> Result<Vec<(String, i64)>, String> {
    conn.execute_batch(&format!("SAVEPOINT {ALLOCATION_SAVEPOINT}"))
        .map_err(|e| format!("begin payback allocation: {e}"))?;
    let allocation = (|| -> Result<Vec<(String, i64)>, String> {
        conn.execute("DELETE FROM debt_payments WHERE record_id = ?1", params![record_id])
            .map_err(|e| format!("delete payback rows: {e}"))?;
        let debts = open_debts_for_person_in(conn, person_id, direction)?;
        Ok(allocate(&debts, amount))
    })();
    // Rolled back and released whether or not the read worked, so the caller's transaction goes on.
    conn.execute_batch(&format!(
        "ROLLBACK TO SAVEPOINT {ALLOCATION_SAVEPOINT}; RELEASE SAVEPOINT {ALLOCATION_SAVEPOINT}"
    ))
    .map_err(|e| format!("roll back payback allocation: {e}"))?;
    allocation
}

/// One payment row, as the reconcile reads it.
struct PaymentRow {
    id: String,
    debt_id: String,
    amount_satang: i64,
}

/// The payments a record holds now, oldest first.
fn record_payments(conn: &Connection, record_id: &str) -> Result<Vec<PaymentRow>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, debt_id, amount_satang FROM debt_payments
             WHERE record_id = ?1 ORDER BY created_at, id",
        )
        .map_err(|e| format!("prepare record payments: {e}"))?;
    let rows = stmt
        .query_map(params![record_id], |r| {
            Ok(PaymentRow {
                id: r.get(0)?,
                debt_id: r.get(1)?,
                amount_satang: r.get(2)?,
            })
        })
        .map_err(|e| format!("query record payments: {e}"))?;
    let mut payments = Vec::new();
    for row in rows {
        payments.push(row.map_err(|e| e.to_string())?);
    }
    Ok(payments)
}

/// Makes the record's payments match `allocations`, writing only what changed (#1415). A payment
/// whose debt and amount are both wanted is kept and not touched. A payment whose debt is wanted
/// at another amount is updated in place, so it keeps its id. A payment no allocation wants is
/// deleted. A wanted debt left with no payment gets a new one under its fixed id.
fn reconcile_payments(
    conn: &Connection,
    record_id: &str,
    allocations: &[(String, i64)],
) -> Result<(), String> {
    let mut current = record_payments(conn, record_id)?;
    let mut unmatched: Vec<(&str, i64)> = Vec::new();
    for (debt_id, amount) in allocations.iter().filter(|(_, amount)| *amount > 0) {
        match current
            .iter()
            .position(|p| p.debt_id == *debt_id && p.amount_satang == *amount)
        {
            Some(index) => {
                current.remove(index);
            }
            None => unmatched.push((debt_id.as_str(), *amount)),
        }
    }
    let mut inserts: Vec<(&str, i64)> = Vec::new();
    for (debt_id, amount) in unmatched {
        match current.iter().position(|p| p.debt_id == debt_id) {
            Some(index) => {
                let payment = current.remove(index);
                conn.execute(
                    "UPDATE debt_payments SET amount_satang = ?2 WHERE id = ?1",
                    params![payment.id, amount],
                )
                .map_err(|e| format!("update debt payment: {e}"))?;
            }
            None => inserts.push((debt_id, amount)),
        }
    }
    for payment in current {
        conn.execute("DELETE FROM debt_payments WHERE id = ?1", params![payment.id])
            .map_err(|e| format!("delete debt payment: {e}"))?;
    }
    let now = now_rfc3339();
    for (debt_id, amount) in inserts {
        conn.execute(
            "INSERT INTO debt_payments (id, debt_id, record_id, amount_satang, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![payment_id(record_id, debt_id), debt_id, record_id, amount, now],
        )
        .map_err(|e| format!("insert debt payment: {e}"))?;
    }
    Ok(())
}

/// Drops the newest payments until their sum fits `amount`, newest debt first.
fn trim_payments(conn: &Connection, record_id: &str, amount: i64) -> Result<(), String> {
    let mut stmt = conn
        .prepare(
            "SELECT p.id, p.amount_satang
             FROM debt_payments p
             JOIN debts d ON d.id = p.debt_id
             JOIN records r ON r.id = d.record_id
             WHERE p.record_id = ?1
             ORDER BY r.local_date DESC, d.created_at DESC, p.created_at DESC, p.rowid DESC",
        )
        .map_err(|e| format!("prepare trim: {e}"))?;
    let rows = stmt
        .query_map(params![record_id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))
        })
        .map_err(|e| format!("query trim: {e}"))?;
    let mut payments = Vec::new();
    for row in rows {
        payments.push(row.map_err(|e| e.to_string())?);
    }
    let mut sum: i64 = payments.iter().map(|(_, amount)| *amount).sum();
    for (id, paid) in payments {
        if sum <= amount {
            break;
        }
        if sum - paid >= amount {
            conn.execute("DELETE FROM debt_payments WHERE id = ?1", params![id])
                .map_err(|e| format!("trim payment: {e}"))?;
            sum -= paid;
        } else {
            let keep = paid - (sum - amount);
            if keep <= 0 {
                conn.execute("DELETE FROM debt_payments WHERE id = ?1", params![id])
                    .map_err(|e| format!("trim payment: {e}"))?;
            } else {
                conn.execute(
                    "UPDATE debt_payments SET amount_satang = ?2 WHERE id = ?1",
                    params![id, keep],
                )
                .map_err(|e| format!("trim payment: {e}"))?;
            }
            sum = amount;
        }
    }
    Ok(())
}

/// Writes a payment record into a slot with exactly the given payments (the wallet's balance
/// reconcile path and `pay_back`), and returns it. An `owedToYou` payment is an income record
/// that does not count as income; a `youOwe` payment is a spending repayment (ADR 0015).
#[allow(clippy::too_many_arguments)]
fn write_debt_payment_record(
    conn: &Connection,
    person_id: &str,
    amount_satang: i64,
    payments: &[(String, i64)],
    direction: &str,
    account_id: Option<&str>,
    pocket_id: Option<&str>,
    local_date: &str,
    created_at: Option<&str>,
) -> Result<RecordItem, String> {
    let name = person_name(conn, person_id)?;
    let repayment = direction == "youOwe";
    let record = crate::db::upsert_record(
        conn,
        &RecordInput {
            out_of_budget: false,
            id: None,
            kind: if repayment { "spending" } else { "income" }.to_string(),
            amount_satang,
            local_date: local_date.to_string(),
            local_time: Some(Local::now().format("%H:%M").to_string()),
            account_id: account_id.map(str::to_string),
            category_id: None,
            payee_raw: Some(name),
            note: Some("Paid back".to_string()),
            tag_ids: Vec::new(),
            recurring_frequency: None,
            pocket_id: pocket_id.map(str::to_string),
            to_account_id: None,
            to_pocket_id: None,
            // A payback income record never counts as income; a spending repayment's flag is
            // stored as 1 by the record write either way.
            to_holding_id: None,
            units: None,
            counts_as_income: false,
            debts: None,
            payback: None,
            legs: None,
        },
    )?;
    write_payments(conn, &record.id, payments)?;
    if let Some(stamp) = created_at {
        conn.execute(
            "UPDATE records SET created_at = ?2, updated_at = ?2 WHERE id = ?1",
            params![record.id, stamp],
        )
        .map_err(|e| format!("stamp payment record: {e}"))?;
    }
    crate::db::get_record_by_id(conn, &record.id)?
        .ok_or_else(|| "payment record disappeared".to_string())
}

/// Writes an income record that pays back debts owed to the Person (ADR 0013).
#[allow(clippy::too_many_arguments)]
pub(crate) fn write_payback_record(
    conn: &Connection,
    person_id: &str,
    payments: &[(String, i64)],
    account_id: Option<&str>,
    pocket_id: Option<&str>,
    local_date: &str,
    created_at: Option<&str>,
) -> Result<RecordItem, String> {
    write_debt_payment_record(
        conn,
        person_id,
        payments.iter().map(|(_, amount)| *amount).sum(),
        payments,
        "owedToYou",
        account_id,
        pocket_id,
        local_date,
        created_at,
    )
}

/// Writes a spending record that repays the Person's borrowed debts (ADR 0015).
#[allow(clippy::too_many_arguments)]
pub(crate) fn write_repayment_record(
    conn: &Connection,
    person_id: &str,
    payments: &[(String, i64)],
    account_id: Option<&str>,
    pocket_id: Option<&str>,
    local_date: &str,
    created_at: Option<&str>,
) -> Result<RecordItem, String> {
    write_debt_payment_record(
        conn,
        person_id,
        payments.iter().map(|(_, amount)| *amount).sum(),
        payments,
        "youOwe",
        account_id,
        pocket_id,
        local_date,
        created_at,
    )
}

/// Writes the record that pays this Person's debts, in one transaction. Owed-to-you debts get
/// a payback income record; borrowed debts get a repayment spending record (ADR 0015).
pub fn pay_back(conn: &Connection, input: &PayBackInput) -> Result<RecordItem, String> {
    if input.amount_satang <= 0 {
        return Err("invalid_amount".to_string());
    }
    if !person_exists(conn, &input.person_id)? {
        return Err("unknown_person".to_string());
    }
    let requested = match input.direction.as_deref() {
        None => "owedToYou",
        Some(direction @ ("owedToYou" | "youOwe")) => direction,
        Some(_) => return Err("invalid_payback".to_string()),
    };
    let (targets, direction) = match input.debt_ids.as_ref() {
        Some(ids) if !ids.is_empty() => {
            let mut rows = Vec::new();
            let mut listed_direction: Option<&str> = None;
            for (index, id) in ids.iter().enumerate() {
                // A debt listed twice would be allocated twice, past what it owes.
                if ids[..index].contains(id) {
                    return Err("invalid_payback".to_string());
                }
                let found = query_debts(conn, "d.id = ?1", id)?
                    .into_iter()
                    .next()
                    .ok_or_else(|| "unknown_debt".to_string())?;
                if found.person_id != input.person_id {
                    return Err("unknown_debt".to_string());
                }
                let found_direction = debt_direction(&found.kind);
                // All of one payment's debts are owed in one direction.
                if listed_direction.is_some_and(|seen| seen != found_direction) {
                    return Err("invalid_payback".to_string());
                }
                listed_direction = Some(found_direction);
                rows.push(found);
            }
            // With listed ids their own direction decides; a direction the input names must
            // agree with it, so a "you owe" payment never writes a payback by mistake.
            let listed = listed_direction.unwrap_or(requested);
            if input.direction.is_some() && listed != requested {
                return Err("invalid_payback".to_string());
            }
            (rows, listed)
        }
        _ => (open_debts_for_person_in(conn, &input.person_id, requested)?, requested),
    };
    let outstanding: i64 = targets.iter().map(DebtRow::outstanding).sum();
    if outstanding <= 0 {
        return Err("nothing_owed".to_string());
    }

    let tx = if conn.is_autocommit() {
        Some(
            conn.unchecked_transaction()
                .map_err(|e| format!("begin pay back: {e}"))?,
        )
    } else {
        None
    };
    let db: &Connection = match tx.as_ref() {
        Some(tx) => tx,
        None => conn,
    };

    let allocations = allocate(&targets, input.amount_satang);
    let record = write_debt_payment_record(
        db,
        &input.person_id,
        input.amount_satang,
        &allocations,
        direction,
        input.account_id.as_deref().filter(|s| !s.is_empty()),
        input.pocket_id.as_deref().filter(|s| !s.is_empty()),
        &input.local_date,
        None,
    )?;

    if let Some(tx) = tx {
        tx.commit().map_err(|e| format!("commit pay back: {e}"))?;
    }
    crate::db::get_record_by_id(conn, &record.id)?
        .ok_or_else(|| "payment record disappeared".to_string())
}

fn debt_item(conn: &Connection, id: &str) -> Result<Option<DebtItem>, String> {
    let row = conn
        .query_row(
            "SELECT d.id, d.kind, d.amount_satang,
                    COALESCE((SELECT SUM(x.amount_satang) FROM debt_payments x WHERE x.debt_id = d.id), 0),
                    d.forgiven_at, d.created_at, d.person_id, p.name,
                    r.id, r.local_date, r.amount_satang, r.payee_raw, r.note, r.category_id,
                    r.account_id, r.pocket_id, d.photo_path
             FROM debts d
             JOIN people p ON p.id = d.person_id
             JOIN records r ON r.id = d.record_id
             WHERE d.id = ?1",
            params![id],
            |r| {
                let amount: i64 = r.get(2)?;
                let paid: i64 = r.get(3)?;
                let forgiven: Option<String> = r.get(4)?;
                let kind: String = r.get(1)?;
                Ok(DebtItem {
                    id: r.get(0)?,
                    direction: debt_direction(&kind).to_string(),
                    kind,
                    amount_satang: amount,
                    paid_satang: paid,
                    outstanding_satang: outstanding_of(amount, paid),
                    non_budget_satang: non_budget_part(amount, paid, forgiven.as_deref()),
                    status: debt_status(amount, paid, forgiven.as_deref()).to_string(),
                    forgiven_at: forgiven,
                    photo_path: r.get(16)?,
                    created_at: r.get(5)?,
                    person_id: r.get(6)?,
                    person_name: r.get(7)?,
                    record: DebtRecordRef {
                        id: r.get(8)?,
                        local_date: r.get(9)?,
                        amount_satang: r.get(10)?,
                        payee_raw: r.get(11)?,
                        note: r.get(12)?,
                        category_id: r.get(13)?,
                        account_id: r.get(14)?,
                        pocket_id: r.get(15)?,
                    },
                    payments: Vec::new(),
                })
            },
        )
        .optional()
        .map_err(|e| format!("query debt: {e}"))?;
    let Some(mut item) = row else {
        return Ok(None);
    };
    let mut stmt = conn
        .prepare(
            "SELECT p.record_id, r.local_date, p.amount_satang
             FROM debt_payments p JOIN records r ON r.id = p.record_id
             WHERE p.debt_id = ?1
             ORDER BY r.local_date ASC, p.created_at ASC",
        )
        .map_err(|e| format!("prepare debt payments: {e}"))?;
    let rows = stmt
        .query_map(params![id], |r| {
            Ok(DebtPaymentRef {
                record_id: r.get(0)?,
                local_date: r.get(1)?,
                amount_satang: r.get(2)?,
            })
        })
        .map_err(|e| format!("query debt payments: {e}"))?;
    for row in rows {
        item.payments.push(row.map_err(|e| e.to_string())?);
    }
    Ok(Some(item))
}

/// Sets or clears `forgiven_at` and returns the debt.
pub fn set_debt_forgiven(conn: &Connection, debt_id: &str, forgiven: bool) -> Result<DebtItem, String> {
    let stamp = if forgiven { Some(now_rfc3339()) } else { None };
    let updated = conn
        .execute(
            "UPDATE debts SET forgiven_at = ?2 WHERE id = ?1",
            params![debt_id, stamp],
        )
        .map_err(|e| format!("forgive debt: {e}"))?;
    if updated == 0 {
        return Err("unknown_debt".to_string());
    }
    debt_item(conn, debt_id)?.ok_or_else(|| "unknown_debt".to_string())
}

/// The people who owe money, most owed first.
pub fn list_people(conn: &Connection) -> Result<Vec<PersonItem>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, name, contact_key, phone, note, photo_path, archived
             FROM people WHERE archived = 0",
        )
        .map_err(|e| format!("prepare people: {e}"))?;
    let rows = stmt
        .query_map([], |r| {
            Ok(PersonItem {
                id: r.get(0)?,
                name: r.get(1)?,
                contact_key: r.get(2)?,
                phone: r.get(3)?,
                note: r.get(4)?,
                photo_path: r.get(5)?,
                archived: r.get::<_, i32>(6)? != 0,
                open_satang: 0,
                open_count: 0,
                you_owe_satang: 0,
                you_owe_count: 0,
                last_kind: None,
            })
        })
        .map_err(|e| format!("query people: {e}"))?;
    let mut people = Vec::new();
    for row in rows {
        people.push(row.map_err(|e| e.to_string())?);
    }

    let debts = query_debts(conn, "1 = ?1", &1)?;
    let mut latest: HashMap<String, (String, String)> = HashMap::new();
    for debt in &debts {
        let open = debt.forgiven_at.is_none() && debt.outstanding() > 0;
        for person in people.iter_mut().filter(|p| p.id == debt.person_id) {
            if open && debt_direction(&debt.kind) == "youOwe" {
                person.you_owe_satang += debt.outstanding();
                person.you_owe_count += 1;
            } else if open {
                person.open_satang += debt.outstanding();
                person.open_count += 1;
            }
        }
        match latest.get(&debt.person_id) {
            Some((created, _)) if created >= &debt.created_at => {}
            _ => {
                latest.insert(debt.person_id.clone(), (debt.created_at.clone(), debt.kind.clone()));
            }
        }
    }
    for person in people.iter_mut() {
        person.last_kind = latest.get(&person.id).map(|(_, kind)| kind.clone());
    }
    people.sort_by(|a, b| {
        b.open_satang
            .cmp(&a.open_satang)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(people)
}

/// The Person most likely to owe a new spending record back (ADR 0019): the person on the
/// most recent debt whose record has the same payee, compared trimmed and without case;
/// else the person on the most recent debt overall. Paid and forgiven debts are history too.
pub fn suggest_debt_person(conn: &Connection, payee: Option<&str>) -> Result<Option<String>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT d.person_id, r.payee_raw
             FROM debts d
             JOIN records r ON r.id = d.record_id
             JOIN people p ON p.id = d.person_id
             WHERE p.archived = 0
             ORDER BY d.created_at DESC, d.id DESC",
        )
        .map_err(|e| format!("prepare debt people: {e}"))?;
    let rows = stmt
        .query_map([], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?))
        })
        .map_err(|e| format!("query debt people: {e}"))?;
    let wanted = payee
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_lowercase);
    let mut most_recent = None;
    for row in rows {
        let (person_id, record_payee) = row.map_err(|e| e.to_string())?;
        if most_recent.is_none() {
            most_recent = Some(person_id.clone());
        }
        if let Some(wanted) = wanted.as_deref() {
            let same = record_payee
                .as_deref()
                .map(str::trim)
                .is_some_and(|value| value.to_lowercase() == wanted);
            if same {
                return Ok(Some(person_id));
            }
        }
    }
    Ok(most_recent)
}

fn person_item(conn: &Connection, id: &str) -> Result<PersonItem, String> {
    let (name, contact_key, phone, note, photo_path, archived) = conn
        .query_row(
            "SELECT name, contact_key, phone, note, photo_path, archived FROM people WHERE id = ?1",
            params![id],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, Option<String>>(2)?,
                    r.get::<_, Option<String>>(3)?,
                    r.get::<_, Option<String>>(4)?,
                    r.get::<_, i32>(5)? != 0,
                ))
            },
        )
        .map_err(|_| "unknown_person".to_string())?;
    let debts = query_debts(conn, "d.person_id = ?1", &id)?;
    let mut open_satang = 0;
    let mut open_count = 0;
    let mut you_owe_satang = 0;
    let mut you_owe_count = 0;
    let mut last_kind = None;
    let mut latest: Option<String> = None;
    for debt in &debts {
        if debt.forgiven_at.is_none() && debt.outstanding() > 0 {
            if debt_direction(&debt.kind) == "youOwe" {
                you_owe_satang += debt.outstanding();
                you_owe_count += 1;
            } else {
                open_satang += debt.outstanding();
                open_count += 1;
            }
        }
        if latest.as_ref().is_none_or(|stamp| stamp <= &debt.created_at) {
            latest = Some(debt.created_at.clone());
            last_kind = Some(debt.kind.clone());
        }
    }
    Ok(PersonItem {
        id: id.to_string(),
        name,
        contact_key,
        phone,
        note,
        photo_path,
        archived,
        open_satang,
        open_count,
        you_owe_satang,
        you_owe_count,
        last_kind,
    })
}

/// Saves a Person, reusing one by contact key or name when no id is given.
pub fn save_person(conn: &Connection, input: &PersonInput) -> Result<PersonItem, String> {
    let name = input.name.trim();
    let char_count = name.chars().count();
    if char_count == 0 || char_count > 60 {
        return Err("invalid_name".to_string());
    }
    let contact_key = input
        .contact_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let phone = clean_phone(input.phone.as_deref())?;
    let note = clean_note(input.note.as_deref())?;
    let photo_path = clean_photo_path(input.photo_path.as_deref())?;

    if let Some(id) = input.id.as_deref().filter(|s| !s.is_empty()) {
        if person_by_id(conn, id)?.is_none() {
            return Err("unknown_person".to_string());
        }
        // With an id the input replaces all three contact fields; absent counts as NULL.
        conn.execute(
            // A rename without a contact key keeps the person's link to their contact.
            "UPDATE people SET name = ?2, contact_key = COALESCE(?3, contact_key),
                    phone = ?4, note = ?5, photo_path = ?6
             WHERE id = ?1",
            params![id, name, contact_key, phone, note, photo_path],
        )
        .map_err(|e| format!("update person: {e}"))?;
        return person_item(conn, id);
    }

    if let Some(key) = contact_key.as_deref() {
        let existing: Option<String> = conn
            .query_row(
                "SELECT id FROM people WHERE archived = 0 AND contact_key = ?1 LIMIT 1",
                params![key],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| format!("find person: {e}"))?;
        if let Some(id) = existing {
            // A reused Person keeps their values and only gains the ones they lack.
            conn.execute(
                "UPDATE people SET name = ?2,
                        phone = COALESCE(phone, ?3), note = COALESCE(note, ?4),
                        photo_path = COALESCE(photo_path, ?5)
                 WHERE id = ?1",
                params![id, name, phone, note, photo_path],
            )
            .map_err(|e| format!("update person: {e}"))?;
            return person_item(conn, &id);
        }
    }
    // Compared in Rust, not with SQLite's `lower`, which folds ASCII only.
    let existing: Option<String> = {
        let mut stmt = conn
            .prepare("SELECT id, name FROM people WHERE archived = 0")
            .map_err(|e| format!("find person: {e}"))?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| format!("find person: {e}"))?;
        let wanted = name.to_lowercase();
        let mut found = None;
        for row in rows {
            let (id, stored) = row.map_err(|e| e.to_string())?;
            if stored.to_lowercase() == wanted {
                found = Some(id);
                break;
            }
        }
        found
    };
    if let Some(id) = existing {
        conn.execute(
            "UPDATE people SET contact_key = COALESCE(?2, contact_key),
                    phone = COALESCE(phone, ?3), note = COALESCE(note, ?4),
                    photo_path = COALESCE(photo_path, ?5)
             WHERE id = ?1",
            params![id, contact_key, phone, note, photo_path],
        )
        .map_err(|e| format!("update person: {e}"))?;
        return person_item(conn, &id);
    }

    let id = Uuid::now_v7().to_string();
    conn.execute(
        "INSERT INTO people (id, name, contact_key, phone, note, photo_path, archived, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7)",
        params![id, name, contact_key, phone, note, photo_path, now_rfc3339()],
    )
    .map_err(|e| format!("insert person: {e}"))?;
    person_item(conn, &id)
}

/// Hides a Person from the pickers, refused while they still owe something.
pub fn archive_person(conn: &Connection, id: &str) -> Result<(), String> {
    if person_by_id(conn, id)?.is_none() {
        return Err("unknown_person".to_string());
    }
    let open = query_debts(conn, "d.person_id = ?1 AND d.forgiven_at IS NULL", &id)?
        .into_iter()
        .any(|row| row.outstanding() > 0);
    if open {
        return Err("person_has_open_debts".to_string());
    }
    conn.execute("UPDATE people SET archived = 1 WHERE id = ?1", params![id])
        .map_err(|e| format!("archive person: {e}"))?;
    Ok(())
}

/// The debts the Debts screen lists: "open" oldest first, "all" newest record first.
pub fn list_debts(conn: &Connection, status: &str) -> Result<Vec<DebtItem>, String> {
    let all = status == "all";
    let mut stmt = conn
        .prepare(
            "SELECT d.id, r.local_date
             FROM debts d
             JOIN records r ON r.id = d.record_id
             JOIN people p ON p.id = d.person_id
             WHERE ?1 = 'all'
                OR (d.forgiven_at IS NULL
                    AND d.amount_satang > COALESCE((SELECT SUM(x.amount_satang)
                                                    FROM debt_payments x
                                                    WHERE x.debt_id = d.id), 0))
             ORDER BY CASE WHEN ?1 = 'all' THEN 1 ELSE 0 END,
                      CASE WHEN ?1 = 'all' THEN NULL ELSE r.local_date END ASC,
                      CASE WHEN ?1 = 'all' THEN r.local_date ELSE NULL END DESC,
                      d.created_at ASC,
                      d.id ASC",
        )
        .map_err(|e| format!("prepare debt list: {e}"))?;
    let rows = stmt
        .query_map(params![if all { "all" } else { "open" }], |r| {
            r.get::<_, String>(0)
        })
        .map_err(|e| format!("query debt list: {e}"))?;
    let mut ids = Vec::new();
    for row in rows {
        ids.push(row.map_err(|e| e.to_string())?);
    }
    let mut out = Vec::new();
    for id in ids {
        if let Some(item) = debt_item(conn, &id)? {
            out.push(item);
        }
    }
    Ok(out)
}

/// The rows a backup keeps: every Person, debt and payment, stored fields only.
pub fn export_rows(conn: &Connection) -> Result<serde_json::Value, String> {
    let mut people = Vec::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT id, name, contact_key, phone, note, photo_path, archived, created_at
                 FROM people ORDER BY created_at",
            )
            .map_err(|e| format!("prepare people export: {e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok(serde_json::json!({
                    "id": r.get::<_, String>(0)?,
                    "name": r.get::<_, String>(1)?,
                    "contactKey": r.get::<_, Option<String>>(2)?,
                    "phone": r.get::<_, Option<String>>(3)?,
                    "note": r.get::<_, Option<String>>(4)?,
                    "photoPath": r.get::<_, Option<String>>(5)?,
                    "archived": r.get::<_, i32>(6)? != 0,
                    "createdAt": r.get::<_, String>(7)?,
                }))
            })
            .map_err(|e| format!("query people export: {e}"))?;
        for row in rows {
            people.push(row.map_err(|e| e.to_string())?);
        }
    }
    let mut debts = Vec::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT id, record_id, person_id, kind, amount_satang, forgiven_at, photo_path,
                        created_at
                 FROM debts ORDER BY created_at",
            )
            .map_err(|e| format!("prepare debts export: {e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok(serde_json::json!({
                    "id": r.get::<_, String>(0)?,
                    "recordId": r.get::<_, String>(1)?,
                    "personId": r.get::<_, String>(2)?,
                    "kind": r.get::<_, String>(3)?,
                    "amountSatang": r.get::<_, i64>(4)?,
                    "forgivenAt": r.get::<_, Option<String>>(5)?,
                    "photoPath": r.get::<_, Option<String>>(6)?,
                    "createdAt": r.get::<_, String>(7)?,
                }))
            })
            .map_err(|e| format!("query debts export: {e}"))?;
        for row in rows {
            debts.push(row.map_err(|e| e.to_string())?);
        }
    }
    let mut payments = Vec::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT id, debt_id, record_id, amount_satang, created_at
                 FROM debt_payments ORDER BY created_at",
            )
            .map_err(|e| format!("prepare payments export: {e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok(serde_json::json!({
                    "id": r.get::<_, String>(0)?,
                    "debtId": r.get::<_, String>(1)?,
                    "recordId": r.get::<_, String>(2)?,
                    "amountSatang": r.get::<_, i64>(3)?,
                    "createdAt": r.get::<_, String>(4)?,
                }))
            })
            .map_err(|e| format!("query payments export: {e}"))?;
        for row in rows {
            payments.push(row.map_err(|e| e.to_string())?);
        }
    }
    Ok(serde_json::json!({
        "people": people,
        "debts": debts,
        "debtPayments": payments,
    }))
}

/// The open-debt totals Home shows, all time and ignoring the account filter: what is still
/// owed to the person, and what the person still owes (ADR 0015).
pub(crate) struct OpenDebtTotals {
    pub open_count: i64,
    pub open_satang: i64,
    pub owe_count: i64,
    pub owe_satang: i64,
}

pub(crate) fn open_debt_totals(conn: &Connection) -> Result<OpenDebtTotals, String> {
    conn.query_row(
        "SELECT
            COALESCE(SUM(CASE WHEN direction = 'owedToYou' THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN direction = 'owedToYou' THEN outstanding ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN direction = 'youOwe' THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN direction = 'youOwe' THEN outstanding ELSE 0 END), 0)
         FROM (SELECT CASE WHEN d.kind = 'borrowed' THEN 'youOwe' ELSE 'owedToYou' END AS direction,
                      d.amount_satang - COALESCE((SELECT SUM(x.amount_satang)
                                                  FROM debt_payments x
                                                  WHERE x.debt_id = d.id), 0) AS outstanding
               FROM debts d WHERE d.forgiven_at IS NULL)
         WHERE outstanding > 0",
        [],
        |r| {
            Ok(OpenDebtTotals {
                open_count: r.get(0)?,
                open_satang: r.get(1)?,
                owe_count: r.get(2)?,
                owe_satang: r.get(3)?,
            })
        },
    )
    .map_err(|e| format!("open debt totals: {e}"))
}

/// Every photo file still in use: each Person's and each debt's photo path, sorted and
/// de-duplicated (ADR 0015). The Android side prunes any other file in `photos/`.
pub fn photo_paths_in_use(conn: &Connection) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT photo_path FROM people WHERE photo_path IS NOT NULL
             UNION
             SELECT photo_path FROM debts WHERE photo_path IS NOT NULL
             ORDER BY 1",
        )
        .map_err(|e| format!("prepare photo paths: {e}"))?;
    let rows = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| format!("query photo paths: {e}"))?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::analytics::{
        build_budgets, build_compare_payload, build_home_payload, build_summary_payload,
    };
    use crate::db::{RecordInput, get_record_by_id, init_db, upsert_record};
    use crate::wallet::{ReconcileBalanceInput, ReconcilePayback, reconcile_balance, slot_balance};
    use std::path::{Path, PathBuf};

    fn temp_db() -> (Connection, PathBuf) {
        let path = std::env::temp_dir().join(format!("openjot-debts-{}.sqlite3", Uuid::new_v4()));
        let conn = init_db(&path).expect("init db");
        (conn, path)
    }

    fn cleanup(path: &Path) {
        for suffix in ["", "-wal", "-shm"] {
            let mut file = path.as_os_str().to_os_string();
            file.push(suffix);
            let _ = std::fs::remove_file(file);
        }
    }

    fn today() -> String {
        Local::now().format("%Y-%m-%d").to_string()
    }

    fn days_ago(days: i64) -> String {
        (Local::now() - chrono::Duration::days(days))
            .format("%Y-%m-%d")
            .to_string()
    }

    fn person(conn: &Connection, name: &str) -> String {
        save_person(
            conn,
            &PersonInput {
                id: None,
                name: name.to_string(),
                contact_key: None,
                phone: None,
                note: None,
                photo_path: None,
            },
        )
        .expect("save person")
        .id
    }

    struct DebtSpec {
        person_id: String,
        kind: &'static str,
        amount: i64,
    }

    fn debt(person_id: &str, kind: &'static str, amount: i64) -> DebtSpec {
        DebtSpec {
            person_id: person_id.to_string(),
            kind,
            amount,
        }
    }

    fn input(kind: &str, amount: i64, date: &str, debts: Option<Vec<DebtSpec>>) -> RecordInput {
        RecordInput {
            out_of_budget: false,
            id: None,
            kind: kind.to_string(),
            amount_satang: amount,
            local_date: date.to_string(),
            local_time: None,
            account_id: Some("kbank".to_string()),
            category_id: Some("cat_food".to_string()),
            payee_raw: Some("Office".to_string()),
            note: None,
            tag_ids: Vec::new(),
            recurring_frequency: None,
            pocket_id: None,
            to_account_id: None,
            to_pocket_id: None,
            to_holding_id: None,
            units: None,
            counts_as_income: true,
            debts: debts.map(|list| {
                list.into_iter()
                    .map(|spec| crate::db::DebtInput {
                        id: None,
                        person_id: spec.person_id,
                        kind: spec.kind.to_string(),
                        amount_satang: spec.amount,
                        photo_path: None,
                    })
                    .collect()
            }),
            payback: None,
            legs: None,
        }
    }

    fn save_spending(
        conn: &Connection,
        amount: i64,
        date: &str,
        debts: Vec<DebtSpec>,
    ) -> Result<RecordItem, String> {
        upsert_record(conn, &input("spending", amount, date, Some(debts)))
    }

    fn insert_anchor(conn: &Connection, balance: i64, local_date: &str, set_at: &str) {
        conn.execute(
            "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
             VALUES (?1, 'kbank', NULL, ?2, ?3, ?4)",
            params![Uuid::new_v4().to_string(), balance, local_date, set_at],
        )
        .expect("insert anchor");
    }

    fn count_rows(conn: &Connection, table: &str) -> i64 {
        conn.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0))
            .expect("count rows")
    }

    fn debt_status_of(conn: &Connection, id: &str) -> String {
        debt_by_id(conn, id)
            .expect("debt")
            .expect("found")
            .status_of()
    }

    impl DebtRow {
        fn status_of(&self) -> String {
            debt_status(
                self.amount_satang,
                self.paid_satang,
                self.forgiven_at.as_deref(),
            )
            .to_string()
        }
    }

    fn pay(person: &str, amount: i64, date: &str, debts: Option<Vec<String>>) -> PayBackInput {
        PayBackInput {
            person_id: person.to_string(),
            debt_ids: debts,
            amount_satang: amount,
            account_id: Some("kbank".to_string()),
            pocket_id: None,
            local_date: date.to_string(),
            direction: None,
        }
    }

    fn category_amount(summary: &crate::analytics::SummaryPayload, id: &str) -> Option<i64> {
        summary
            .by_category
            .iter()
            .find(|row| row.category_id.as_deref() == Some(id))
            .map(|row| row.amount_satang)
    }

    #[test]
    fn init_db_twice_creates_the_debt_schema_once() {
        let path = std::env::temp_dir().join(format!("openjot-debts-{}.sqlite3", Uuid::new_v4()));
        {
            let conn = init_db(&path).expect("first init");
            for table in ["people", "debts", "debt_payments"] {
                let found: i64 = conn
                    .query_row(
                        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1",
                        params![table],
                        |r| r.get(0),
                    )
                    .unwrap();
                assert_eq!(found, 1, "{table} exists");
            }
            let view: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type = 'view' AND name = 'record_non_budget'",
                    [],
                    |r| r.get(0),
                )
                .unwrap();
            assert_eq!(view, 1);
        }
        let conn = init_db(&path).expect("second init is idempotent");
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_hand_marked_record_reads_back_out_of_budget_and_out_of_the_month() {
        // ADR 0019, rule 14: the same list query Home reads, and the month totals, both see
        // a budget amount of 0.
        let (conn, path) = temp_db();
        let mut rec = input("spending", 50_000, &today(), None);
        rec.out_of_budget = true;
        let saved = upsert_record(&conn, &rec).expect("save hand mark");
        println!(
            "saved out_of_budget={} non_budget_satang={}",
            saved.out_of_budget, saved.non_budget_satang
        );
        assert!(saved.out_of_budget);
        assert_eq!(saved.non_budget_satang, 50_000);

        let listed =
            crate::analytics::query_records_in_range(&conn, "1970-01-01", "2999-12-31", None)
                .expect("list records");
        let read = listed
            .iter()
            .find(|row| row.id == saved.id)
            .expect("record in list");
        println!(
            "list out_of_budget={} non_budget_satang={} budget_amount={}",
            read.out_of_budget,
            read.non_budget_satang,
            read.amount_satang - read.non_budget_satang
        );
        assert!(read.out_of_budget);
        assert_eq!(read.non_budget_satang, 50_000);
        assert_eq!(read.amount_satang - read.non_budget_satang, 0);

        let home = build_home_payload(&conn, 0, None).expect("home");
        println!(
            "home total_spending={} day_spending={}",
            home.total_spending_satang, home.day_groups[0].spending_satang
        );
        assert_eq!(home.total_spending_satang, 0);
        assert_eq!(home.day_groups[0].spending_satang, 0);

        let off = build_summary_payload(&conn, 0, "spending", None, false).expect("summary off");
        assert_eq!(off.spending_satang, 0);
        assert_eq!(category_amount(&off, NON_BUDGET_MANUAL), None);
        assert_eq!(category_amount(&off, "cat_food"), None);

        let on = build_summary_payload(&conn, 0, "spending", None, true).expect("summary on");
        assert_eq!(on.spending_satang, 50_000);
        assert_eq!(category_amount(&on, NON_BUDGET_MANUAL), None);
        // The hand mark keeps its own category, with the whole amount outside the budget.
        let food = on
            .by_category
            .iter()
            .find(|row| row.category_id.as_deref() == Some("cat_food"))
            .expect("food entry");
        assert_eq!(food.amount_satang, 50_000);
        assert_eq!(food.non_budget_satang, 50_000);
        assert_eq!(food.count, 1);
        assert!(!food.non_budget);

        // The mark is a spending rule: an income record ignores it.
        let mut income = input("income", 20_000, &today(), None);
        income.out_of_budget = true;
        let income = upsert_record(&conn, &income).expect("save income");
        assert!(!income.out_of_budget);
        cleanup(&path);
    }

    #[test]
    fn a_hand_marked_record_with_debts_counts_the_whole_amount_once() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let mut rec = input(
            "spending",
            120_000,
            &today(),
            Some(vec![debt(&ann, "lent", 40_000)]),
        );
        rec.out_of_budget = true;
        let saved = upsert_record(&conn, &rec).expect("save split hand mark");
        assert_eq!(saved.non_budget_satang, 120_000);
        assert_eq!(saved.debts[0].non_budget_satang, 40_000);

        let home = build_home_payload(&conn, 0, None).expect("home");
        assert_eq!(home.total_spending_satang, 0);
        let on = build_summary_payload(&conn, 0, "spending", None, true).expect("summary on");
        assert_eq!(category_amount(&on, NON_BUDGET_MANUAL), None);
        assert_eq!(category_amount(&on, NON_BUDGET_LENT), None);
        let food = on
            .by_category
            .iter()
            .find(|row| row.category_id.as_deref() == Some("cat_food"))
            .expect("food entry");
        assert_eq!(food.amount_satang, 120_000);
        assert_eq!(food.non_budget_satang, 120_000);
        assert_eq!(food.count, 1);
        assert!(!food.non_budget);

        let listed =
            crate::analytics::query_records_in_range(&conn, "1970-01-01", "2999-12-31", None)
                .expect("list records");
        let read = listed
            .iter()
            .find(|row| row.id == saved.id)
            .expect("record in list");
        assert_eq!(read.non_budget_satang, 120_000);
        cleanup(&path);
    }

    #[test]
    fn a_suggested_person_follows_the_payee_then_recency() {
        let (conn, path) = temp_db();
        assert_eq!(
            suggest_debt_person(&conn, Some("Office")).expect("empty history"),
            None
        );

        let ann = person(&conn, "Ann");
        let ben = person(&conn, "Ben");
        let mut office = input(
            "spending",
            10_000,
            &days_ago(2),
            Some(vec![debt(&ann, "lent", 10_000)]),
        );
        office.payee_raw = Some("  Office  ".to_string());
        let office = upsert_record(&conn, &office).expect("office record");
        let mut cafe = input(
            "spending",
            10_000,
            &today(),
            Some(vec![debt(&ben, "lent", 10_000)]),
        );
        cafe.payee_raw = Some("Cafe".to_string());
        let cafe = upsert_record(&conn, &cafe).expect("cafe record");
        // Pin the stamps, so recency is the test's and not the clock's.
        conn.execute(
            "UPDATE debts SET created_at = '2026-03-01T00:00:00' WHERE record_id = ?1",
            params![office.id],
        )
        .unwrap();
        conn.execute(
            "UPDATE debts SET created_at = '2026-03-02T00:00:00' WHERE record_id = ?1",
            params![cafe.id],
        )
        .unwrap();

        assert_eq!(
            suggest_debt_person(&conn, Some(" office ")).expect("payee match"),
            Some(ann)
        );
        assert_eq!(
            suggest_debt_person(&conn, Some("CAFE")).expect("payee match"),
            Some(ben.clone())
        );
        // An unknown payee falls to the most recent debt of all, and so does a missing one.
        assert_eq!(
            suggest_debt_person(&conn, Some("Unknown")).expect("fallback"),
            Some(ben.clone())
        );
        assert_eq!(
            suggest_debt_person(&conn, None).expect("fallback"),
            Some(ben)
        );
        cleanup(&path);
    }

    #[test]
    fn a_split_bill_counts_only_the_own_part_in_budget_totals() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let ben = person(&conn, "Ben");
        let saved = save_spending(
            &conn,
            120_000,
            &today(),
            vec![debt(&ann, "lent", 40_000), debt(&ben, "lent", 40_000)],
        )
        .expect("save split bill");
        assert_eq!(saved.non_budget_satang, 80_000);
        assert_eq!(saved.debts.len(), 2);

        let home = build_home_payload(&conn, 0, None).expect("home");
        assert_eq!(home.total_spending_satang, 40_000);
        assert_eq!(home.day_groups[0].spending_satang, 40_000);
        assert_eq!(home.open_debt_count, 2);
        assert_eq!(home.open_debt_satang, 80_000);

        let off = build_summary_payload(&conn, 0, "spending", None, false).expect("summary off");
        assert_eq!(off.spending_satang, 40_000);
        assert_eq!(category_amount(&off, "cat_food"), Some(40_000));
        assert_eq!(category_amount(&off, NON_BUDGET_LENT), None);

        let on = build_summary_payload(&conn, 0, "spending", None, true).expect("summary on");
        assert_eq!(on.spending_satang, 120_000);
        assert_eq!(category_amount(&on, NON_BUDGET_LENT), None);
        let food = on
            .by_category
            .iter()
            .find(|row| row.category_id.as_deref() == Some("cat_food"))
            .expect("food entry");
        assert_eq!(food.amount_satang, 120_000);
        assert_eq!(food.non_budget_satang, 80_000);
        assert_eq!(food.count, 1);
        assert!(!food.non_budget);
        cleanup(&path);
    }

    #[test]
    fn writes_refuse_bad_debts_and_bad_people() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");

        let err =
            save_spending(&conn, 100_000, &today(), vec![debt(&ann, "lent", 100_001)]).unwrap_err();
        assert_eq!(err, "debts_exceed_amount");

        let err =
            save_spending(&conn, 100_000, &today(), vec![debt(&ann, "gift", 1_000)]).unwrap_err();
        assert_eq!(err, "invalid_debt");

        let err = save_spending(
            &conn,
            100_000,
            &today(),
            vec![debt("nobody", "lent", 1_000)],
        )
        .unwrap_err();
        assert_eq!(err, "unknown_person");

        let err = upsert_record(
            &conn,
            &input(
                "income",
                100_000,
                &today(),
                Some(vec![debt(&ann, "lent", 1_000)]),
            ),
        )
        .unwrap_err();
        assert_eq!(err, "debt_kind_mismatch");

        let saved = save_spending(&conn, 100_000, &today(), vec![debt(&ann, "lent", 50_000)])
            .expect("saved");
        let debt_id = saved.debts[0].id.clone();

        let mut changed_kind = input("income", 100_000, &today(), None);
        changed_kind.id = Some(saved.id.clone());
        assert_eq!(
            upsert_record(&conn, &changed_kind).unwrap_err(),
            "debts_need_spending"
        );

        pay_back(
            &conn,
            &pay(&ann, 20_000, &today(), Some(vec![debt_id.clone()])),
        )
        .expect("pay back");
        assert_eq!(debt_status_of(&conn, &debt_id), "open");

        let mut lowered = input("spending", 100_000, &today(), None);
        lowered.id = Some(saved.id.clone());
        lowered.debts = Some(vec![crate::db::DebtInput {
            id: Some(debt_id.clone()),
            person_id: ann.clone(),
            kind: "lent".to_string(),
            amount_satang: 10_000,
            photo_path: None,
        }]);
        assert_eq!(
            upsert_record(&conn, &lowered).unwrap_err(),
            "debt_has_paybacks"
        );

        let mut dropped = input("spending", 100_000, &today(), Some(vec![]));
        dropped.id = Some(saved.id.clone());
        assert_eq!(
            upsert_record(&conn, &dropped).unwrap_err(),
            "debt_has_paybacks"
        );

        // A debt keeps its direction: re-saving the record as income cannot turn the paid lent
        // debt into a borrowed one, which would hand its payback to the other side (ADR 0015).
        let mut flipped = input("income", 100_000, &today(), None);
        flipped.id = Some(saved.id.clone());
        flipped.debts = Some(vec![crate::db::DebtInput {
            id: Some(debt_id.clone()),
            person_id: ann.clone(),
            kind: "borrowed".to_string(),
            amount_satang: 50_000,
            photo_path: None,
        }]);
        assert_eq!(
            upsert_record(&conn, &flipped).unwrap_err(),
            "debt_kind_mismatch"
        );

        // A named direction must agree with the listed debts: "you owe" never pays a lent debt.
        let mut contradicted = pay(&ann, 1_000, &today(), Some(vec![debt_id.clone()]));
        contradicted.direction = Some("youOwe".to_string());
        assert_eq!(
            pay_back(&conn, &contradicted).unwrap_err(),
            "invalid_payback"
        );
        assert_eq!(debt_status_of(&conn, &debt_id), "open");
        let kind: String = conn
            .query_row(
                "SELECT kind FROM debts WHERE id = ?1",
                params![debt_id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(kind, "lent");

        let err = save_person(
            &conn,
            &PersonInput {
                id: None,
                name: "  ".to_string(),
                contact_key: None,
                phone: None,
                note: None,
                photo_path: None,
            },
        )
        .unwrap_err();
        assert_eq!(err, "invalid_name");
        let err = save_person(
            &conn,
            &PersonInput {
                id: None,
                name: "x".repeat(61),
                contact_key: None,
                phone: None,
                note: None,
                photo_path: None,
            },
        )
        .unwrap_err();
        assert_eq!(err, "invalid_name");
        assert_eq!(
            archive_person(&conn, &ann).unwrap_err(),
            "person_has_open_debts"
        );

        // A transfer is neither a payback nor a repayment.
        let mut transfer_payback = input("transfer", 50_000, &today(), None);
        transfer_payback.payback = Some(crate::db::PaybackLink {
            person_id: Some(ann.clone()),
        });
        assert_eq!(
            upsert_record(&conn, &transfer_payback).unwrap_err(),
            "payback_needs_income"
        );

        // A balance check settles debts with at most the difference it found.
        let office = person(&conn, "Office");
        let owed = save_spending(
            &conn,
            100_000,
            &today(),
            vec![debt(&office, "reimbursement", 100_000)],
        )
        .expect("office debt");
        let office_debt = owed.debts[0].id.clone();
        insert_anchor(&conn, 100_000, &today(), &now_rfc3339());
        let reconcile = |paybacks: Vec<ReconcilePayback>| ReconcileBalanceInput {
            account_id: "kbank".to_string(),
            pocket_id: None,
            actual_satang: 170_000,
            local_date: today(),
            resolution: None,
            paybacks,
            expected_satang: None,
            counterpart_already_checked: false,
            adjustment_id: None,
            counterpart_adjustment_ids: Vec::new(),
        };
        let err = reconcile_balance(
            &conn,
            &reconcile(vec![ReconcilePayback {
                debt_id: office_debt.clone(),
                amount_satang: 80_000,
            }]),
        )
        .unwrap_err();
        assert_eq!(err, "paybacks_exceed_difference");
        let err = reconcile_balance(
            &conn,
            &reconcile(vec![ReconcilePayback {
                debt_id: "no-such-debt".to_string(),
                amount_satang: 1_000,
            }]),
        )
        .unwrap_err();
        assert_eq!(err, "unknown_debt");
        // The same debt twice: each half fits, together they would pay it past what it owes.
        let err = reconcile_balance(
            &conn,
            &reconcile(vec![
                ReconcilePayback {
                    debt_id: office_debt.clone(),
                    amount_satang: 30_000,
                },
                ReconcilePayback {
                    debt_id: office_debt.clone(),
                    amount_satang: 30_000,
                },
            ]),
        )
        .unwrap_err();
        assert_eq!(err, "invalid_payback");
        let err = reconcile_balance(
            &conn,
            &reconcile(vec![ReconcilePayback {
                debt_id: office_debt.clone(),
                amount_satang: 100_001,
            }]),
        )
        .unwrap_err();
        assert_eq!(err, "invalid_payback");
        cleanup(&path);
    }

    #[test]
    fn pay_back_pays_the_oldest_debts_first() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let older = save_spending(
            &conn,
            30_000,
            &days_ago(4),
            vec![debt(&ann, "lent", 30_000)],
        )
        .expect("older");
        let newer = save_spending(
            &conn,
            50_000,
            &days_ago(1),
            vec![debt(&ann, "lent", 50_000)],
        )
        .expect("newer");
        insert_anchor(&conn, 0, &today(), &now_rfc3339());

        let record = pay_back(&conn, &pay(&ann, 60_000, &today(), None)).expect("pay back");
        assert_eq!(record.kind, "income");
        assert!(!record.counts_as_income);
        let payback = record.payback.expect("linked payback");
        assert_eq!(payback.person_name, "Ann");
        assert_eq!(payback.allocated_satang, 60_000);

        let old_id = &older.debts[0].id;
        let new_id = &newer.debts[0].id;
        let old = debt_by_id(&conn, old_id).unwrap().unwrap();
        let new = debt_by_id(&conn, new_id).unwrap().unwrap();
        assert_eq!(old.paid_satang, 30_000);
        assert_eq!(old.outstanding(), 0);
        assert_eq!(debt_status_of(&conn, old_id), "paid");
        assert_eq!(new.paid_satang, 30_000);
        assert_eq!(new.outstanding(), 20_000);
        assert_eq!(debt_status_of(&conn, new_id), "open");

        let home = build_home_payload(&conn, 0, None).expect("home");
        assert_eq!(home.total_income_satang, 0);
        let wallet = slot_balance(&conn, "kbank", None).expect("slot");
        assert_eq!(wallet.balance_satang, Some(60_000));
        cleanup(&path);
    }

    #[test]
    fn a_saved_payback_link_allocates_and_clearing_it_removes_the_payments() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let owed = save_spending(
            &conn,
            80_000,
            &days_ago(2),
            vec![debt(&ann, "lent", 80_000)],
        )
        .expect("owed");
        let debt_id = owed.debts[0].id.clone();

        let mut income = input("income", 100_000, &today(), None);
        income.counts_as_income = false;
        income.payback = Some(crate::db::PaybackLink {
            person_id: Some(ann.clone()),
        });
        let saved = upsert_record(&conn, &income).expect("save payback");
        assert!(!saved.counts_as_income);
        let payback = saved.payback.expect("payback");
        assert_eq!(payback.allocated_satang, 80_000);
        assert_eq!(debt_status_of(&conn, &debt_id), "paid");

        let mut cleared = income;
        cleared.id = Some(saved.id.clone());
        cleared.counts_as_income = true;
        cleared.payback = Some(crate::db::PaybackLink { person_id: None });
        let cleared_record = upsert_record(&conn, &cleared).expect("clear payback");
        assert!(cleared_record.counts_as_income);
        assert!(cleared_record.payback.is_none());
        assert_eq!(cleared_record.debts.len(), 0);
        let reopened = debt_by_id(&conn, &debt_id).unwrap().unwrap();
        assert_eq!(reopened.paid_satang, 0);
        assert_eq!(debt_status_of(&conn, &debt_id), "open");
        cleanup(&path);
    }

    #[test]
    fn trimming_a_shrunk_payback_drops_the_newest_payment_first() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let older = save_spending(
            &conn,
            30_000,
            &days_ago(4),
            vec![debt(&ann, "lent", 30_000)],
        )
        .expect("older");
        let newer = save_spending(
            &conn,
            50_000,
            &days_ago(1),
            vec![debt(&ann, "lent", 50_000)],
        )
        .expect("newer");
        let record = pay_back(&conn, &pay(&ann, 60_000, &today(), None)).expect("pay back");

        let mut edited = input("income", 40_000, &today(), None);
        edited.id = Some(record.id.clone());
        edited.counts_as_income = false;
        edited.note = Some("Paid back".to_string());
        edited.payee_raw = Some("Ann".to_string());
        let saved = upsert_record(&conn, &edited).expect("shrink payback");
        assert_eq!(saved.payback.expect("payback").allocated_satang, 40_000);

        let old = debt_by_id(&conn, &older.debts[0].id).unwrap().unwrap();
        let new = debt_by_id(&conn, &newer.debts[0].id).unwrap().unwrap();
        assert_eq!(old.paid_satang, 30_000);
        assert_eq!(new.paid_satang, 10_000);
        cleanup(&path);
    }

    #[test]
    fn forgiving_a_debt_returns_its_unpaid_part_to_spending() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let owed =
            save_spending(&conn, 50_000, &today(), vec![debt(&ann, "lent", 50_000)]).expect("owed");
        let debt_id = owed.debts[0].id.clone();
        pay_back(
            &conn,
            &pay(&ann, 20_000, &today(), Some(vec![debt_id.clone()])),
        )
        .expect("pay back");

        let home = build_home_payload(&conn, 0, None).expect("home");
        assert_eq!(home.total_spending_satang, 0);

        let forgiven = set_debt_forgiven(&conn, &debt_id, true).expect("forgive");
        assert_eq!(forgiven.status, "forgiven");
        assert_eq!(forgiven.non_budget_satang, 20_000);
        let record = get_record_by_id(&conn, &owed.id).unwrap().unwrap();
        assert_eq!(record.non_budget_satang, 20_000);
        let home = build_home_payload(&conn, 0, None).expect("home after");
        assert_eq!(home.total_spending_satang, 30_000);

        let restored = set_debt_forgiven(&conn, &debt_id, false).expect("un-forgive");
        assert_eq!(restored.status, "open");
        assert_eq!(restored.non_budget_satang, 50_000);
        let home = build_home_payload(&conn, 0, None).expect("home restored");
        assert_eq!(home.total_spending_satang, 0);
        cleanup(&path);
    }

    #[test]
    fn deleting_records_cascades_debts_and_payments() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let owed = save_spending(
            &conn,
            80_000,
            &days_ago(3),
            vec![debt(&ann, "lent", 80_000)],
        )
        .expect("owed");
        let kept = save_spending(
            &conn,
            40_000,
            &days_ago(2),
            vec![debt(&ann, "lent", 40_000)],
        )
        .expect("kept");
        let paid = pay_back(
            &conn,
            &pay(&ann, 80_000, &today(), Some(vec![owed.debts[0].id.clone()])),
        )
        .expect("pay back");

        conn.execute("DELETE FROM records WHERE id = ?1", params![owed.id])
            .expect("delete spending");
        assert_eq!(
            count_rows(&conn, "debts"),
            1,
            "deleted record's debt is gone"
        );
        assert_eq!(
            count_rows(&conn, "debt_payments"),
            0,
            "its payments are gone"
        );
        let survivor = get_record_by_id(&conn, &paid.id)
            .unwrap()
            .expect("payback stays");
        assert_eq!(survivor.kind, "income");
        assert!(!survivor.counts_as_income);
        assert!(survivor.payback.is_none());

        pay_back(
            &conn,
            &pay(&ann, 40_000, &today(), Some(vec![kept.debts[0].id.clone()])),
        )
        .expect("pay kept");
        let payback_id: String = conn
            .query_row(
                "SELECT record_id FROM debt_payments WHERE debt_id = ?1",
                params![kept.debts[0].id],
                |r| r.get(0),
            )
            .expect("payment record");
        conn.execute("DELETE FROM records WHERE id = ?1", params![payback_id])
            .expect("delete payback");
        assert_eq!(count_rows(&conn, "debt_payments"), 0);
        let reopened = debt_by_id(&conn, &kept.debts[0].id).unwrap().unwrap();
        assert_eq!(reopened.outstanding(), 40_000);
        assert_eq!(debt_status_of(&conn, &kept.debts[0].id), "open");
        cleanup(&path);
    }

    #[test]
    fn reconciling_with_paybacks_writes_one_record_per_person() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let ben = person(&conn, "Ben");
        let ann_debt = save_spending(
            &conn,
            50_000,
            &days_ago(4),
            vec![debt(&ann, "lent", 50_000)],
        )
        .expect("ann");
        let ben_debt = save_spending(
            &conn,
            20_000,
            &days_ago(3),
            vec![debt(&ben, "lent", 20_000)],
        )
        .expect("ben");
        insert_anchor(&conn, 100_000, &today(), &now_rfc3339());

        reconcile_balance(
            &conn,
            &ReconcileBalanceInput {
                account_id: "kbank".to_string(),
                pocket_id: None,
                actual_satang: 170_000,
                local_date: today(),
                resolution: None,
                expected_satang: None,
                counterpart_already_checked: false,
                adjustment_id: None,
                counterpart_adjustment_ids: Vec::new(),
                paybacks: vec![
                    ReconcilePayback {
                        debt_id: ann_debt.debts[0].id.clone(),
                        amount_satang: 50_000,
                    },
                    ReconcilePayback {
                        debt_id: ben_debt.debts[0].id.clone(),
                        amount_satang: 20_000,
                    },
                ],
            },
        )
        .expect("first reconcile");
        assert_eq!(
            count_rows(&conn, "records"),
            4,
            "two spending records and two paybacks"
        );
        let payback_records: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM records WHERE kind = 'income' AND counts_as_income = 0 AND note = 'Paid back'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(payback_records, 2);
        let slot = slot_balance(&conn, "kbank", None).expect("slot");
        assert_eq!(slot.balance_satang, Some(170_000), "not double counted");
        cleanup(&path);

        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let ben = person(&conn, "Ben");
        let ann_debt = save_spending(
            &conn,
            50_000,
            &days_ago(4),
            vec![debt(&ann, "lent", 50_000)],
        )
        .expect("ann");
        let ben_debt = save_spending(
            &conn,
            20_000,
            &days_ago(3),
            vec![debt(&ben, "lent", 20_000)],
        )
        .expect("ben");
        insert_anchor(&conn, 100_000, &today(), &now_rfc3339());
        let before = count_rows(&conn, "records");
        reconcile_balance(
            &conn,
            &ReconcileBalanceInput {
                account_id: "kbank".to_string(),
                pocket_id: None,
                actual_satang: 180_000,
                expected_satang: None,
                counterpart_already_checked: false,
                adjustment_id: None,
                counterpart_adjustment_ids: Vec::new(),
                local_date: today(),
                resolution: Some(crate::wallet::BalanceResolution {
                    kind: "income".to_string(),
                    category_id: Some("cat_other_in".to_string()),
                    counts_as_income: true,
                    counterpart_account_id: None,
                    counterpart_pocket_id: None,
                    note: None,
                }),
                paybacks: vec![
                    ReconcilePayback {
                        debt_id: ann_debt.debts[0].id.clone(),
                        amount_satang: 50_000,
                    },
                    ReconcilePayback {
                        debt_id: ben_debt.debts[0].id.clone(),
                        amount_satang: 20_000,
                    },
                ],
            },
        )
        .expect("reconcile with remainder");
        assert_eq!(
            count_rows(&conn, "records"),
            before + 3,
            "two paybacks and the 100 adjustment"
        );
        let adjustment: i64 = conn
            .query_row(
                "SELECT amount_satang FROM records WHERE note = 'Balance adjustment'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(adjustment, 10_000);
        let slot = slot_balance(&conn, "kbank", None).expect("slot");
        assert_eq!(slot.balance_satang, Some(180_000));
        cleanup(&path);
    }

    #[test]
    fn saving_a_person_reuses_by_contact_key_and_by_name() {
        let (conn, path) = temp_db();
        let first = save_person(
            &conn,
            &PersonInput {
                id: None,
                name: "Ann".to_string(),
                contact_key: Some("lookup-ann".to_string()),
                phone: None,
                note: None,
                photo_path: None,
            },
        )
        .expect("first");
        let by_key = save_person(
            &conn,
            &PersonInput {
                id: None,
                name: "Annabel".to_string(),
                contact_key: Some("lookup-ann".to_string()),
                phone: None,
                note: None,
                photo_path: None,
            },
        )
        .expect("by key");
        assert_eq!(by_key.id, first.id);
        assert_eq!(by_key.name, "Annabel");

        let by_name = save_person(
            &conn,
            &PersonInput {
                id: None,
                name: "annabel".to_string(),
                contact_key: None,
                phone: None,
                note: None,
                photo_path: None,
            },
        )
        .expect("by name");
        assert_eq!(by_name.id, first.id);

        let other = save_person(
            &conn,
            &PersonInput {
                id: None,
                name: "Ben".to_string(),
                contact_key: None,
                phone: None,
                note: None,
                photo_path: None,
            },
        )
        .expect("ben");
        assert_ne!(other.id, first.id);
        assert_eq!(list_people(&conn).expect("people").len(), 2);
        cleanup(&path);
    }

    #[test]
    fn budgets_and_compare_leave_out_the_non_budget_part() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        save_spending(
            &conn,
            120_000,
            &today(),
            vec![
                debt(&ann, "lent", 40_000),
                debt(&ann, "reimbursement", 40_000),
            ],
        )
        .expect("split");
        conn.execute(
            "INSERT INTO budgets (id, scope_type, scope_id, period_type, limit_satang, alert_threshold_pct, active)
             VALUES ('b1', 'category', 'cat_food', 'monthly', 200_000, 80, 1)",
            [],
        )
        .unwrap();

        let budgets = build_budgets(&conn, 0, None).expect("budgets");
        assert_eq!(budgets[0].spent_satang, 40_000);
        let off = build_compare_payload(&conn, 0, "spending", 3, None, false).expect("compare off");
        let on = build_compare_payload(&conn, 0, "spending", 3, None, true).expect("compare on");
        assert_eq!(off.current_satang, 40_000);
        assert_eq!(on.current_satang, 120_000);
        assert_eq!(on.current_satang - off.current_satang, 80_000);

        let summary = build_summary_payload(&conn, 0, "spending", None, true).expect("summary");
        assert_eq!(category_amount(&summary, NON_BUDGET_REIMBURSEMENT), None);
        let food = summary
            .by_category
            .iter()
            .find(|row| row.category_id.as_deref() == Some("cat_food"))
            .expect("food entry");
        assert_eq!(food.amount_satang, 120_000);
        assert_eq!(food.non_budget_satang, 80_000);
        cleanup(&path);
    }

    #[test]
    fn spending_keeps_each_category_with_its_outside_budget_part() {
        // ADR 0019: 5 in budget + 3 outside for Food, 5 in budget + 1 outside for House.
        // Every record stays in its real category, so Food is 8 of 14 and House 6 of 14.
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let mut food_in = input("spending", 500, &today(), None);
        food_in.category_id = Some("cat_food".to_string());
        upsert_record(&conn, &food_in).expect("food in budget");
        let mut food_out = input("spending", 300, &today(), Some(vec![debt(&ann, "lent", 300)]));
        food_out.category_id = Some("cat_food".to_string());
        upsert_record(&conn, &food_out).expect("food outside");
        let mut house_in = input("spending", 500, &today(), None);
        house_in.category_id = Some("cat_house".to_string());
        upsert_record(&conn, &house_in).expect("house in budget");
        let mut house_out = input("spending", 100, &today(), Some(vec![debt(&ann, "lent", 100)]));
        house_out.category_id = Some("cat_house".to_string());
        upsert_record(&conn, &house_out).expect("house outside");

        let on = build_summary_payload(&conn, 0, "spending", None, true).expect("summary on");
        assert_eq!(on.spending_satang, 1_400);

        let food = on
            .by_category
            .iter()
            .find(|row| row.category_id.as_deref() == Some("cat_food"))
            .expect("food entry");
        assert_eq!(food.amount_satang, 800);
        assert_eq!(food.non_budget_satang, 300);
        assert_eq!(food.percentage, 57.1);
        assert_eq!(food.count, 2);
        assert!(!food.non_budget);

        let house = on
            .by_category
            .iter()
            .find(|row| row.category_id.as_deref() == Some("cat_house"))
            .expect("house entry");
        assert_eq!(house.amount_satang, 600);
        assert_eq!(house.non_budget_satang, 100);
        assert_eq!(house.percentage, 42.9);
        assert_eq!(house.count, 2);
        assert!(!house.non_budget);

        let off = build_summary_payload(&conn, 0, "spending", None, false).expect("summary off");
        assert_eq!(off.spending_satang, 1_000);
        let food_off = off
            .by_category
            .iter()
            .find(|row| row.category_id.as_deref() == Some("cat_food"))
            .expect("food entry");
        assert_eq!(food_off.amount_satang, 500);
        assert_eq!(food_off.non_budget_satang, 0);
        assert_eq!(food_off.count, 1);
        cleanup(&path);
    }

    #[test]
    fn the_non_budget_view_matches_attach() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        save_spending(&conn, 120_000, &today(), vec![debt(&ann, "lent", 40_000)]).expect("split");
        let owed = save_spending(
            &conn,
            80_000,
            &days_ago(2),
            vec![debt(&ann, "lent", 80_000)],
        )
        .expect("owed");
        let record = pay_back(
            &conn,
            &pay(&ann, 30_000, &today(), Some(vec![owed.debts[0].id.clone()])),
        )
        .expect("pay back");
        set_debt_forgiven(&conn, &owed.debts[0].id, true).expect("forgive");

        let records =
            crate::analytics::query_records_in_range(&conn, "1970-01-01", "2999-12-31", None)
                .expect("records");
        assert!(records.len() >= 3);
        for rec in &records {
            let view: Option<i64> = conn
                .query_row(
                    "SELECT non_budget_satang FROM record_non_budget WHERE record_id = ?1",
                    params![rec.id],
                    |r| r.get(0),
                )
                .optional()
                .unwrap();
            assert_eq!(
                view.unwrap_or(0),
                rec.non_budget_satang,
                "record {}",
                rec.id
            );
        }
        let _ = record;
        cleanup(&path);
    }

    #[test]
    fn export_rows_lists_people_debts_and_payments() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let standing = person(&conn, "Office");
        let spent =
            save_spending(&conn, 80_000, &today(), vec![debt(&ann, "lent", 80_000)]).expect("owed");
        pay_back(
            &conn,
            &pay(
                &ann,
                20_000,
                &today(),
                Some(vec![spent.debts[0].id.clone()]),
            ),
        )
        .expect("pay back");
        archive_person(&conn, &standing).expect("archive a person with no debts");

        let rows = export_rows(&conn).expect("export");
        assert_eq!(rows["people"].as_array().unwrap().len(), 2);
        assert_eq!(rows["debts"].as_array().unwrap().len(), 1);
        assert_eq!(rows["debtPayments"].as_array().unwrap().len(), 1);
        assert_eq!(rows["debts"][0]["amountSatang"], 80_000);
        assert_eq!(rows["debtPayments"][0]["amountSatang"], 20_000);
        assert_eq!(rows["people"][1]["archived"], true);
        assert_eq!(list_people(&conn).expect("people").len(), 1);
        cleanup(&path);
    }

    #[test]
    fn has_debt_links_marks_spending_and_payback_records() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let plain = save_spending(&conn, 10_000, &today(), vec![]).expect("plain");
        let owed =
            save_spending(&conn, 80_000, &today(), vec![debt(&ann, "lent", 80_000)]).expect("owed");
        let paid = pay_back(
            &conn,
            &pay(&ann, 20_000, &today(), Some(vec![owed.debts[0].id.clone()])),
        )
        .expect("pay back");

        assert!(!has_debt_links(&conn, &plain.id));
        assert!(has_debt_links(&conn, &owed.id));
        assert!(has_debt_links(&conn, &paid.id));
        cleanup(&path);
    }

    #[test]
    fn paybacks_refuse_a_repeated_or_forgiven_debt_and_renames_keep_the_contact() {
        // Review of #1172: a debt listed twice, or one already let go, must not take payments.
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let owed = save_spending(
            &conn,
            10_000,
            &days_ago(2),
            vec![debt(&ann, "lent", 10_000)],
        )
        .expect("owed");
        let debt_id = owed.debts[0].id.clone();

        let twice = pay_back(
            &conn,
            &pay(
                &ann,
                20_000,
                &today(),
                Some(vec![debt_id.clone(), debt_id.clone()]),
            ),
        );
        assert_eq!(twice.unwrap_err(), "invalid_payback");

        set_debt_forgiven(&conn, &debt_id, true).expect("forgive");
        let forgiven = pay_back(
            &conn,
            &pay(&ann, 10_000, &today(), Some(vec![debt_id.clone()])),
        );
        assert_eq!(forgiven.unwrap_err(), "nothing_owed");
        // Nothing open is left, so Ann can be archived.
        archive_person(&conn, &ann).expect("archive with only a forgiven debt");

        let linked = save_person(
            &conn,
            &PersonInput {
                id: None,
                name: "Ben".to_string(),
                contact_key: Some("lookup-ben".to_string()),
                phone: None,
                note: None,
                photo_path: None,
            },
        )
        .expect("save ben");
        let renamed = save_person(
            &conn,
            &PersonInput {
                id: Some(linked.id.clone()),
                name: "Benny".to_string(),
                contact_key: None,
                phone: None,
                note: None,
                photo_path: None,
            },
        )
        .expect("rename ben");
        assert_eq!(renamed.name, "Benny");
        assert_eq!(renamed.contact_key.as_deref(), Some("lookup-ben"));
        cleanup(&path);
    }

    /// Saves an income record that may carry borrowed debts, under the salary category.
    fn save_income(
        conn: &Connection,
        amount: i64,
        date: &str,
        debts: Vec<DebtSpec>,
    ) -> Result<RecordItem, String> {
        let mut rec = input("income", amount, date, Some(debts));
        rec.category_id = Some("cat_salary".to_string());
        upsert_record(conn, &rec)
    }

    fn count_query(conn: &Connection, sql: &str) -> i64 {
        conn.query_row(sql, [], |r| r.get(0)).expect("count query")
    }

    #[test]
    fn the_borrowed_migration_rebuilds_an_old_debts_table_and_keeps_its_rows() {
        let path = std::env::temp_dir().join(format!("openjot-debts-{}.sqlite3", Uuid::new_v4()));
        let conn = init_db(&path).expect("init db");
        let spent = save_spending(&conn, 100_000, &today(), vec![]).expect("spending record");
        let income = upsert_record(&conn, &input("income", 20_000, &days_ago(1), None))
            .expect("income record");

        // Rewind the two tables to ADR 0013's schema: no phone/note/photo, two debt kinds only.
        conn.execute_batch(
            r#"
            PRAGMA foreign_keys = OFF;
            DROP TABLE debts;
            DROP TABLE people;
            CREATE TABLE people (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                contact_key TEXT,
                archived INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            CREATE TABLE debts (
                id TEXT PRIMARY KEY,
                record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
                person_id TEXT NOT NULL REFERENCES people(id),
                kind TEXT NOT NULL CHECK (kind IN ('lent', 'reimbursement')),
                amount_satang INTEGER NOT NULL CHECK (amount_satang > 0),
                forgiven_at TEXT,
                created_at TEXT NOT NULL
            );
            CREATE INDEX idx_debts_record ON debts(record_id);
            CREATE INDEX idx_debts_person ON debts(person_id);
            PRAGMA foreign_keys = ON;
            "#,
        )
        .expect("write the old schema");
        conn.execute(
            "INSERT INTO people (id, name, contact_key, archived, created_at)
             VALUES ('old-ann', 'Ann', NULL, 0, ?1)",
            params![now_rfc3339()],
        )
        .expect("old person");
        conn.execute(
            "INSERT INTO debts (id, record_id, person_id, kind, amount_satang, forgiven_at, created_at)
             VALUES ('old-debt', ?1, 'old-ann', 'lent', 80000, NULL, ?2)",
            params![spent.id, now_rfc3339()],
        )
        .expect("old debt");
        conn.execute(
            "INSERT INTO debt_payments (id, debt_id, record_id, amount_satang, created_at)
             VALUES ('old-payment', 'old-debt', ?1, 20000, ?2)",
            params![income.id, now_rfc3339()],
        )
        .expect("old payment");

        add_debt_schema(&conn).expect("migrate once");
        add_debt_schema(&conn).expect("migrate twice is idempotent");

        assert_eq!(count_rows(&conn, "debts"), 1, "the old debt survives");
        let (kind, amount, person): (String, i64, String) = conn
            .query_row(
                "SELECT kind, amount_satang, person_id FROM debts WHERE id = 'old-debt'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .expect("the old debt row");
        assert_eq!(
            (kind.as_str(), amount, person.as_str()),
            ("lent", 80_000, "old-ann")
        );
        assert_eq!(
            count_rows(&conn, "debt_payments"),
            1,
            "the payment link survives"
        );
        let payment_debt: String = conn
            .query_row(
                "SELECT debt_id FROM debt_payments WHERE id = 'old-payment'",
                [],
                |r| r.get(0),
            )
            .expect("the old payment row");
        assert_eq!(payment_debt, "old-debt");
        assert_eq!(
            count_query(&conn, "SELECT COUNT(*) FROM pragma_foreign_key_check"),
            0,
            "no foreign key is broken"
        );

        // The new kind is accepted and the new columns exist.
        conn.execute(
            "INSERT INTO debts (id, record_id, person_id, kind, amount_satang, forgiven_at, photo_path, created_at)
             VALUES ('new-borrowed', ?1, 'old-ann', 'borrowed', 20000, NULL, 'photos/old_1.jpg', ?2)",
            params![income.id, now_rfc3339()],
        )
        .expect("a borrowed debt now inserts");
        for (table, column) in [
            ("people", "phone"),
            ("people", "note"),
            ("people", "photo_path"),
            ("debts", "photo_path"),
        ] {
            let present: i64 = conn
                .query_row(
                    &format!("SELECT COUNT(*) FROM pragma_table_info('{table}') WHERE name = ?1"),
                    params![column],
                    |r| r.get(0),
                )
                .unwrap();
            assert_eq!(present, 1, "{table}.{column} exists");
        }

        // The recreated view: the lent debt's part, and the borrowed debt's, not the lent payment.
        let spent_part: i64 = conn
            .query_row(
                "SELECT non_budget_satang FROM record_non_budget WHERE record_id = ?1",
                params![spent.id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(spent_part, 80_000);
        let income_part: i64 = conn
            .query_row(
                "SELECT non_budget_satang FROM record_non_budget WHERE record_id = ?1",
                params![income.id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(income_part, 20_000);

        // A second run changes nothing at all.
        let before = count_rows(&conn, "records");
        add_debt_schema(&conn).expect("third run");
        assert_eq!(count_rows(&conn, "records"), before);
        assert_eq!(count_rows(&conn, "debts"), 2);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn borrowed_income_is_left_out_of_income_until_the_tick() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let mut income = input(
            "income",
            100_000,
            &today(),
            Some(vec![debt(&ann, "borrowed", 60_000)]),
        );
        income.category_id = Some("cat_salary".to_string());
        income.counts_as_income = false;
        let saved = upsert_record(&conn, &income).expect("borrowed income");
        assert!(
            saved.counts_as_income,
            "a borrowed income record counts as income"
        );
        assert_eq!(saved.non_budget_satang, 60_000);
        let listed = list_debts(&conn, "open").expect("debts");
        assert_eq!(listed[0].direction, "youOwe");

        let home = build_home_payload(&conn, 0, None).expect("home");
        assert_eq!(home.total_income_satang, 40_000);
        assert_eq!(home.day_groups[0].income_satang, 40_000);
        assert_eq!(home.owe_debt_count, 1, "you owe Ann's part");
        assert_eq!(home.owe_debt_satang, 60_000);
        assert_eq!(
            home.open_debt_count, 0,
            "borrowed does not count as owed to you"
        );

        let off = build_summary_payload(&conn, 0, "income", None, false).expect("summary off");
        assert_eq!(off.income_satang, 40_000);
        assert_eq!(category_amount(&off, "cat_salary"), Some(40_000));
        assert_eq!(category_amount(&off, NON_BUDGET_BORROWED), None);

        let on = build_summary_payload(&conn, 0, "income", None, true).expect("summary on");
        assert_eq!(on.income_satang, 100_000);
        assert_eq!(category_amount(&on, NON_BUDGET_BORROWED), None);
        let salary = on
            .by_category
            .iter()
            .find(|row| row.category_id.as_deref() == Some("cat_salary"))
            .expect("salary entry");
        assert_eq!(salary.amount_satang, 100_000);
        assert_eq!(salary.non_budget_satang, 60_000);
        assert_eq!(salary.count, 1);
        assert!(!salary.non_budget);

        let compare_off =
            build_compare_payload(&conn, 0, "income", 3, None, false).expect("compare off");
        let compare_on =
            build_compare_payload(&conn, 0, "income", 3, None, true).expect("compare on");
        assert_eq!(compare_off.current_satang, 40_000);
        assert_eq!(compare_on.current_satang, 100_000);

        // A partly borrowed record counts the rest as income.
        save_income(
            &conn,
            50_000,
            &today(),
            vec![debt(&ann, "borrowed", 20_000)],
        )
        .expect("second income");
        let home = build_home_payload(&conn, 0, None).expect("home with two");
        assert_eq!(home.total_income_satang, 70_000);
        assert_eq!(home.owe_debt_satang, 80_000);
        cleanup(&path);
    }

    #[test]
    fn borrowing_and_paying_refuse_the_wrong_direction_and_double_links() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");

        // A borrowed debt is income only; a lent one is spending only.
        let lent_on_income = upsert_record(
            &conn,
            &input(
                "income",
                100_000,
                &today(),
                Some(vec![debt(&ann, "lent", 1_000)]),
            ),
        )
        .unwrap_err();
        assert_eq!(lent_on_income, "debt_kind_mismatch");
        let borrowed_on_spending = save_spending(
            &conn,
            100_000,
            &today(),
            vec![debt(&ann, "borrowed", 1_000)],
        )
        .unwrap_err();
        assert_eq!(borrowed_on_spending, "debt_kind_mismatch");

        // The input links a payback and lists debts.
        let mut link_with_debts = input(
            "spending",
            50_000,
            &today(),
            Some(vec![debt(&ann, "lent", 10_000)]),
        );
        link_with_debts.payback = Some(crate::db::PaybackLink {
            person_id: Some(ann.clone()),
        });
        assert_eq!(
            upsert_record(&conn, &link_with_debts).unwrap_err(),
            "payback_with_debts"
        );

        // The record already has payments and the input gives a non-empty debt list.
        let borrowed = save_income(
            &conn,
            60_000,
            &days_ago(2),
            vec![debt(&ann, "borrowed", 60_000)],
        )
        .expect("borrowed");
        let repaid = pay_back(
            &conn,
            &pay(
                &ann,
                20_000,
                &today(),
                Some(vec![borrowed.debts[0].id.clone()]),
            ),
        )
        .expect("repay");
        assert_eq!(repaid.kind, "spending");
        let mut add_debts = input(
            "spending",
            30_000,
            &today(),
            Some(vec![debt(&ann, "lent", 10_000)]),
        );
        add_debts.id = Some(repaid.id.clone());
        assert_eq!(
            upsert_record(&conn, &add_debts).unwrap_err(),
            "payback_with_debts"
        );

        // The record has debts and the input links a payback.
        let lent =
            save_spending(&conn, 40_000, &today(), vec![debt(&ann, "lent", 20_000)]).expect("lent");
        let mut link = input("spending", 40_000, &today(), None);
        link.id = Some(lent.id.clone());
        link.payback = Some(crate::db::PaybackLink {
            person_id: Some(ann.clone()),
        });
        assert_eq!(
            upsert_record(&conn, &link).unwrap_err(),
            "payback_with_debts"
        );

        // pay_back refuses debts of two directions in one payment.
        let legacy = save_spending(&conn, 30_000, &today(), vec![debt(&ann, "lent", 10_000)])
            .expect("legacy");
        let mixed = pay_back(
            &conn,
            &pay(
                &ann,
                20_000,
                &today(),
                Some(vec![
                    legacy.debts[0].id.clone(),
                    borrowed.debts[0].id.clone(),
                ]),
            ),
        );
        assert_eq!(mixed.unwrap_err(), "invalid_payback");
        cleanup(&path);
    }

    #[test]
    fn a_spending_payback_allocates_over_borrowed_debts_and_keeps_the_paid_part_out_of_budgets() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let older = save_income(
            &conn,
            30_000,
            &days_ago(4),
            vec![debt(&ann, "borrowed", 30_000)],
        )
        .expect("older");
        let newer = save_income(
            &conn,
            50_000,
            &days_ago(1),
            vec![debt(&ann, "borrowed", 50_000)],
        )
        .expect("newer");

        let mut repayment = input("spending", 60_000, &today(), None);
        repayment.category_id = Some("cat_food".to_string());
        repayment.payback = Some(crate::db::PaybackLink {
            person_id: Some(ann.clone()),
        });
        let saved = upsert_record(&conn, &repayment).expect("repayment");
        assert_eq!(saved.kind, "spending");
        assert!(saved.counts_as_income);
        let payback = saved.payback.clone().expect("linked repayment");
        assert_eq!(payback.person_name, "Ann");
        assert_eq!(payback.allocated_satang, 60_000);
        assert_eq!(saved.non_budget_satang, 60_000);

        // Oldest first: the older debt is paid off, the newer one half paid.
        let old = debt_by_id(&conn, &older.debts[0].id).unwrap().unwrap();
        let new = debt_by_id(&conn, &newer.debts[0].id).unwrap().unwrap();
        assert_eq!(old.paid_satang, 30_000);
        assert_eq!(old.outstanding(), 0);
        assert_eq!(new.paid_satang, 30_000);
        assert_eq!(new.outstanding(), 20_000);

        let home = build_home_payload(&conn, 0, None).expect("home");
        assert_eq!(
            home.total_spending_satang, 0,
            "the paid part is not spending"
        );
        let off = build_summary_payload(&conn, 0, "spending", None, false).expect("off");
        assert_eq!(off.spending_satang, 0);
        assert_eq!(category_amount(&off, "cat_food"), None);
        let on = build_summary_payload(&conn, 0, "spending", None, true).expect("on");
        assert_eq!(on.spending_satang, 60_000);
        assert_eq!(category_amount(&on, NON_BUDGET_REPAYMENT), None);
        let food = on
            .by_category
            .iter()
            .find(|row| row.category_id.as_deref() == Some("cat_food"))
            .expect("food entry");
        assert_eq!(food.amount_satang, 60_000);
        assert_eq!(food.non_budget_satang, 60_000);
        assert!(!food.non_budget);

        conn.execute(
            "INSERT INTO budgets (id, scope_type, scope_id, period_type, limit_satang, alert_threshold_pct, active)
             VALUES ('b1', 'category', 'cat_food', 'monthly', 200_000, 80, 1)",
            [],
        )
        .unwrap();
        let budgets = build_budgets(&conn, 0, None).expect("budgets");
        assert_eq!(
            budgets[0].spent_satang, 0,
            "budgets leave the paid part out"
        );

        // Paying more than is still owed puts only the surplus in the record's category.
        let mut surplus = input("spending", 50_000, &today(), None);
        surplus.category_id = Some("cat_food".to_string());
        surplus.payback = Some(crate::db::PaybackLink {
            person_id: Some(ann.clone()),
        });
        let saved_surplus = upsert_record(&conn, &surplus).expect("surplus repayment");
        assert_eq!(
            saved_surplus.non_budget_satang, 20_000,
            "only the outstanding part is paid"
        );
        let on = build_summary_payload(&conn, 0, "spending", None, true).expect("on with surplus");
        assert_eq!(category_amount(&on, NON_BUDGET_REPAYMENT), None);
        let food = on
            .by_category
            .iter()
            .find(|row| row.category_id.as_deref() == Some("cat_food"))
            .expect("food entry");
        assert_eq!(food.amount_satang, 110_000);
        assert_eq!(food.non_budget_satang, 80_000);
        assert_eq!(food.count, 2);
        let home = build_home_payload(&conn, 0, None).expect("home with surplus");
        assert_eq!(home.total_spending_satang, 30_000);
        let budgets = build_budgets(&conn, 0, None).expect("budgets with surplus");
        assert_eq!(budgets[0].spent_satang, 30_000);
        cleanup(&path);
    }

    #[test]
    fn paying_back_borrowed_debts_writes_a_spending_record() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let borrowed = save_income(
            &conn,
            40_000,
            &days_ago(3),
            vec![debt(&ann, "borrowed", 40_000)],
        )
        .expect("borrowed");
        insert_anchor(&conn, 100_000, &today(), &now_rfc3339());

        let mut request = pay(&ann, 40_000, &today(), None);
        request.direction = Some("youOwe".to_string());
        let record = pay_back(&conn, &request).expect("repay");
        assert_eq!(record.kind, "spending");
        assert!(record.counts_as_income);
        assert_eq!(record.category_id, None);
        assert_eq!(record.payee_raw.as_deref(), Some("Ann"));
        assert_eq!(record.note.as_deref(), Some("Paid back"));
        assert_eq!(record.source, "manual");
        assert_eq!(record.account_id.as_deref(), Some("kbank"));
        assert_eq!(record.local_date, today());
        let payback = record.payback.clone().expect("its payments");
        assert_eq!(payback.person_name, "Ann");
        assert_eq!(payback.allocated_satang, 40_000);
        let settled = debt_by_id(&conn, &borrowed.debts[0].id).unwrap().unwrap();
        assert_eq!(settled.outstanding(), 0);
        assert_eq!(
            slot_balance(&conn, "kbank", None)
                .expect("slot")
                .balance_satang,
            Some(60_000),
            "a repayment lowers the wallet"
        );

        // Listed borrowed ids decide their own direction, even with the default.
        let ben = person(&conn, "Ben");
        let ben_debt = save_income(
            &conn,
            10_000,
            &days_ago(1),
            vec![debt(&ben, "borrowed", 10_000)],
        )
        .expect("ben borrowed");
        let listed = pay_back(
            &conn,
            &pay(
                &ben,
                10_000,
                &today(),
                Some(vec![ben_debt.debts[0].id.clone()]),
            ),
        )
        .expect("listed repayment");
        assert_eq!(listed.kind, "spending");
        cleanup(&path);
    }

    #[test]
    fn a_forgiven_borrowed_debt_brings_only_its_unpaid_part_back_as_income() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let borrowed = save_income(
            &conn,
            50_000,
            &today(),
            vec![debt(&ann, "borrowed", 50_000)],
        )
        .expect("borrowed");
        let debt_id = borrowed.debts[0].id.clone();
        pay_back(
            &conn,
            &pay(&ann, 20_000, &today(), Some(vec![debt_id.clone()])),
        )
        .expect("repay");
        assert_eq!(
            build_home_payload(&conn, 0, None)
                .unwrap()
                .total_income_satang,
            0
        );

        let forgiven = set_debt_forgiven(&conn, &debt_id, true).expect("forgive");
        assert_eq!(forgiven.status, "forgiven");
        assert_eq!(forgiven.non_budget_satang, 20_000);
        let record = get_record_by_id(&conn, &borrowed.id).unwrap().unwrap();
        assert_eq!(
            record.non_budget_satang, 20_000,
            "min(paid, amount) stays out"
        );
        let home = build_home_payload(&conn, 0, None).expect("home after");
        assert_eq!(
            home.total_income_satang, 30_000,
            "the forgiven rest is income"
        );
        let on = build_summary_payload(&conn, 0, "income", None, true).expect("summary");
        assert_eq!(category_amount(&on, NON_BUDGET_BORROWED), None);
        let salary = on
            .by_category
            .iter()
            .find(|row| row.category_id.as_deref() == Some("cat_salary"))
            .expect("salary entry");
        assert_eq!(salary.amount_satang, 50_000);
        assert_eq!(salary.non_budget_satang, 20_000, "the paid part stays outside");
        cleanup(&path);
    }

    #[test]
    fn deleting_a_borrowed_income_record_turns_its_repayment_into_budget_spending() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let borrowed = save_income(
            &conn,
            80_000,
            &days_ago(2),
            vec![debt(&ann, "borrowed", 80_000)],
        )
        .expect("borrowed");
        let mut request = pay(&ann, 30_000, &days_ago(1), None);
        request.direction = Some("youOwe".to_string());
        let repayment = pay_back(&conn, &request).expect("repay");
        assert_eq!(
            build_home_payload(&conn, 0, None)
                .unwrap()
                .total_spending_satang,
            0
        );

        conn.execute("DELETE FROM records WHERE id = ?1", params![borrowed.id])
            .expect("delete income");
        assert_eq!(count_rows(&conn, "debts"), 0, "its debts are gone");
        assert_eq!(
            count_rows(&conn, "debt_payments"),
            0,
            "their payments are gone"
        );
        let survivor = get_record_by_id(&conn, &repayment.id)
            .unwrap()
            .expect("repayment stays");
        assert_eq!(survivor.kind, "spending");
        assert_eq!(survivor.non_budget_satang, 0);
        assert!(survivor.payback.is_none());
        assert_eq!(
            build_home_payload(&conn, 0, None)
                .unwrap()
                .total_spending_satang,
            30_000,
            "nothing ties the repayment to a debt any more, so it is spending"
        );
        cleanup(&path);
    }

    #[test]
    fn deleting_a_repayment_reopens_the_borrowed_debt() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let borrowed = save_income(
            &conn,
            50_000,
            &days_ago(2),
            vec![debt(&ann, "borrowed", 50_000)],
        )
        .expect("borrowed");
        let mut request = pay(&ann, 20_000, &days_ago(1), None);
        request.direction = Some("youOwe".to_string());
        let repayment = pay_back(&conn, &request).expect("repay");
        let debt_id = borrowed.debts[0].id.clone();
        assert_eq!(
            debt_by_id(&conn, &debt_id).unwrap().unwrap().paid_satang,
            20_000
        );

        conn.execute("DELETE FROM records WHERE id = ?1", params![repayment.id])
            .expect("delete repayment");
        assert_eq!(
            count_rows(&conn, "debt_payments"),
            0,
            "its payments are gone"
        );
        let reopened = debt_by_id(&conn, &debt_id).unwrap().unwrap();
        assert_eq!(reopened.paid_satang, 0);
        assert_eq!(reopened.outstanding(), 50_000);
        cleanup(&path);
    }

    #[test]
    fn reconciling_a_shortfall_repays_borrowed_debts_one_record_per_person() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let ben = person(&conn, "Ben");
        let ann_debt = save_income(
            &conn,
            40_000,
            &days_ago(4),
            vec![debt(&ann, "borrowed", 40_000)],
        )
        .expect("ann");
        let ben_debt = save_income(
            &conn,
            20_000,
            &days_ago(3),
            vec![debt(&ben, "borrowed", 20_000)],
        )
        .expect("ben");
        insert_anchor(&conn, 100_000, &today(), &now_rfc3339());

        reconcile_balance(
            &conn,
            &ReconcileBalanceInput {
                account_id: "kbank".to_string(),
                pocket_id: None,
                actual_satang: 20_000,
                expected_satang: None,
                counterpart_already_checked: false,
                adjustment_id: None,
                counterpart_adjustment_ids: Vec::new(),
                local_date: today(),
                resolution: Some(crate::wallet::BalanceResolution {
                    kind: "spending".to_string(),
                    category_id: Some("cat_food".to_string()),
                    counts_as_income: true,
                    counterpart_account_id: None,
                    counterpart_pocket_id: None,
                    note: None,
                }),
                paybacks: vec![
                    ReconcilePayback {
                        debt_id: ann_debt.debts[0].id.clone(),
                        amount_satang: 40_000,
                    },
                    ReconcilePayback {
                        debt_id: ben_debt.debts[0].id.clone(),
                        amount_satang: 20_000,
                    },
                ],
            },
        )
        .expect("reconcile the shortfall");

        assert_eq!(
            count_rows(&conn, "records"),
            5,
            "two incomes, two repayments and the remainder adjustment"
        );
        let repayments = count_query(
            &conn,
            "SELECT COUNT(*) FROM records
             WHERE kind = 'spending' AND note = 'Paid back' AND category_id IS NULL AND source = 'manual'",
        );
        assert_eq!(repayments, 2);
        let adjustment: i64 = conn
            .query_row(
                "SELECT amount_satang FROM records WHERE note = 'Balance adjustment'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(
            adjustment, 20_000,
            "the explained part leaves only the remainder"
        );
        assert_eq!(
            slot_balance(&conn, "kbank", None)
                .expect("slot")
                .balance_satang,
            Some(20_000),
            "the wallet equals the entered amount"
        );
        let anchor_set_at: String = conn
            .query_row(
                "SELECT set_at FROM balance_anchors ORDER BY set_at DESC LIMIT 1",
                [],
                |r| r.get(0),
            )
            .unwrap();
        let newest_record: String = conn
            .query_row(
                "SELECT MAX(created_at) FROM records WHERE note = 'Paid back'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert!(
            chrono::DateTime::parse_from_rfc3339(&anchor_set_at)
                .unwrap()
                .to_utc()
                > chrono::DateTime::parse_from_rfc3339(&newest_record)
                    .unwrap()
                    .to_utc(),
            "the anchor stays after every repayment record"
        );
        // The repayments' 60,000 is non-budget; only the remainder is budget spending.
        assert_eq!(
            build_home_payload(&conn, 0, None)
                .unwrap()
                .total_spending_satang,
            20_000
        );
        cleanup(&path);
    }

    #[test]
    fn a_balance_check_only_settles_debts_in_the_differences_direction() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let borrowed = save_income(
            &conn,
            40_000,
            &days_ago(2),
            vec![debt(&ann, "borrowed", 40_000)],
        )
        .expect("borrowed");
        let lent = save_spending(
            &conn,
            50_000,
            &days_ago(2),
            vec![debt(&ann, "lent", 50_000)],
        )
        .expect("lent");
        insert_anchor(&conn, 100_000, &today(), &now_rfc3339());
        let reconcile = |actual: i64, debt: &str, amount: i64| ReconcileBalanceInput {
            account_id: "kbank".to_string(),
            pocket_id: None,
            actual_satang: actual,
            local_date: today(),
            resolution: None,
            expected_satang: None,
            counterpart_already_checked: false,
            adjustment_id: None,
            counterpart_adjustment_ids: Vec::new(),
            paybacks: vec![ReconcilePayback {
                debt_id: debt.to_string(),
                amount_satang: amount,
            }],
        };

        // A positive difference cannot settle a borrowed debt...
        let err = reconcile_balance(&conn, &reconcile(140_000, &borrowed.debts[0].id, 40_000))
            .unwrap_err();
        assert_eq!(err, "invalid_payback");
        // ...and a negative one cannot settle a debt owed to the person.
        let err =
            reconcile_balance(&conn, &reconcile(60_000, &lent.debts[0].id, 40_000)).unwrap_err();
        assert_eq!(err, "invalid_payback");
        // The sum stays within the difference's size.
        let err = reconcile_balance(&conn, &reconcile(70_000, &borrowed.debts[0].id, 40_000))
            .unwrap_err();
        assert_eq!(err, "paybacks_exceed_difference");
        cleanup(&path);
    }

    #[test]
    fn people_carry_phone_note_and_photo_with_validation() {
        let (conn, path) = temp_db();
        let saved = save_person(
            &conn,
            &PersonInput {
                id: None,
                name: "Ann".to_string(),
                contact_key: None,
                phone: Some("+66 81-234 5678".to_string()),
                note: Some("Scholarship friend".to_string()),
                photo_path: Some("photos/ab_c-1.jpg".to_string()),
            },
        )
        .expect("save with details");
        assert_eq!(saved.phone.as_deref(), Some("+66 81-234 5678"));
        assert_eq!(saved.note.as_deref(), Some("Scholarship friend"));
        assert_eq!(saved.photo_path.as_deref(), Some("photos/ab_c-1.jpg"));

        let person_input =
            |phone: Option<&str>, note: Option<&str>, photo: Option<&str>| PersonInput {
                id: None,
                name: "Ben".to_string(),
                contact_key: None,
                phone: phone.map(str::to_string),
                note: note.map(str::to_string),
                photo_path: photo.map(str::to_string),
            };
        assert_eq!(
            save_person(&conn, &person_input(Some("call me"), None, None)).unwrap_err(),
            "invalid_phone"
        );
        assert_eq!(
            save_person(&conn, &person_input(Some(&"1".repeat(33)), None, None)).unwrap_err(),
            "invalid_phone"
        );
        assert_eq!(
            save_person(&conn, &person_input(None, Some(&"x".repeat(501)), None)).unwrap_err(),
            "invalid_note"
        );
        let long_note = save_person(&conn, &person_input(None, Some(&"n".repeat(500)), None))
            .expect("a 500-character note fits");
        assert_eq!(long_note.name, "Ben");
        for photo in ["../x.jpg", "photos/x.png", "/data/x.jpg"] {
            assert_eq!(
                save_person(&conn, &person_input(None, None, Some(photo))).unwrap_err(),
                "invalid_photo",
                "{photo}"
            );
        }

        // With an id the input replaces all three; absent counts as NULL.
        let cleared = save_person(
            &conn,
            &PersonInput {
                id: Some(saved.id.clone()),
                name: "Ann".to_string(),
                contact_key: None,
                phone: None,
                note: None,
                photo_path: None,
            },
        )
        .expect("replace the contact fields");
        assert_eq!(cleared.phone, None);
        assert_eq!(cleared.note, None);
        assert_eq!(cleared.photo_path, None);

        // A reused Person keeps their values and only gains the ones they lack.
        let office = save_person(
            &conn,
            &PersonInput {
                id: None,
                name: "Office".to_string(),
                contact_key: None,
                phone: Some("0812 345 678".to_string()),
                note: Some("Work".to_string()),
                photo_path: None,
            },
        )
        .expect("office");
        let again = save_person(
            &conn,
            &PersonInput {
                id: None,
                name: "office".to_string(),
                contact_key: None,
                phone: None,
                note: None,
                photo_path: Some("photos/office_1.jpg".to_string()),
            },
        )
        .expect("reuse office");
        assert_eq!(again.id, office.id);
        assert_eq!(again.phone.as_deref(), Some("0812 345 678"));
        assert_eq!(again.note.as_deref(), Some("Work"));
        assert_eq!(again.photo_path.as_deref(), Some("photos/office_1.jpg"));

        // Borrowed debts raise youOwe*, never open*; they still block archiving.
        save_income(
            &conn,
            30_000,
            &days_ago(2),
            vec![debt(&saved.id, "borrowed", 30_000)],
        )
        .expect("borrowed");
        let ann_item = list_people(&conn)
            .expect("people")
            .into_iter()
            .find(|p| p.id == saved.id)
            .expect("ann listed");
        assert_eq!(ann_item.open_satang, 0);
        assert_eq!(ann_item.open_count, 0);
        assert_eq!(ann_item.you_owe_satang, 30_000);
        assert_eq!(ann_item.you_owe_count, 1);
        assert_eq!(ann_item.last_kind.as_deref(), Some("borrowed"));
        assert_eq!(
            archive_person(&conn, &saved.id).unwrap_err(),
            "person_has_open_debts"
        );

        save_spending(
            &conn,
            40_000,
            &days_ago(1),
            vec![debt(&saved.id, "lent", 20_000)],
        )
        .expect("lent");
        let ann_item = person_item(&conn, &saved.id).expect("ann with both");
        assert_eq!(ann_item.open_satang, 20_000);
        assert_eq!(ann_item.open_count, 1);
        assert_eq!(ann_item.you_owe_satang, 30_000);
        assert_eq!(ann_item.you_owe_count, 1);
        cleanup(&path);
    }

    #[test]
    fn photo_paths_in_use_lists_people_and_debts_sorted_and_unique() {
        let (conn, path) = temp_db();
        let ann = save_person(
            &conn,
            &PersonInput {
                id: None,
                name: "Ann".to_string(),
                contact_key: None,
                phone: None,
                note: None,
                photo_path: Some("photos/ann_1.jpg".to_string()),
            },
        )
        .expect("ann")
        .id;
        let ben = save_person(
            &conn,
            &PersonInput {
                id: None,
                name: "Ben".to_string(),
                contact_key: None,
                phone: None,
                note: None,
                photo_path: Some("photos/a-2.jpg".to_string()),
            },
        )
        .expect("ben")
        .id;

        let mut income = input("income", 40_000, &days_ago(1), Some(vec![]));
        income.category_id = Some("cat_salary".to_string());
        income.debts = Some(vec![crate::db::DebtInput {
            id: None,
            person_id: ann.clone(),
            kind: "borrowed".to_string(),
            amount_satang: 40_000,
            photo_path: Some("photos/ann_1.jpg".to_string()),
        }]);
        let borrowed = upsert_record(&conn, &income).expect("borrowed with the same photo");
        assert_eq!(
            borrowed.debts[0].photo_path.as_deref(),
            Some("photos/ann_1.jpg")
        );

        let mut spending = input("spending", 60_000, &today(), Some(vec![]));
        spending.debts = Some(vec![crate::db::DebtInput {
            id: None,
            person_id: ben.clone(),
            kind: "lent".to_string(),
            amount_satang: 20_000,
            photo_path: Some("photos/bill-2.jpg".to_string()),
        }]);
        let saved = upsert_record(&conn, &spending).expect("a debt with its bill");
        let debt_id = saved.debts[0].id.clone();

        assert_eq!(
            photo_paths_in_use(&conn).expect("paths"),
            vec![
                "photos/a-2.jpg".to_string(),
                "photos/ann_1.jpg".to_string(),
                "photos/bill-2.jpg".to_string()
            ]
        );

        // A listed debt takes the listed photo; absent counts as NULL.
        let mut cleared = input("spending", 60_000, &today(), Some(vec![]));
        cleared.id = Some(saved.id.clone());
        cleared.debts = Some(vec![crate::db::DebtInput {
            id: Some(debt_id.clone()),
            person_id: ben,
            kind: "lent".to_string(),
            amount_satang: 20_000,
            photo_path: None,
        }]);
        let cleared_record = upsert_record(&conn, &cleared).expect("clear the debt's photo");
        assert_eq!(cleared_record.debts[0].photo_path, None);
        assert_eq!(
            photo_paths_in_use(&conn).expect("paths after"),
            vec!["photos/a-2.jpg".to_string(), "photos/ann_1.jpg".to_string()]
        );

        let rows = export_rows(&conn).expect("export");
        let ann_row = rows["people"]
            .as_array()
            .unwrap()
            .iter()
            .find(|p| p["id"] == ann)
            .expect("ann in the export");
        assert_eq!(ann_row["photoPath"], "photos/ann_1.jpg");
        assert_eq!(ann_row["phone"], serde_json::Value::Null);
        assert_eq!(ann_row["note"], serde_json::Value::Null);
        let lent_row = rows["debts"]
            .as_array()
            .unwrap()
            .iter()
            .find(|d| d["recordId"] == saved.id)
            .expect("the lent debt in the export");
        assert_eq!(lent_row["photoPath"], serde_json::Value::Null);
        cleanup(&path);
    }

    #[test]
    fn shrinking_a_repayment_trims_the_newest_payments_first() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let older = save_income(
            &conn,
            30_000,
            &days_ago(4),
            vec![debt(&ann, "borrowed", 30_000)],
        )
        .expect("older");
        let newer = save_income(
            &conn,
            50_000,
            &days_ago(1),
            vec![debt(&ann, "borrowed", 50_000)],
        )
        .expect("newer");
        let mut repayment = input("spending", 60_000, &today(), None);
        repayment.payback = Some(crate::db::PaybackLink {
            person_id: Some(ann.clone()),
        });
        let saved = upsert_record(&conn, &repayment).expect("repayment");
        assert_eq!(
            debt_by_id(&conn, &older.debts[0].id)
                .unwrap()
                .unwrap()
                .paid_satang,
            30_000
        );

        let mut shrunk = input("spending", 20_000, &today(), None);
        shrunk.id = Some(saved.id.clone());
        let after = upsert_record(&conn, &shrunk).expect("shrink the repayment");
        assert_eq!(after.non_budget_satang, 20_000);
        // The newest debt's payment goes first, then the older one keeps the rest.
        assert_eq!(
            debt_by_id(&conn, &newer.debts[0].id)
                .unwrap()
                .unwrap()
                .paid_satang,
            0
        );
        assert_eq!(
            debt_by_id(&conn, &older.debts[0].id)
                .unwrap()
                .unwrap()
                .paid_satang,
            20_000
        );
        cleanup(&path);
    }

    #[test]
    fn a_record_refuses_debts_it_cannot_hold() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");

        let mut too_much = input(
            "spending",
            10_000,
            &today(),
            Some(vec![debt(&ann, "lent", 20_000)]),
        );
        too_much.id = None;
        assert_eq!(
            upsert_record(&conn, &too_much).unwrap_err(),
            "debts_exceed_amount"
        );

        // A transfer carries no debts.
        let mut transfer = input(
            "transfer",
            10_000,
            &today(),
            Some(vec![debt(&ann, "lent", 1_000)]),
        );
        transfer.id = None;
        assert_eq!(
            upsert_record(&conn, &transfer).unwrap_err(),
            "debts_need_spending"
        );

        // A payback names a person the app knows.
        let mut payback = input("income", 5_000, &today(), None);
        payback.id = None;
        payback.payback = Some(crate::db::PaybackLink {
            person_id: Some("no-such-person".to_string()),
        });
        assert_eq!(
            upsert_record(&conn, &payback).unwrap_err(),
            "unknown_person"
        );
        cleanup(&path);
    }

    #[test]
    fn pay_back_refuses_a_bad_amount_person_direction_or_debt() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let base = |person_id: &str, amount: i64| PayBackInput {
            person_id: person_id.to_string(),
            debt_ids: None,
            amount_satang: amount,
            account_id: None,
            pocket_id: None,
            local_date: today(),
            direction: None,
        };

        assert_eq!(
            pay_back(&conn, &base(&ann, 0)).unwrap_err(),
            "invalid_amount"
        );
        assert_eq!(
            pay_back(&conn, &base("no-such-person", 100)).unwrap_err(),
            "unknown_person"
        );
        let mut wrong_direction = base(&ann, 100);
        wrong_direction.direction = Some("sideways".to_string());
        assert_eq!(
            pay_back(&conn, &wrong_direction).unwrap_err(),
            "invalid_payback"
        );
        let mut unknown_debt = base(&ann, 100);
        unknown_debt.debt_ids = Some(vec!["no-such-debt".to_string()]);
        assert_eq!(pay_back(&conn, &unknown_debt).unwrap_err(), "unknown_debt");

        // A debt listed twice would be allocated twice, so it is refused first.
        let saved =
            save_spending(&conn, 10_000, &today(), vec![debt(&ann, "lent", 10_000)]).unwrap();
        let debt_id: String = conn
            .query_row(
                "SELECT id FROM debts WHERE record_id = ?1",
                params![saved.id],
                |row| row.get(0),
            )
            .unwrap();
        let mut twice = base(&ann, 100);
        twice.debt_ids = Some(vec![debt_id.clone(), debt_id]);
        assert_eq!(pay_back(&conn, &twice).unwrap_err(), "invalid_payback");
        cleanup(&path);
    }

    #[test]
    fn the_non_budget_meta_covers_payback_and_ignores_anything_else() {
        assert!(non_budget_meta(NON_BUDGET_PAYBACK).is_some());
        assert_eq!(non_budget_meta("not-a-debt"), None);
    }

    /// Every row of `sql`, each cell as its debug text, so two snapshots compare byte for byte.
    fn rows_as_text(conn: &Connection, sql: &str) -> Vec<Vec<String>> {
        let mut stmt = conn.prepare(sql).expect("prepare snapshot");
        let width = stmt.column_count();
        let rows = stmt
            .query_map([], |row| {
                let mut cells = Vec::with_capacity(width);
                for i in 0..width {
                    cells.push(format!("{:?}", row.get::<_, rusqlite::types::Value>(i)?));
                }
                Ok(cells)
            })
            .expect("query snapshot");
        let mut out = Vec::new();
        for row in rows {
            out.push(row.expect("snapshot row"));
        }
        out
    }

    /// The payment rows, and their sync rows and field clocks: what a payment write leaves alone.
    fn payment_state(conn: &Connection) -> (Vec<Vec<String>>, Vec<Vec<String>>, Vec<Vec<String>>) {
        (
            rows_as_text(conn, "SELECT * FROM debt_payments ORDER BY id"),
            rows_as_text(
                conn,
                "SELECT * FROM sync_rows WHERE tbl = 'debt_payments' ORDER BY row_id",
            ),
            rows_as_text(
                conn,
                "SELECT * FROM sync_field_clocks WHERE tbl = 'debt_payments' ORDER BY row_id, field",
            ),
        )
    }

    /// The `sync_clock` row, as text.
    fn clock_state(conn: &Connection) -> Vec<Vec<String>> {
        rows_as_text(conn, "SELECT * FROM sync_clock")
    }

    /// Each payment of a record as (id, debt id, amount), by id.
    fn payment_amounts(conn: &Connection, record_id: &str) -> Vec<(String, String, i64)> {
        let mut stmt = conn
            .prepare(
                "SELECT id, debt_id, amount_satang FROM debt_payments
                 WHERE record_id = ?1 ORDER BY id",
            )
            .expect("prepare payments");
        let rows = stmt
            .query_map(params![record_id], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?))
            })
            .expect("query payments");
        let mut out = Vec::new();
        for row in rows {
            out.push(row.expect("payment row"));
        }
        out
    }

    /// Whether the sync row of `row_id` in `tbl` is a tombstone.
    fn is_tombstone(conn: &Connection, tbl: &str, row_id: &str) -> bool {
        conn.query_row(
            "SELECT deleted FROM sync_rows WHERE tbl = ?1 AND row_id = ?2",
            params![tbl, row_id],
            |r| r.get::<_, i64>(0),
        )
        .expect("a sync row")
            == 1
    }

    /// An income record of `amount` that pays back Ann's debts, saved under `id` when one is given.
    fn payback_input(ann: &str, amount: i64, id: Option<&str>) -> RecordInput {
        let mut payback = input("income", amount, &today(), None);
        payback.id = id.map(str::to_string);
        payback.counts_as_income = false;
        payback.payback = Some(crate::db::PaybackLink {
            person_id: Some(ann.to_string()),
        });
        payback
    }

    #[test]
    fn a_note_only_resave_leaves_the_payments_and_their_sync_rows_untouched() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        save_spending(&conn, 80_000, &days_ago(2), vec![debt(&ann, "lent", 80_000)])
            .expect("owed");
        let saved = upsert_record(&conn, &payback_input(&ann, 50_000, None)).expect("payback");
        let before = payment_state(&conn);
        assert_eq!(before.0.len(), 1, "one payment to the one debt");

        // Only the note changes: the record row is written, and no payment is.
        let mut noted = payback_input(&ann, 50_000, Some(saved.id.as_str()));
        noted.note = Some("Paid back, the note only".to_string());
        upsert_record(&conn, &noted).expect("note-only re-save");
        assert_eq!(payment_state(&conn), before);

        // apply_payback on its own, with the same input: no payment moves, and no clock ticks.
        let clock = clock_state(&conn);
        apply_payback(&conn, &saved.id, &noted).expect("apply the same payback");
        assert_eq!(clock_state(&conn), clock, "sync_clock does not tick");
        assert_eq!(payment_state(&conn), before);
        cleanup(&path);
    }

    #[test]
    fn an_amount_change_updates_the_payment_in_place() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        save_spending(&conn, 80_000, &days_ago(2), vec![debt(&ann, "lent", 80_000)])
            .expect("owed");
        let saved = upsert_record(&conn, &payback_input(&ann, 50_000, None)).expect("payback");
        let before = payment_amounts(&conn, &saved.id);
        assert_eq!(before.len(), 1);
        let (old_id, debt_id, _) = before[0].clone();

        upsert_record(&conn, &payback_input(&ann, 30_000, Some(saved.id.as_str())))
            .expect("shrink the payback to 30k");

        assert_eq!(
            payment_amounts(&conn, &saved.id),
            vec![(old_id.clone(), debt_id.clone(), 30_000)],
            "the same payment, with the new amount"
        );
        assert!(!is_tombstone(&conn, "debt_payments", &old_id), "updated, not deleted");
        let stamped: Vec<String> = conn
            .prepare(
                "SELECT field FROM sync_field_clocks
                 WHERE tbl = 'debt_payments' AND row_id = ?1 ORDER BY field",
            )
            .expect("prepare the payment's field clocks")
            .query_map(params![old_id], |r| r.get(0))
            .expect("query the payment's field clocks")
            .collect::<Result<_, _>>()
            .expect("read the payment's field clocks");
        assert_eq!(
            stamped,
            vec!["amount_satang".to_string()],
            "only the amount's own clock moved with the edit"
        );
        assert_eq!(debt_by_id(&conn, &debt_id).unwrap().unwrap().paid_satang, 30_000);
        cleanup(&path);
    }

    #[test]
    fn moving_the_allocation_tombstones_the_dropped_payment_and_reuses_fixed_ids() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let older = save_spending(&conn, 30_000, &days_ago(4), vec![debt(&ann, "lent", 30_000)])
            .expect("older");
        let newer = save_spending(&conn, 50_000, &days_ago(1), vec![debt(&ann, "lent", 50_000)])
            .expect("newer");
        let (older_debt, newer_debt) = (older.debts[0].id.clone(), newer.debts[0].id.clone());

        // 30k fits the older debt alone.
        let saved = upsert_record(&conn, &payback_input(&ann, 30_000, None)).expect("payback 30k");
        let record = saved.id.clone();
        assert_eq!(payment_amounts(&conn, &record).len(), 1);

        // 60k reaches the newer debt: a new payment, under the fixed id of this record and debt.
        upsert_record(&conn, &payback_input(&ann, 60_000, Some(record.as_str())))
            .expect("payback 60k");
        let newer_payment = payment_amounts(&conn, &record)
            .into_iter()
            .find(|(_, debt, _)| *debt == newer_debt)
            .expect("a payment to the newer debt");
        assert_eq!(newer_payment.0, payment_id(&record, &newer_debt));
        assert_eq!(newer_payment.2, 30_000);

        // 30k again: the newer debt leaves the allocation, so its payment is deleted, as a tombstone.
        upsert_record(&conn, &payback_input(&ann, 30_000, Some(record.as_str())))
            .expect("payback 30k again");
        assert_eq!(payment_amounts(&conn, &record).len(), 1);
        assert!(is_tombstone(&conn, "debt_payments", &newer_payment.0));

        // 60k once more: the same id comes back live.
        upsert_record(&conn, &payback_input(&ann, 60_000, Some(record.as_str())))
            .expect("payback 60k again");
        let back = payment_amounts(&conn, &record)
            .into_iter()
            .find(|(_, debt, _)| *debt == newer_debt)
            .expect("the newer debt's payment again");
        assert_eq!(back.0, newer_payment.0);
        assert!(!is_tombstone(&conn, "debt_payments", &back.0));
        assert_eq!(debt_by_id(&conn, &older_debt).unwrap().unwrap().paid_satang, 30_000);
        assert_eq!(debt_by_id(&conn, &newer_debt).unwrap().unwrap().paid_satang, 30_000);
        cleanup(&path);
    }

    #[test]
    fn two_fresh_databases_allocating_the_same_record_to_the_same_debt_write_one_payment_id() {
        let mut seen = Vec::new();
        for _ in 0..2 {
            let (conn, path) = temp_db();
            let ann = person(&conn, "Ann");
            let owed = save_spending(&conn, 80_000, &days_ago(2), vec![debt(&ann, "lent", 80_000)])
                .expect("owed");
            // A new debt gets a random id on the phone that makes it, and a synced debt keeps that
            // id on every phone. Set the shared id here, as the sync would deliver it.
            conn.execute(
                "UPDATE debts SET id = 'debt_shared' WHERE record_id = ?1",
                params![owed.id],
            )
            .expect("the synced debt id");
            upsert_record(&conn, &payback_input(&ann, 50_000, Some("payback_shared")))
                .expect("payback");
            seen.push(payment_amounts(&conn, "payback_shared"));
            cleanup(&path);
        }
        assert_eq!(seen[0].len(), 1);
        assert_eq!(seen[0], seen[1], "both phones write the same payment");
        assert_eq!(seen[0][0].0, payment_id("payback_shared", "debt_shared"));
    }

    #[test]
    fn a_pre_fix_payment_with_a_random_id_keeps_its_id_when_its_allocation_is_unchanged() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        save_spending(&conn, 80_000, &days_ago(2), vec![debt(&ann, "lent", 80_000)])
            .expect("owed");
        let saved = upsert_record(&conn, &payback_input(&ann, 50_000, None)).expect("payback");
        let record = saved.id.clone();
        let (_, debt_id, _) = payment_amounts(&conn, &record)[0].clone();

        // Before the fix a payment got a random id: put one in place of the fixed-id payment.
        let random = Uuid::new_v4().to_string();
        conn.execute(
            "DELETE FROM debt_payments WHERE record_id = ?1",
            params![record],
        )
        .expect("drop the fixed-id payment");
        conn.execute(
            "INSERT INTO debt_payments (id, debt_id, record_id, amount_satang, created_at)
             VALUES (?1, ?2, ?3, 50000, ?4)",
            params![random, debt_id, record, now_rfc3339()],
        )
        .expect("the pre-fix payment");
        let before = payment_state(&conn);

        upsert_record(&conn, &payback_input(&ann, 50_000, Some(record.as_str())))
            .expect("re-save with the same allocation");

        assert_eq!(
            payment_amounts(&conn, &record),
            vec![(random.clone(), debt_id, 50_000)],
            "the random id is kept"
        );
        assert_eq!(payment_state(&conn), before, "no payment or sync row was written");
        cleanup(&path);
    }

    #[test]
    fn the_payback_allocation_ignores_the_records_own_payments_and_leaves_no_sync_trace() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        save_spending(&conn, 80_000, &days_ago(2), vec![debt(&ann, "lent", 80_000)])
            .expect("owed");
        let saved = upsert_record(&conn, &payback_input(&ann, 50_000, None)).expect("payback");
        let debt_id = payment_amounts(&conn, &saved.id)[0].1.clone();
        let (before, clock) = (payment_state(&conn), clock_state(&conn));

        // The debt's whole 80k is open: this record's own 50k payment is not counted against it.
        let allocation =
            payback_allocation(&conn, &saved.id, &ann, "owedToYou", 50_000).expect("allocation");
        assert_eq!(allocation, vec![(debt_id, 50_000)]);
        // The savepoint's delete was rolled back: no payment, tombstone or tick is left behind.
        assert_eq!(payment_state(&conn), before);
        assert_eq!(clock_state(&conn), clock);
        cleanup(&path);
    }

    #[test]
    fn a_payment_id_is_a_pinned_uuid_v8_of_its_record_and_debt() {
        // SHA-256 of "openjot.debt-payment", NUL, "rec_1", NUL, "debt_1", its first 16 bytes made
        // into a UUIDv8. Computed independently, so a change to the construction fails here.
        let id = payment_id("rec_1", "debt_1");
        assert_eq!(id, "f2391f3b-e619-8f89-97d8-19b364425c4b");
        assert_eq!(Uuid::parse_str(&id).expect("a uuid").get_version_num(), 8);
        assert_ne!(payment_id("debt_1", "rec_1"), id, "the parts are not interchangeable");
    }
}
