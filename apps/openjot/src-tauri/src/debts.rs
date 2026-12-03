//! Money owed back (ADR 0013): a Person, and a debt that is part of one spending record.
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

/// Someone who owes money back, as the pickers list them.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonItem {
    pub id: String,
    pub name: String,
    pub contact_key: Option<String>,
    pub archived: bool,
    pub open_satang: i64,
    pub open_count: i64,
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
}

/// One debt, with the record it belongs to and the payments that paid it.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DebtItem {
    pub id: String,
    pub kind: String,
    pub amount_satang: i64,
    pub paid_satang: i64,
    pub outstanding_satang: i64,
    pub non_budget_satang: i64,
    pub status: String,
    pub forgiven_at: Option<String>,
    pub created_at: String,
    pub person_id: String,
    pub person_name: String,
    pub record: DebtRecordRef,
    pub payments: Vec<DebtPaymentRef>,
}

/// The spending record a debt belongs to, as the Debts screen lists it.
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

/// Writing a payback: pay these debts (or the Person's open ones, oldest first) with a new
/// income record that does not count as income.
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
}

/// Creates the three tables, their indexes and the one view every SQL total reads.
/// Idempotent, so `init_db` may run on a database that already has them.
pub fn add_debt_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS people (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            contact_key TEXT,
            archived INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS debts (
            id TEXT PRIMARY KEY,
            record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
            person_id TEXT NOT NULL REFERENCES people(id),
            kind TEXT NOT NULL CHECK (kind IN ('lent', 'reimbursement')),
            amount_satang INTEGER NOT NULL CHECK (amount_satang > 0),
            forgiven_at TEXT,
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

        -- The one definition of a record's non-budget part (ADR 0013 rule 5).
        CREATE VIEW IF NOT EXISTS record_non_budget AS
        SELECT d.record_id AS record_id,
               SUM(CASE WHEN d.forgiven_at IS NULL THEN d.amount_satang
                        ELSE MIN(d.amount_satang,
                                 COALESCE((SELECT SUM(p.amount_satang) FROM debt_payments p
                                           WHERE p.debt_id = d.id), 0))
                   END) AS non_budget_satang
        FROM debts d
        GROUP BY d.record_id;
        "#,
    )
    .map_err(|e| format!("create debt tables: {e}"))
}

fn now_rfc3339() -> String {
    Local::now().to_rfc3339()
}

/// The computed Summary entries that carry the non-budget part (ADR 0013).
pub const NON_BUDGET_LENT: &str = "nonbudget:lent";
pub const NON_BUDGET_REIMBURSEMENT: &str = "nonbudget:reimbursement";
pub const NON_BUDGET_PAYBACK: &str = "nonbudget:payback";

/// The Summary entry a debt kind belongs to.
pub(crate) fn non_budget_id(debt_kind: &str) -> Option<&'static str> {
    match debt_kind {
        "lent" => Some(NON_BUDGET_LENT),
        "reimbursement" => Some(NON_BUDGET_REIMBURSEMENT),
        _ => None,
    }
}

/// The label, icon and colour of one computed non-budget entry.
pub(crate) fn non_budget_meta(id: &str) -> Option<(&'static str, &'static str, &'static str, &'static str)> {
    match id {
        NON_BUDGET_LENT => Some(("Lent", "ให้ยืม", "hand-coins", "#94a3b8")),
        NON_BUDGET_REIMBURSEMENT => Some(("To reimburse", "รอเบิกคืน", "briefcase", "#a1a1aa")),
        NON_BUDGET_PAYBACK => Some(("Paid back", "ได้เงินคืน", "rotate-ccw", "#94a3b8")),
        _ => None,
    }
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
    let mut non_budget: HashMap<String, i64> = HashMap::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT d.id, d.record_id, d.person_id, p.name, d.kind, d.amount_satang,
                        COALESCE((SELECT SUM(x.amount_satang) FROM debt_payments x WHERE x.debt_id = d.id), 0),
                        d.forgiven_at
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
                ))
            })
            .map_err(|e| format!("query record debts: {e}"))?;
        for row in rows {
            let (record_id, id, person_id, person_name, kind, amount, paid, forgiven) =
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
            };
            *non_budget.entry(record_id.clone()).or_insert(0) += debt.non_budget_satang;
            by_record.entry(record_id).or_default().push(debt);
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

/// Replaces a record's debts from `input.debts`, or refuses the write.
pub(crate) fn apply_debts(conn: &Connection, record_id: &str, input: &RecordInput) -> Result<(), String> {
    let existing = debts_for_record(conn, record_id)?;
    let amount = input.amount_satang;

    match input.debts.as_ref() {
        None => {
            if !existing.is_empty() && input.kind != "spending" {
                return Err("debts_need_spending".to_string());
            }
            let sum: i64 = existing.iter().map(|d| d.amount_satang).sum();
            if amount < sum {
                return Err("debts_exceed_amount".to_string());
            }
            Ok(())
        }
        Some(list) => {
            if input.kind != "spending" && !list.is_empty() {
                return Err("debts_need_spending".to_string());
            }
            let mut sum = 0i64;
            for debt in list {
                if !matches!(debt.kind.as_str(), "lent" | "reimbursement") || debt.amount_satang <= 0 {
                    return Err("invalid_debt".to_string());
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
                let current = debt
                    .id
                    .as_deref()
                    .and_then(|id| existing.iter().find(|row| row.id == id));
                match current {
                    Some(row) => {
                        if debt.amount_satang < row.paid_satang {
                            return Err("debt_has_paybacks".to_string());
                        }
                        conn.execute(
                            "UPDATE debts SET person_id = ?2, kind = ?3, amount_satang = ?4 WHERE id = ?1",
                            params![row.id, debt.person_id, debt.kind, debt.amount_satang],
                        )
                        .map_err(|e| format!("update debt: {e}"))?;
                        keep.push(row.id.clone());
                    }
                    None => {
                        let id = Uuid::new_v4().to_string();
                        conn.execute(
                            "INSERT INTO debts (id, record_id, person_id, kind, amount_satang, forgiven_at, created_at)
                             VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6)",
                            params![id, record_id, debt.person_id, debt.kind, debt.amount_satang, now_rfc3339()],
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
    }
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
            params![Uuid::new_v4().to_string(), debt_id, record_id, amount, now],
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

/// Applies `input.payback` to a record that was just written.
pub(crate) fn apply_payback(conn: &Connection, record_id: &str, input: &RecordInput) -> Result<(), String> {
    match input.payback.as_ref() {
        None => {
            let paid = payments_sum(conn, record_id)?;
            if input.kind != "income" {
                conn.execute("DELETE FROM debt_payments WHERE record_id = ?1", params![record_id])
                    .map_err(|e| format!("delete payback rows: {e}"))?;
                return Ok(());
            }
            if paid > input.amount_satang {
                trim_payments(conn, record_id, input.amount_satang)?;
            }
            Ok(())
        }
        Some(PaybackLink { person_id: None }) => {
            conn.execute("DELETE FROM debt_payments WHERE record_id = ?1", params![record_id])
                .map_err(|e| format!("delete payback rows: {e}"))?;
            Ok(())
        }
        Some(PaybackLink { person_id: Some(person) }) => {
            if input.kind != "income" {
                return Err("payback_needs_income".to_string());
            }
            if !person_exists(conn, person)? {
                return Err("unknown_person".to_string());
            }
            conn.execute(
                "UPDATE records SET counts_as_income = 0 WHERE id = ?1",
                params![record_id],
            )
            .map_err(|e| format!("mark payback: {e}"))?;
            conn.execute("DELETE FROM debt_payments WHERE record_id = ?1", params![record_id])
                .map_err(|e| format!("delete payback rows: {e}"))?;
            let debts = open_debts_for_person(conn, person)?;
            let allocations = allocate(&debts, input.amount_satang);
            write_payments(conn, record_id, &allocations)
        }
    }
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

/// Writes a payback record into a slot with exactly the given payments (the wallet's
/// balance reconcile path), and returns it.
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
    let name = person_name(conn, person_id)?;
    let record = crate::db::upsert_record(
        conn,
        &RecordInput {
            id: None,
            kind: "income".to_string(),
            amount_satang: payments.iter().map(|(_, amount)| *amount).sum(),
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
            to_holding_id: None,
            units: None,
            counts_as_income: false,
            debts: None,
            payback: None,
        },
    )?;
    write_payments(conn, &record.id, payments)?;
    if let Some(stamp) = created_at {
        conn.execute(
            "UPDATE records SET created_at = ?2, updated_at = ?2 WHERE id = ?1",
            params![record.id, stamp],
        )
        .map_err(|e| format!("stamp payback record: {e}"))?;
    }
    crate::db::get_record_by_id(conn, &record.id)?
        .ok_or_else(|| "payback record disappeared".to_string())
}

/// Writes an income record that pays this Person's debts, in one transaction.
pub fn pay_back(conn: &Connection, input: &PayBackInput) -> Result<RecordItem, String> {
    if input.amount_satang <= 0 {
        return Err("invalid_amount".to_string());
    }
    if !person_exists(conn, &input.person_id)? {
        return Err("unknown_person".to_string());
    }
    let targets = match input.debt_ids.as_ref() {
        Some(ids) if !ids.is_empty() => {
            let mut rows = Vec::new();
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
                rows.push(found);
            }
            rows
        }
        _ => open_debts_for_person(conn, &input.person_id)?,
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
    let name = person_name(db, &input.person_id)?;
    let record = crate::db::upsert_record(
        db,
        &RecordInput {
            id: None,
            kind: "income".to_string(),
            amount_satang: input.amount_satang,
            local_date: input.local_date.clone(),
            local_time: Some(Local::now().format("%H:%M").to_string()),
            account_id: input.account_id.clone().filter(|s| !s.is_empty()),
            category_id: None,
            payee_raw: Some(name),
            note: Some("Paid back".to_string()),
            tag_ids: Vec::new(),
            recurring_frequency: None,
            pocket_id: input.pocket_id.clone().filter(|s| !s.is_empty()),
            to_account_id: None,
            to_pocket_id: None,
            to_holding_id: None,
            units: None,
            counts_as_income: false,
            debts: None,
            payback: None,
        },
    )?;
    write_payments(db, &record.id, &allocations)?;

    if let Some(tx) = tx {
        tx.commit().map_err(|e| format!("commit pay back: {e}"))?;
    }
    crate::db::get_record_by_id(conn, &record.id)?
        .ok_or_else(|| "payback record disappeared".to_string())
}

fn debt_item(conn: &Connection, id: &str) -> Result<Option<DebtItem>, String> {
    let row = conn
        .query_row(
            "SELECT d.id, d.kind, d.amount_satang,
                    COALESCE((SELECT SUM(x.amount_satang) FROM debt_payments x WHERE x.debt_id = d.id), 0),
                    d.forgiven_at, d.created_at, d.person_id, p.name,
                    r.id, r.local_date, r.amount_satang, r.payee_raw, r.note, r.category_id,
                    r.account_id, r.pocket_id
             FROM debts d
             JOIN people p ON p.id = d.person_id
             JOIN records r ON r.id = d.record_id
             WHERE d.id = ?1",
            params![id],
            |r| {
                let amount: i64 = r.get(2)?;
                let paid: i64 = r.get(3)?;
                let forgiven: Option<String> = r.get(4)?;
                Ok(DebtItem {
                    id: r.get(0)?,
                    kind: r.get(1)?,
                    amount_satang: amount,
                    paid_satang: paid,
                    outstanding_satang: outstanding_of(amount, paid),
                    non_budget_satang: non_budget_part(amount, paid, forgiven.as_deref()),
                    status: debt_status(amount, paid, forgiven.as_deref()).to_string(),
                    forgiven_at: forgiven,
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
            "SELECT id, name, contact_key, archived FROM people WHERE archived = 0",
        )
        .map_err(|e| format!("prepare people: {e}"))?;
    let rows = stmt
        .query_map([], |r| {
            Ok(PersonItem {
                id: r.get(0)?,
                name: r.get(1)?,
                contact_key: r.get(2)?,
                archived: r.get::<_, i32>(3)? != 0,
                open_satang: 0,
                open_count: 0,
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
            if open {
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

fn person_item(conn: &Connection, id: &str) -> Result<PersonItem, String> {
    let (name, contact_key, archived) = conn
        .query_row(
            "SELECT name, contact_key, archived FROM people WHERE id = ?1",
            params![id],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, i32>(2)? != 0,
                ))
            },
        )
        .map_err(|_| "unknown_person".to_string())?;
    let debts = query_debts(conn, "d.person_id = ?1", &id)?;
    let mut open_satang = 0;
    let mut open_count = 0;
    let mut last_kind = None;
    let mut latest: Option<String> = None;
    for debt in &debts {
        if debt.forgiven_at.is_none() && debt.outstanding() > 0 {
            open_satang += debt.outstanding();
            open_count += 1;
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
        archived,
        open_satang,
        open_count,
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

    if let Some(id) = input.id.as_deref().filter(|s| !s.is_empty()) {
        if person_by_id(conn, id)?.is_none() {
            return Err("unknown_person".to_string());
        }
        conn.execute(
            // A rename without a contact key keeps the person's link to their contact.
            "UPDATE people SET name = ?2, contact_key = COALESCE(?3, contact_key) WHERE id = ?1",
            params![id, name, contact_key],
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
            conn.execute("UPDATE people SET name = ?2 WHERE id = ?1", params![id, name])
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
            "UPDATE people SET contact_key = COALESCE(?2, contact_key) WHERE id = ?1",
            params![id, contact_key],
        )
        .map_err(|e| format!("update person: {e}"))?;
        return person_item(conn, &id);
    }

    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO people (id, name, contact_key, archived, created_at) VALUES (?1, ?2, ?3, 0, ?4)",
        params![id, name, contact_key, now_rfc3339()],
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
            Ok(r.get::<_, String>(0)?)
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
            .prepare("SELECT id, name, contact_key, archived, created_at FROM people ORDER BY created_at")
            .map_err(|e| format!("prepare people export: {e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok(serde_json::json!({
                    "id": r.get::<_, String>(0)?,
                    "name": r.get::<_, String>(1)?,
                    "contactKey": r.get::<_, Option<String>>(2)?,
                    "archived": r.get::<_, i32>(3)? != 0,
                    "createdAt": r.get::<_, String>(4)?,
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
                "SELECT id, record_id, person_id, kind, amount_satang, forgiven_at, created_at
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
                    "createdAt": r.get::<_, String>(6)?,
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

/// The open-debt totals Home shows, all time and ignoring the account filter.
pub(crate) fn open_debt_totals(conn: &Connection) -> Result<(i64, i64), String> {
    conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(amount_satang - paid), 0)
         FROM (SELECT d.amount_satang,
                      COALESCE((SELECT SUM(x.amount_satang) FROM debt_payments x WHERE x.debt_id = d.id), 0) AS paid
               FROM debts d WHERE d.forgiven_at IS NULL)
         WHERE amount_satang > paid",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .map_err(|e| format!("open debt totals: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::analytics::{build_budgets, build_compare_payload, build_home_payload, build_summary_payload};
    use crate::db::{get_record_by_id, init_db, upsert_record, RecordInput};
    use crate::wallet::{slot_balance, reconcile_balance, ReconcilePayback, ReconcileBalanceInput};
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
                    })
                    .collect()
            }),
            payback: None,
        }
    }

    fn save_spending(conn: &Connection, amount: i64, date: &str, debts: Vec<DebtSpec>) -> Result<RecordItem, String> {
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
        debt_by_id(conn, id).expect("debt").expect("found").status_of()
    }

    impl DebtRow {
        fn status_of(&self) -> String {
            debt_status(self.amount_satang, self.paid_satang, self.forgiven_at.as_deref()).to_string()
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
        assert_eq!(category_amount(&on, "cat_food"), Some(40_000));
        assert_eq!(category_amount(&on, NON_BUDGET_LENT), Some(80_000));
        let lent = on
            .by_category
            .iter()
            .find(|row| row.category_id.as_deref() == Some(NON_BUDGET_LENT))
            .expect("lent entry");
        assert!(lent.non_budget);
        assert_eq!(lent.count, 1);
        cleanup(&path);
    }

    #[test]
    fn writes_refuse_bad_debts_and_bad_people() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");

        let err = save_spending(&conn, 100_000, &today(), vec![debt(&ann, "lent", 100_001)]).unwrap_err();
        assert_eq!(err, "debts_exceed_amount");

        let err = save_spending(&conn, 100_000, &today(), vec![debt(&ann, "gift", 1_000)]).unwrap_err();
        assert_eq!(err, "invalid_debt");

        let err = save_spending(&conn, 100_000, &today(), vec![debt("nobody", "lent", 1_000)]).unwrap_err();
        assert_eq!(err, "unknown_person");

        let err = upsert_record(
            &conn,
            &input("income", 100_000, &today(), Some(vec![debt(&ann, "lent", 1_000)])),
        )
        .unwrap_err();
        assert_eq!(err, "debts_need_spending");

        let saved = save_spending(&conn, 100_000, &today(), vec![debt(&ann, "lent", 50_000)]).expect("saved");
        let debt_id = saved.debts[0].id.clone();

        let mut changed_kind = input("income", 100_000, &today(), None);
        changed_kind.id = Some(saved.id.clone());
        assert_eq!(upsert_record(&conn, &changed_kind).unwrap_err(), "debts_need_spending");

        pay_back(&conn, &pay(&ann, 20_000, &today(), Some(vec![debt_id.clone()]))).expect("pay back");
        assert_eq!(debt_status_of(&conn, &debt_id), "open");

        let mut lowered = input("spending", 100_000, &today(), None);
        lowered.id = Some(saved.id.clone());
        lowered.debts = Some(vec![crate::db::DebtInput {
            id: Some(debt_id.clone()),
            person_id: ann.clone(),
            kind: "lent".to_string(),
            amount_satang: 10_000,
        }]);
        assert_eq!(upsert_record(&conn, &lowered).unwrap_err(), "debt_has_paybacks");

        let mut dropped = input("spending", 100_000, &today(), Some(vec![]));
        dropped.id = Some(saved.id.clone());
        assert_eq!(upsert_record(&conn, &dropped).unwrap_err(), "debt_has_paybacks");

        let err = save_person(
            &conn,
            &PersonInput {
                id: None,
                name: "  ".to_string(),
                contact_key: None,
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
            },
        )
        .unwrap_err();
        assert_eq!(err, "invalid_name");
        assert_eq!(archive_person(&conn, &ann).unwrap_err(), "person_has_open_debts");

        let mut spending_payback = input("spending", 50_000, &today(), None);
        spending_payback.payback = Some(crate::db::PaybackLink {
            person_id: Some(ann.clone()),
        });
        assert_eq!(upsert_record(&conn, &spending_payback).unwrap_err(), "payback_needs_income");

        // A balance check settles debts with at most the difference it found.
        let office = person(&conn, "Office");
        let owed = save_spending(&conn, 100_000, &today(), vec![debt(&office, "reimbursement", 100_000)])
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
        let older = save_spending(&conn, 30_000, &days_ago(4), vec![debt(&ann, "lent", 30_000)]).expect("older");
        let newer = save_spending(&conn, 50_000, &days_ago(1), vec![debt(&ann, "lent", 50_000)]).expect("newer");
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
        let owed = save_spending(&conn, 80_000, &days_ago(2), vec![debt(&ann, "lent", 80_000)]).expect("owed");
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
        let older = save_spending(&conn, 30_000, &days_ago(4), vec![debt(&ann, "lent", 30_000)]).expect("older");
        let newer = save_spending(&conn, 50_000, &days_ago(1), vec![debt(&ann, "lent", 50_000)]).expect("newer");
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
        let owed = save_spending(&conn, 50_000, &today(), vec![debt(&ann, "lent", 50_000)]).expect("owed");
        let debt_id = owed.debts[0].id.clone();
        pay_back(&conn, &pay(&ann, 20_000, &today(), Some(vec![debt_id.clone()]))).expect("pay back");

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
        let owed = save_spending(&conn, 80_000, &days_ago(3), vec![debt(&ann, "lent", 80_000)]).expect("owed");
        let kept = save_spending(&conn, 40_000, &days_ago(2), vec![debt(&ann, "lent", 40_000)]).expect("kept");
        let paid = pay_back(&conn, &pay(&ann, 80_000, &today(), Some(vec![owed.debts[0].id.clone()])))
            .expect("pay back");

        conn.execute("DELETE FROM records WHERE id = ?1", params![owed.id]).expect("delete spending");
        assert_eq!(count_rows(&conn, "debts"), 1, "deleted record's debt is gone");
        assert_eq!(count_rows(&conn, "debt_payments"), 0, "its payments are gone");
        let survivor = get_record_by_id(&conn, &paid.id).unwrap().expect("payback stays");
        assert_eq!(survivor.kind, "income");
        assert!(!survivor.counts_as_income);
        assert!(survivor.payback.is_none());

        pay_back(&conn, &pay(&ann, 40_000, &today(), Some(vec![kept.debts[0].id.clone()]))).expect("pay kept");
        let payback_id: String = conn
            .query_row(
                "SELECT record_id FROM debt_payments WHERE debt_id = ?1",
                params![kept.debts[0].id],
                |r| r.get(0),
            )
            .expect("payment record");
        conn.execute("DELETE FROM records WHERE id = ?1", params![payback_id]).expect("delete payback");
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
        let ann_debt = save_spending(&conn, 50_000, &days_ago(4), vec![debt(&ann, "lent", 50_000)]).expect("ann");
        let ben_debt = save_spending(&conn, 20_000, &days_ago(3), vec![debt(&ben, "lent", 20_000)]).expect("ben");
        insert_anchor(&conn, 100_000, &today(), &now_rfc3339());

        reconcile_balance(
            &conn,
            &ReconcileBalanceInput {
                account_id: "kbank".to_string(),
                pocket_id: None,
                actual_satang: 170_000,
                local_date: today(),
                resolution: None,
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
        assert_eq!(count_rows(&conn, "records"), 4, "two spending records and two paybacks");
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
        let ann_debt = save_spending(&conn, 50_000, &days_ago(4), vec![debt(&ann, "lent", 50_000)]).expect("ann");
        let ben_debt = save_spending(&conn, 20_000, &days_ago(3), vec![debt(&ben, "lent", 20_000)]).expect("ben");
        insert_anchor(&conn, 100_000, &today(), &now_rfc3339());
        let before = count_rows(&conn, "records");
        reconcile_balance(
            &conn,
            &ReconcileBalanceInput {
                account_id: "kbank".to_string(),
                pocket_id: None,
                actual_satang: 180_000,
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
        assert_eq!(count_rows(&conn, "records"), before + 3, "two paybacks and the 100 adjustment");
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
            },
        )
        .expect("first");
        let by_key = save_person(
            &conn,
            &PersonInput {
                id: None,
                name: "Annabel".to_string(),
                contact_key: Some("lookup-ann".to_string()),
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
            vec![debt(&ann, "lent", 40_000), debt(&ann, "reimbursement", 40_000)],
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
        assert_eq!(category_amount(&summary, NON_BUDGET_REIMBURSEMENT), Some(40_000));
        cleanup(&path);
    }

    #[test]
    fn the_non_budget_view_matches_attach() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        save_spending(&conn, 120_000, &today(), vec![debt(&ann, "lent", 40_000)]).expect("split");
        let owed = save_spending(&conn, 80_000, &days_ago(2), vec![debt(&ann, "lent", 80_000)]).expect("owed");
        let record = pay_back(&conn, &pay(&ann, 30_000, &today(), Some(vec![owed.debts[0].id.clone()])))
            .expect("pay back");
        set_debt_forgiven(&conn, &owed.debts[0].id, true).expect("forgive");

        let records = crate::analytics::query_records_in_range(&conn, "1970-01-01", "2999-12-31", None)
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
            assert_eq!(view.unwrap_or(0), rec.non_budget_satang, "record {}", rec.id);
        }
        let _ = record;
        cleanup(&path);
    }

    #[test]
    fn export_rows_lists_people_debts_and_payments() {
        let (conn, path) = temp_db();
        let ann = person(&conn, "Ann");
        let standing = person(&conn, "Office");
        let spent = save_spending(&conn, 80_000, &today(), vec![debt(&ann, "lent", 80_000)]).expect("owed");
        pay_back(&conn, &pay(&ann, 20_000, &today(), Some(vec![spent.debts[0].id.clone()]))).expect("pay back");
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
        let owed = save_spending(&conn, 80_000, &today(), vec![debt(&ann, "lent", 80_000)]).expect("owed");
        let paid = pay_back(&conn, &pay(&ann, 20_000, &today(), Some(vec![owed.debts[0].id.clone()])))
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
        let owed = save_spending(&conn, 10_000, &days_ago(2), vec![debt(&ann, "lent", 10_000)]).expect("owed");
        let debt_id = owed.debts[0].id.clone();

        let twice = pay_back(&conn, &pay(&ann, 20_000, &today(), Some(vec![debt_id.clone(), debt_id.clone()])));
        assert_eq!(twice.unwrap_err(), "invalid_payback");

        set_debt_forgiven(&conn, &debt_id, true).expect("forgive");
        let forgiven = pay_back(&conn, &pay(&ann, 10_000, &today(), Some(vec![debt_id.clone()])));
        assert_eq!(forgiven.unwrap_err(), "nothing_owed");
        // Nothing open is left, so Ann can be archived.
        archive_person(&conn, &ann).expect("archive with only a forgiven debt");

        let linked = save_person(
            &conn,
            &PersonInput { id: None, name: "Ben".to_string(), contact_key: Some("lookup-ben".to_string()) },
        )
        .expect("save ben");
        let renamed = save_person(
            &conn,
            &PersonInput { id: Some(linked.id.clone()), name: "Benny".to_string(), contact_key: None },
        )
        .expect("rename ben");
        assert_eq!(renamed.name, "Benny");
        assert_eq!(renamed.contact_key.as_deref(), Some("lookup-ben"));
        cleanup(&path);
    }
}
