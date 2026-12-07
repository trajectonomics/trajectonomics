//! The legs of a record (ADR 0022). A salary is an income record whose legs are its
//! deductions; the record's own columns keep the wallet side (the net pay).

use std::collections::HashMap;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

use crate::db::{PaybackLink, RecordInput, RecordItem};

pub const DEDUCTION_KINDS: [&str; 4] = [
    "tax-withheld",
    "social-security",
    "provident-fund",
    "other-deduction",
];

/// The system category every salary is filed under (ADR 0022 decision 4).
pub const SALARY_CATEGORY: &str = "cat_salary";

const SINGLE_KINDS: [&str; 3] = ["tax-withheld", "social-security", "provident-fund"];
const MAX_LEGS: usize = 20;
const MAX_LABEL_CHARS: usize = 60;
const MAX_SATANG: i64 = 9_007_199_254_740_991;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecordLeg {
    pub kind: String,
    pub category_id: Option<String>,
    pub label: Option<String>,
    pub amount_satang: i64,
}

/// Trims each label, turns an empty one into `None`, and refuses one longer than 60 characters.
pub fn normalise_legs(legs: &[RecordLeg]) -> Result<Vec<RecordLeg>, String> {
    legs.iter()
        .map(|leg| {
            let label = leg
                .label
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty());
            if label.is_some_and(|s| s.chars().count() > MAX_LABEL_CHARS) {
                return Err(format!(
                    "a deduction label can be at most {MAX_LABEL_CHARS} characters"
                ));
            }
            Ok(RecordLeg {
                kind: leg.kind.clone(),
                category_id: leg.category_id.clone().filter(|s| !s.is_empty()),
                label: label.map(str::to_string),
                amount_satang: leg.amount_satang,
            })
        })
        .collect()
}

/// The record fields the leg rules read, as they will be after a save.
pub struct LegCheck {
    pub kind: String,
    pub amount_satang: i64,
    pub category_id: Option<String>,
    pub counts_as_income: bool,
    pub has_debts: bool,
    pub has_payback: bool,
    /// The holding a buy puts money into; `None` on every other record.
    pub to_holding_id: Option<String>,
    /// A balance check adjustment (`adjusts_since` is set). Its amount is lowered by plain SQL
    /// (statement.rs, wallet.rs), so it cannot carry parts.
    pub is_check_adjustment: bool,
}

/// Checks the legs a record will have after a save. Empty legs are always allowed. Deduction
/// legs follow the salary rules and category legs the split rules; a record cannot have both.
pub fn validate_legs(conn: &Connection, v: &LegCheck, legs: &[RecordLeg]) -> Result<(), String> {
    if legs.is_empty() {
        return Ok(());
    }
    let has_part = legs.iter().any(|leg| leg.kind == "category");
    let has_deduction = legs
        .iter()
        .any(|leg| DEDUCTION_KINDS.contains(&leg.kind.as_str()));
    if has_part && has_deduction {
        return Err("A record cannot mix deductions and split parts.".to_string());
    }
    if has_part {
        return check_split(conn, v, legs);
    }
    check_salary(
        &v.kind,
        v.amount_satang,
        v.category_id.as_deref(),
        v.counts_as_income,
        v.has_debts,
        v.has_payback,
        legs,
    )
}

/// A split (ADR 0022 decision 5): a spending or income record whose parts each have their own
/// category of the record's kind, with the main category keeping the rest.
fn check_split(conn: &Connection, v: &LegCheck, legs: &[RecordLeg]) -> Result<(), String> {
    if v.kind != "spending" && v.kind != "income" {
        return Err("Only a spending or income record can be split.".to_string());
    }
    if v.to_holding_id.is_some() {
        return Err("A buy cannot be split.".to_string());
    }
    if v.is_check_adjustment {
        return Err("A balance check adjustment can't be split.".to_string());
    }
    if v.kind == "income" && !v.counts_as_income {
        return Err("A split income record must count as income.".to_string());
    }
    if v.has_debts || v.has_payback {
        return Err("A split cannot carry debts or a payback.".to_string());
    }
    if legs.len() > MAX_LEGS {
        return Err(format!(
            "A split can have at most {MAX_LEGS} parts besides its main category."
        ));
    }
    let main = v
        .category_id
        .as_deref()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "A split needs a main category.".to_string())?;
    check_category_kind(conn, main, &v.kind, "The main category")?;
    if v.amount_satang > MAX_SATANG {
        return Err("The amount is too large.".to_string());
    }
    let mut seen = vec![main];
    let mut parts: i64 = 0;
    for leg in legs {
        if leg.kind != "category" {
            return Err(format!("Unsupported leg kind {}.", leg.kind));
        }
        let cid = leg
            .category_id
            .as_deref()
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "Each split part needs a category.".to_string())?;
        check_category_kind(conn, cid, &v.kind, "A split part's category")?;
        if leg.label.is_some() {
            return Err("A split part cannot have a label.".to_string());
        }
        if seen.contains(&cid) {
            return Err("Each split part needs its own category.".to_string());
        }
        seen.push(cid);
        if v.kind == "spending" && leg.amount_satang <= 0 {
            return Err("A spending split part must be more than zero.".to_string());
        }
        if v.kind == "income" && leg.amount_satang >= 0 {
            return Err("An income split part must be less than zero.".to_string());
        }
        let magnitude = leg.amount_satang.unsigned_abs();
        if magnitude > MAX_SATANG as u64 {
            return Err("A split part is too large.".to_string());
        }
        parts = parts
            .checked_add(magnitude as i64)
            .ok_or_else(|| "The parts are too large.".to_string())?;
    }
    let rest = v
        .amount_satang
        .checked_sub(parts)
        .ok_or_else(|| "The parts are too large.".to_string())?;
    if rest <= 0 {
        return Err(
            "The parts add up to the whole amount or more. Lower a part or raise the amount."
                .to_string(),
        );
    }
    Ok(())
}

fn check_category_kind(conn: &Connection, id: &str, kind: &str, who: &str) -> Result<(), String> {
    let found: Option<String> = conn
        .query_row(
            "SELECT kind FROM categories WHERE id = ?1",
            params![id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("read category: {e}"))?;
    match found {
        None => Err(format!("{who} does not exist.")),
        Some(found) if found != kind => Err(format!("{who} must be a {kind} category.")),
        Some(_) => Ok(()),
    }
}

/// A split: a record whose legs are all category parts (ADR 0022 decision 5).
pub fn is_split(legs: &[RecordLeg]) -> bool {
    !legs.is_empty() && legs.iter().all(|leg| leg.kind == "category")
}

/// The amounts a record puts under each category, as magnitudes (ADR 0022 decision 6). A split
/// lists its main category first, with the rest, then each part. Any other record is one entry.
pub fn category_parts(rec: &RecordItem) -> Vec<(Option<String>, i64)> {
    if !is_split(&rec.legs) {
        return vec![(rec.category_id.clone(), rec.amount_satang)];
    }
    let parts = rec
        .legs
        .iter()
        .fold(0i64, |sum, leg| sum.saturating_add(leg.amount_satang.saturating_abs()));
    let mut out = vec![(rec.category_id.clone(), rec.amount_satang.saturating_sub(parts))];
    out.extend(
        rec.legs
            .iter()
            .map(|leg| (leg.category_id.clone(), leg.amount_satang.saturating_abs())),
    );
    out
}

/// Checks the deduction legs of a salary: an income record on `cat_salary` that counts as
/// income, with no debts or payback, and only deductions.
fn check_salary(
    kind: &str,
    amount_satang: i64,
    category_id: Option<&str>,
    counts_as_income: bool,
    has_debts: bool,
    has_payback: bool,
    legs: &[RecordLeg],
) -> Result<(), String> {
    if legs.is_empty() {
        return Ok(());
    }
    if kind != "income" {
        return Err("A salary must be an income record.".to_string());
    }
    if category_id != Some(SALARY_CATEGORY) {
        return Err("A salary must be in the Salary category.".to_string());
    }
    if !counts_as_income {
        return Err("A salary must count as income.".to_string());
    }
    if has_debts || has_payback {
        return Err("A salary cannot carry debts or a payback.".to_string());
    }
    for leg in legs {
        if !DEDUCTION_KINDS.contains(&leg.kind.as_str()) {
            return Err(format!(
                "Unsupported leg kind {}.",
                leg.kind
            ));
        }
        if leg.category_id.is_some() {
            return Err("A deduction leg cannot have a category.".to_string());
        }
        if leg.label.is_some() && leg.kind != "other-deduction" {
            return Err("Only an other deduction can have a label.".to_string());
        }
        if leg
            .label
            .as_deref()
            .is_some_and(|s| s.chars().count() > MAX_LABEL_CHARS)
        {
            return Err(format!(
                "A deduction label can be at most {MAX_LABEL_CHARS} characters."
            ));
        }
        if leg.amount_satang <= 0 {
            return Err("A deduction must be more than zero.".to_string());
        }
    }
    for single in SINGLE_KINDS {
        if legs.iter().filter(|leg| leg.kind == single).count() > 1 {
            return Err(format!("A salary can have at most one {single} deduction."));
        }
    }
    if legs.len() > MAX_LEGS {
        return Err(format!("A salary can have at most {MAX_LEGS} deductions."));
    }
    if amount_satang <= 0 {
        return Err("The net pay must be more than zero.".to_string());
    }
    if amount_satang > MAX_SATANG {
        return Err("The amount is too large.".to_string());
    }
    legs.iter()
        .try_fold(amount_satang, |gross, leg| {
            gross
                .checked_add(leg.amount_satang)
                .filter(|total| *total <= MAX_SATANG)
        })
        .ok_or_else(|| "The gross pay is too large.".to_string())?;
    Ok(())
}

/// The gross pay: the net pay plus every deduction.
pub fn gross_satang(net: i64, legs: &[RecordLeg]) -> i64 {
    net.saturating_add(legs.iter().map(|leg| leg.amount_satang).sum::<i64>())
}

/// The signed legs of the record as a ledger transaction (ADR 0022 decision 3): the wallet, the
/// main category (which makes the sum zero), then each stored leg.
pub fn ledger_legs(kind: &str, amount_satang: i64, legs: &[RecordLeg]) -> Vec<i64> {
    let wallet = if kind == "income" {
        amount_satang
    } else {
        -amount_satang
    };
    let stored: i64 = legs.iter().map(|leg| leg.amount_satang).sum();
    let mut out = vec![wallet, -(wallet + stored)];
    out.extend(legs.iter().map(|leg| leg.amount_satang));
    out
}

/// Fills `legs` for a batch of records in one query, ordered by position.
pub fn attach(conn: &Connection, records: &mut [RecordItem]) -> Result<(), String> {
    if records.is_empty() {
        return Ok(());
    }
    let ids: Vec<String> = records.iter().map(|r| r.id.clone()).collect();
    let ids_json = serde_json::to_string(&ids).map_err(|e| e.to_string())?;

    let mut by_record: HashMap<String, Vec<RecordLeg>> = HashMap::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT record_id, kind, category_id, label, amount_satang
                 FROM record_legs
                 WHERE record_id IN (SELECT value FROM json_each(?1))
                 ORDER BY record_id, position",
            )
            .map_err(|e| format!("prepare record legs: {e}"))?;
        let rows = stmt
            .query_map(params![ids_json], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    RecordLeg {
                        kind: r.get(1)?,
                        category_id: r.get(2)?,
                        label: r.get(3)?,
                        amount_satang: r.get(4)?,
                    },
                ))
            })
            .map_err(|e| format!("query record legs: {e}"))?;
        for row in rows {
            let (record_id, leg) = row.map_err(|e| e.to_string())?;
            by_record.entry(record_id).or_default().push(leg);
        }
    }
    for record in records.iter_mut() {
        record.legs = by_record.remove(&record.id).unwrap_or_default();
    }
    Ok(())
}

/// The legs a record has now, in position order.
pub fn legs_of(conn: &Connection, record_id: &str) -> Result<Vec<RecordLeg>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT kind, category_id, label, amount_satang FROM record_legs
             WHERE record_id = ?1 ORDER BY position",
        )
        .map_err(|e| format!("prepare record legs: {e}"))?;
    let rows = stmt
        .query_map(params![record_id], |r| {
            Ok(RecordLeg {
                kind: r.get(0)?,
                category_id: r.get(1)?,
                label: r.get(2)?,
                amount_satang: r.get(3)?,
            })
        })
        .map_err(|e| format!("query record legs: {e}"))?;
    rows.collect::<Result<_, _>>().map_err(|e| e.to_string())
}

/// Replaces every leg of a record with `legs`, at positions 0..n. Unchanged legs are not
/// written at all: `legs` is one synced field (ADR 0022 decision 1), and #583's triggers stamp
/// its clock on any write to `record_legs`, so a note-only edit must not look like a legs edit.
pub fn replace_legs(conn: &Connection, record_id: &str, legs: &[RecordLeg]) -> Result<(), String> {
    if legs_of(conn, record_id)? == legs {
        return Ok(());
    }
    conn.execute(
        "DELETE FROM record_legs WHERE record_id = ?1",
        params![record_id],
    )
    .map_err(|e| format!("delete record legs: {e}"))?;
    for (position, leg) in legs.iter().enumerate() {
        conn.execute(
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
        )
        .map_err(|e| format!("insert record leg: {e}"))?;
    }
    Ok(())
}

/// Whether the record will carry debts or a payback once `input` is saved: a listed debt or
/// payback link decides it, and an absent one keeps what the record has.
pub fn debts_and_payback_after(
    conn: &Connection,
    input: &RecordInput,
) -> Result<(bool, bool), String> {
    let record_id = input.id.as_deref().filter(|s| !s.is_empty());
    let has_debts = match input.debts.as_ref() {
        Some(list) => !list.is_empty(),
        None => match record_id {
            Some(id) => conn
                .query_row(
                    "SELECT EXISTS (SELECT 1 FROM debts WHERE record_id = ?1)",
                    params![id],
                    |r| r.get::<_, bool>(0),
                )
                .map_err(|e| format!("read record debts: {e}"))?,
            None => false,
        },
    };
    let has_payback = match input.payback.as_ref() {
        Some(PaybackLink { person_id }) => person_id.is_some(),
        None => match record_id {
            Some(id) => {
                let paid: i64 = conn
                    .query_row(
                        "SELECT COALESCE(SUM(amount_satang), 0) FROM debt_payments WHERE record_id = ?1",
                        params![id],
                        |r| r.get(0),
                    )
                    .map_err(|e| format!("read record payback: {e}"))?;
                paid > 0
            }
            None => false,
        },
    };
    Ok((has_debts, has_payback))
}

/// The newest income record that has a deduction leg, with its legs, debts and tags.
pub fn last_salary(conn: &Connection) -> Result<Option<RecordItem>, String> {
    let kinds = DEDUCTION_KINDS.map(|kind| format!("'{kind}'")).join(", ");
    let id: Option<String> = conn
        .query_row(
            &format!(
                "SELECT r.id FROM records r
                 WHERE r.kind = 'income'
                   AND EXISTS (SELECT 1 FROM record_legs l WHERE l.record_id = r.id AND l.kind IN ({kinds}))
                 ORDER BY r.local_date DESC, COALESCE(r.local_time, '00:00') DESC, r.created_at DESC
                 LIMIT 1"
            ),
            [],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("read last salary: {e}"))?;
    match id {
        Some(id) => crate::db::get_record_by_id(conn, &id),
        None => Ok(None),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{RecordInput, get_record_by_id, init_db, save_typed_record};
    use crate::holdings::{BuyHoldingInput, NewHoldingInput, buy_holding};
    use chrono::Local;
    use uuid::Uuid;

    fn temp_db() -> (Connection, std::path::PathBuf) {
        let path = std::env::temp_dir().join(format!("moojot-legs-{}.sqlite3", Uuid::new_v4()));
        (init_db(&path).expect("init db"), path)
    }

    fn cleanup(path: &std::path::Path) {
        for suffix in ["", "-wal", "-shm"] {
            let mut file = path.as_os_str().to_os_string();
            file.push(suffix);
            let _ = std::fs::remove_file(file);
        }
    }

    fn leg(kind: &str, amount_satang: i64) -> RecordLeg {
        RecordLeg {
            kind: kind.to_string(),
            category_id: None,
            label: None,
            amount_satang,
        }
    }

    fn standard_legs() -> Vec<RecordLeg> {
        vec![
            leg("tax-withheld", 210_000),
            leg("social-security", 75_000),
            leg("provident-fund", 250_000),
        ]
    }

    fn salary(id: Option<&str>, net: i64, date: &str, legs: Option<Vec<RecordLeg>>) -> RecordInput {
        RecordInput {
            id: id.map(str::to_string),
            kind: "income".to_string(),
            amount_satang: net,
            local_date: date.to_string(),
            local_time: None,
            account_id: Some("kbank".to_string()),
            category_id: Some("cat_salary".to_string()),
            payee_raw: None,
            note: None,
            tag_ids: Vec::new(),
            recurring_frequency: None,
            pocket_id: None,
            to_account_id: None,
            to_pocket_id: None,
            to_holding_id: None,
            units: None,
            counts_as_income: true,
            out_of_budget: false,
            debts: None,
            payback: None,
            legs,
        }
    }

    fn today() -> String {
        Local::now().date_naive().format("%Y-%m-%d").to_string()
    }

    fn refusal(
        kind: &str,
        net: i64,
        category: Option<&str>,
        counts_as_income: bool,
        has_debts: bool,
        has_payback: bool,
        legs: &[RecordLeg],
    ) -> String {
        let (conn, path) = temp_db();
        let check = LegCheck {
            kind: kind.to_string(),
            amount_satang: net,
            category_id: category.map(str::to_string),
            counts_as_income,
            has_debts,
            has_payback,
            to_holding_id: None,
            is_check_adjustment: false,
        };
        let err = validate_legs(&conn, &check, legs).expect_err("refused");
        cleanup(&path);
        err
    }

    fn check_of(kind: &str, amount: i64, category: Option<&str>) -> LegCheck {
        LegCheck {
            kind: kind.to_string(),
            amount_satang: amount,
            category_id: category.map(str::to_string),
            counts_as_income: true,
            has_debts: false,
            has_payback: false,
            to_holding_id: None,
            is_check_adjustment: false,
        }
    }

    #[test]
    fn salary_round_trips_with_legs_gross_and_a_zero_ledger() {
        let (conn, path) = temp_db();
        let net = 4_465_000;
        let legs = standard_legs();
        let saved = save_typed_record(&conn, &salary(None, net, "2026-03-01", Some(legs.clone())))
            .expect("save salary");
        assert_eq!(saved.legs, legs);
        assert_eq!(saved.amount_satang, net);

        let read = get_record_by_id(&conn, &saved.id).unwrap().expect("record");
        assert_eq!(read.legs, legs);
        let in_range =
            crate::analytics::query_records_in_range(&conn, "2026-03-01", "2026-03-31", None)
                .expect("range");
        let row = in_range
            .iter()
            .find(|r| r.id == saved.id)
            .expect("in range");
        assert_eq!(row.legs, legs);

        assert_eq!(gross_satang(net, &read.legs), 5_000_000);
        let ledger = ledger_legs("income", net, &read.legs);
        assert_eq!(
            ledger,
            vec![4_465_000, -5_000_000, 210_000, 75_000, 250_000]
        );
        assert_eq!(ledger.iter().sum::<i64>(), 0);
        cleanup(&path);
    }

    #[test]
    fn validate_refuses_each_bad_salary_with_its_reason() {
        let legs = standard_legs();
        let cat = Some("cat_salary");
        assert!(refusal("spending", 1, cat, true, false, false, &legs).contains("income record"));
        assert!(
            refusal("income", 1, Some("cat_food"), true, false, false, &legs)
                .contains("Salary category")
        );
        assert!(refusal("income", 1, cat, false, false, false, &legs).contains("count as income"));
        assert!(refusal("income", 1, cat, true, true, false, &legs).contains("debts or a payback"));
        assert!(refusal("income", 1, cat, true, false, true, &legs).contains("debts or a payback"));
        let mixed = vec![
            leg("tax-withheld", 10),
            RecordLeg {
                category_id: Some("cat_wages".into()),
                ..leg("category", 10)
            },
        ];
        assert!(
            refusal("income", 1, cat, true, false, false, &mixed)
                .contains("cannot mix deductions and split parts")
        );
        assert!(
            refusal("income", 1, cat, true, false, false, &[leg("category", 10)])
                .contains("needs a category")
        );
        let categorised = vec![RecordLeg {
            category_id: Some("cat_food".into()),
            ..leg("tax-withheld", 10)
        }];
        assert!(
            refusal("income", 1, cat, true, false, false, &categorised)
                .contains("cannot have a category")
        );
        let labelled = vec![RecordLeg {
            label: Some("Gym".into()),
            ..leg("tax-withheld", 10)
        }];
        assert!(
            refusal("income", 1, cat, true, false, false, &labelled)
                .contains("Only an other deduction")
        );
        assert!(
            refusal(
                "income",
                1,
                cat,
                true,
                false,
                false,
                &[leg("tax-withheld", 0)]
            )
            .contains("more than zero")
        );
        let two_tax = vec![leg("tax-withheld", 10), leg("tax-withheld", 20)];
        assert!(
            refusal("income", 100, cat, true, false, false, &two_tax)
                .contains("at most one tax-withheld")
        );
        let too_many: Vec<RecordLeg> = (0..21).map(|_| leg("other-deduction", 10)).collect();
        assert!(
            refusal("income", 1_000, cat, true, false, false, &too_many).contains("at most 20")
        );
        assert!(
            refusal("income", 0, cat, true, false, false, &legs)
                .contains("net pay must be more than zero")
        );
        assert!(
            refusal(
                "income",
                MAX_SATANG,
                cat,
                true,
                false,
                false,
                &[leg("tax-withheld", 1)]
            )
            .contains("too large")
        );
        let long_label = RecordLeg {
            label: Some("x".repeat(61)),
            ..leg("other-deduction", 10)
        };
        assert!(
            refusal("income", 100, cat, true, false, false, &[long_label]).contains("at most 60")
        );
    }

    #[test]
    fn a_valid_salary_and_an_empty_leg_list_are_allowed() {
        let (conn, path) = temp_db();
        assert!(
            validate_legs(
                &conn,
                &check_of("income", 4_465_000, Some("cat_salary")),
                &standard_legs()
            )
            .is_ok()
        );
        let no_legs = check_of("spending", 100, None);
        assert!(validate_legs(&conn, &LegCheck { has_debts: true, has_payback: true, ..no_legs }, &[]).is_ok());
        cleanup(&path);
    }

    #[test]
    fn labels_are_trimmed_emptied_or_refused_when_too_long() {
        let legs = vec![
            RecordLeg {
                label: Some("  Gym  ".into()),
                ..leg("other-deduction", 10)
            },
            RecordLeg {
                label: Some("   ".into()),
                ..leg("other-deduction", 20)
            },
        ];
        let normal = normalise_legs(&legs).expect("normalise");
        assert_eq!(normal[0].label.as_deref(), Some("Gym"));
        assert_eq!(normal[1].label, None);
        let long = vec![RecordLeg {
            label: Some("y".repeat(61)),
            ..leg("other-deduction", 10)
        }];
        assert!(normalise_legs(&long).is_err());
    }

    #[test]
    fn legs_none_keeps_them_and_an_empty_list_clears_them() {
        let (conn, path) = temp_db();
        let saved = save_typed_record(
            &conn,
            &salary(None, 4_465_000, "2026-03-01", Some(standard_legs())),
        )
        .expect("save");
        let kept = save_typed_record(
            &conn,
            &salary(Some(&saved.id), 4_000_000, "2026-03-01", None),
        )
        .expect("edit without legs");
        assert_eq!(kept.legs, standard_legs());
        assert_eq!(kept.amount_satang, 4_000_000);

        let cleared = save_typed_record(
            &conn,
            &salary(Some(&saved.id), 5_000_000, "2026-03-01", Some(Vec::new())),
        )
        .expect("clear legs");
        assert!(cleared.legs.is_empty());
        cleanup(&path);
    }

    #[test]
    fn a_kind_change_with_legs_is_refused_and_writes_nothing() {
        let (conn, path) = temp_db();
        let saved = save_typed_record(
            &conn,
            &salary(None, 4_465_000, "2026-03-01", Some(standard_legs())),
        )
        .expect("save");
        let mut spending = salary(Some(&saved.id), 4_465_000, "2026-03-01", None);
        spending.kind = "spending".to_string();
        spending.category_id = None;
        assert!(save_typed_record(&conn, &spending).is_err());
        let read = get_record_by_id(&conn, &saved.id)
            .unwrap()
            .expect("still there");
        assert_eq!(read.kind, "income");
        assert_eq!(read.legs, standard_legs());
        cleanup(&path);
    }

    #[test]
    fn deleting_the_record_deletes_its_legs() {
        let (conn, path) = temp_db();
        let saved = save_typed_record(
            &conn,
            &salary(None, 4_465_000, "2026-03-01", Some(standard_legs())),
        )
        .expect("save");
        conn.execute(
            "DELETE FROM records WHERE id = ?1",
            rusqlite::params![saved.id],
        )
        .unwrap();
        let left: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM record_legs WHERE record_id = ?1",
                rusqlite::params![saved.id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(left, 0);
        cleanup(&path);
    }

    #[test]
    fn the_backup_carries_each_records_legs() {
        let (conn, path) = temp_db();
        let saved = save_typed_record(
            &conn,
            &salary(None, 4_465_000, "2026-03-01", Some(standard_legs())),
        )
        .expect("save");
        let backup = crate::commands::backup_payload(&conn).expect("backup");
        let record = backup["records"]
            .as_array()
            .expect("records")
            .iter()
            .find(|r| r["id"] == saved.id)
            .expect("record in backup");
        assert_eq!(record["legs"].as_array().map(Vec::len), Some(3));
        assert_eq!(record["legs"][0]["kind"], "tax-withheld");
        assert_eq!(record["legs"][0]["amountSatang"], 210_000);
        cleanup(&path);
    }

    #[test]
    fn summary_income_and_the_wallet_count_the_net_pay_only() {
        let (conn, path) = temp_db();
        let date = today();
        conn.execute(
            "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
             VALUES ('anchor-kbank', 'kbank', NULL, 1000000, '2026-01-01', '2026-01-01T00:00:00+00:00')",
            [],
        )
        .unwrap();
        let before = crate::wallet::build_wallets(&conn).expect("wallets");
        let kbank_before = before
            .wallets
            .iter()
            .find(|w| w.account.id == "kbank")
            .and_then(|w| w.balance_satang);
        save_typed_record(
            &conn,
            &salary(None, 4_465_000, &date, Some(standard_legs())),
        )
        .expect("save");
        let summary = crate::analytics::build_summary_payload(&conn, 0, "income", None, false)
            .expect("summary");
        assert_eq!(summary.income_satang, 4_465_000);
        let after = crate::wallet::build_wallets(&conn).expect("wallets");
        let kbank_after = after
            .wallets
            .iter()
            .find(|w| w.account.id == "kbank")
            .and_then(|w| w.balance_satang);
        assert_eq!(kbank_before, Some(1_000_000));
        assert_eq!(kbank_after, Some(5_465_000));
        cleanup(&path);
    }

    #[test]
    fn last_salary_is_the_newest_record_with_deductions() {
        let (conn, path) = temp_db();
        assert!(last_salary(&conn).unwrap().is_none());
        save_typed_record(
            &conn,
            &salary(
                None,
                4_000_000,
                "2026-02-01",
                Some(vec![leg("tax-withheld", 1_000)]),
            ),
        )
        .expect("february");
        save_typed_record(
            &conn,
            &salary(None, 4_465_000, "2026-03-01", Some(standard_legs())),
        )
        .expect("march");
        let mut plain = salary(None, 999, "2026-04-01", None);
        plain.category_id = None;
        plain.counts_as_income = true;
        save_typed_record(&conn, &plain).expect("plain income in April");
        let newest = last_salary(&conn).unwrap().expect("a salary");
        assert_eq!(newest.local_date, "2026-03-01");
        assert_eq!(newest.amount_satang, 4_465_000);
        assert_eq!(newest.legs, standard_legs());
        cleanup(&path);
    }

    fn part(category: &str, amount_satang: i64) -> RecordLeg {
        RecordLeg {
            kind: "category".to_string(),
            category_id: Some(category.to_string()),
            label: None,
            amount_satang,
        }
    }

    fn spending(
        id: Option<&str>,
        amount: i64,
        date: &str,
        legs: Option<Vec<RecordLeg>>,
    ) -> RecordInput {
        RecordInput {
            kind: "spending".to_string(),
            category_id: Some("cat_food".to_string()),
            counts_as_income: false,
            ..salary(id, amount, date, legs)
        }
    }

    #[test]
    fn a_spending_split_keeps_its_rest_and_lists_its_parts() {
        let (conn, path) = temp_db();
        let legs = vec![part("cat_necessities", 40_000)];
        let saved = save_typed_record(&conn, &spending(None, 100_000, &today(), Some(legs.clone())))
            .expect("save split");
        assert_eq!(saved.legs, legs);
        let read = get_record_by_id(&conn, &saved.id).unwrap().expect("record");
        assert_eq!(read.legs, legs);
        assert_eq!(
            ledger_legs("spending", 100_000, &read.legs).iter().sum::<i64>(),
            0
        );
        assert_eq!(
            category_parts(&read),
            vec![
                (Some("cat_food".to_string()), 60_000),
                (Some("cat_necessities".to_string()), 40_000)
            ]
        );
        cleanup(&path);
    }

    #[test]
    fn an_income_split_takes_its_negative_part_as_a_credit() {
        let (conn, path) = temp_db();
        let legs = vec![part("cat_gifts_in", -40_000)];
        let saved = save_typed_record(&conn, &salary(None, 100_000, &today(), Some(legs.clone())))
            .expect("save income split");
        let read = get_record_by_id(&conn, &saved.id).unwrap().expect("record");
        assert_eq!(read.legs, legs);
        assert_eq!(
            ledger_legs("income", 100_000, &read.legs),
            vec![100_000, -60_000, -40_000]
        );
        assert_eq!(
            category_parts(&read),
            vec![
                (Some("cat_salary".to_string()), 60_000),
                (Some("cat_gifts_in".to_string()), 40_000)
            ]
        );
        cleanup(&path);
    }

    #[test]
    fn a_split_refuses_each_bad_part_with_its_reason() {
        let (conn, path) = temp_db();
        let spend = |amount: i64| check_of("spending", amount, Some("cat_food"));
        let income = |amount: i64| check_of("income", amount, Some("cat_salary"));
        let necessities = || part("cat_necessities", 40_000);
        let cases: Vec<(LegCheck, Vec<RecordLeg>, &str)> = vec![
            (spend(100_000), vec![part("cat_necessities", -40_000)], "must be more than zero"),
            (spend(100_000), vec![part("cat_necessities", 0)], "must be more than zero"),
            (income(100_000), vec![part("cat_gifts_in", 40_000)], "less than zero"),
            (spend(100_000), vec![part("cat_food", 40_000)], "its own category"),
            (
                spend(100_000),
                vec![part("cat_necessities", 10_000), part("cat_necessities", 20_000)],
                "its own category",
            ),
            (
                spend(100_000),
                vec![RecordLeg { category_id: None, ..necessities() }],
                "needs a category",
            ),
            (
                spend(100_000),
                vec![RecordLeg { label: Some("Gym".into()), ..necessities() }],
                "cannot have a label",
            ),
            (spend(100_000), vec![part("cat_salary", 40_000)], "must be a spending category"),
            (spend(100_000), vec![part("cat_nope", 40_000)], "does not exist"),
            (
                LegCheck { category_id: None, ..spend(100_000) },
                vec![necessities()],
                "needs a main category",
            ),
            (
                check_of("spending", 100_000, Some("cat_nope")),
                vec![necessities()],
                "main category does not exist",
            ),
            (
                check_of("spending", 100_000, Some("cat_salary")),
                vec![necessities()],
                "main category must be a spending category",
            ),
            (spend(100_000), vec![part("cat_necessities", 100_000)], "add up to the whole amount"),
            (spend(100_000), vec![part("cat_necessities", MAX_SATANG + 1)], "too large"),
            (spend(MAX_SATANG + 1), vec![necessities()], "amount is too large"),
            (
                spend(100_000),
                (0..21).map(|_| part("cat_necessities", 10)).collect(),
                "at most 20",
            ),
            (
                LegCheck { to_holding_id: Some("holding".into()), ..spend(100_000) },
                vec![necessities()],
                "cannot be split",
            ),
            (
                LegCheck { kind: "transfer".into(), ..spend(100_000) },
                vec![necessities()],
                "Only a spending or income record",
            ),
            (
                LegCheck { counts_as_income: false, ..income(100_000) },
                vec![part("cat_gifts_in", -40_000)],
                "must count as income",
            ),
            (
                LegCheck { has_debts: true, ..spend(100_000) },
                vec![necessities()],
                "debts or a payback",
            ),
            (
                spend(100_000),
                vec![leg("tax-withheld", 10), part("cat_necessities", 10)],
                "cannot mix deductions and split parts",
            ),
        ];
        for (check, legs, reason) in cases {
            let err = validate_legs(&conn, &check, &legs).expect_err(reason);
            assert!(err.contains(reason), "expected {reason:?}, got {err:?}");
        }
        cleanup(&path);
    }

    #[test]
    fn a_split_is_summed_by_part_in_summary_and_its_category_budget() {
        let (conn, path) = temp_db();
        save_typed_record(
            &conn,
            &spending(None, 100_000, &today(), Some(vec![part("cat_necessities", 40_000)])),
        )
        .expect("save split");
        let summary = crate::analytics::build_summary_payload(&conn, 0, "spending", None, false)
            .expect("summary");
        assert_eq!(summary.spending_satang, 100_000);
        let amount_of = |id: &str| {
            summary
                .by_category
                .iter()
                .find(|c| c.category_id.as_deref() == Some(id))
                .map(|c| c.amount_satang)
        };
        assert_eq!(amount_of("cat_food"), Some(60_000));
        assert_eq!(amount_of("cat_necessities"), Some(40_000));

        conn.execute_batch(
            "INSERT INTO budgets (id, scope_type, scope_id, period_type, limit_satang, alert_threshold_pct)
             VALUES ('b-necessities', 'category', 'cat_necessities', 'monthly', 100000, 80);",
        )
        .expect("insert budget");
        let budget = crate::analytics::build_budgets(&conn, 0, None)
            .expect("budgets")
            .into_iter()
            .find(|b| b.id == "b-necessities")
            .expect("budget");
        assert_eq!(budget.spent_satang, 40_000);
        cleanup(&path);
    }

    #[test]
    fn an_out_of_budget_split_is_left_out_of_the_budget_view_and_counted_with_the_tick() {
        let (conn, path) = temp_db();
        let mut input = spending(
            None,
            100_000,
            &today(),
            Some(vec![part("cat_necessities", 40_000)]),
        );
        input.out_of_budget = true;
        save_typed_record(&conn, &input).expect("save split");

        let budget_view = crate::analytics::build_summary_payload(&conn, 0, "spending", None, false)
            .expect("budget view");
        assert_eq!(budget_view.spending_satang, 0);
        assert!(budget_view.by_category.is_empty());

        let tick = crate::analytics::build_summary_payload(&conn, 0, "spending", None, true)
            .expect("tick view");
        assert_eq!(tick.spending_satang, 100_000);
        let part_of = |id: &str| {
            tick.by_category
                .iter()
                .find(|c| c.category_id.as_deref() == Some(id))
                .map(|c| (c.amount_satang, c.non_budget_satang))
        };
        assert_eq!(part_of("cat_food"), Some((60_000, 60_000)));
        assert_eq!(part_of("cat_necessities"), Some((40_000, 40_000)));
        cleanup(&path);
    }

    #[test]
    fn edit_split_transactions_is_off_by_default_and_round_trips() {
        let (conn, path) = temp_db();
        let mut settings = crate::db::load_settings(&conn).expect("settings");
        assert!(!settings.edit_split_transactions);
        settings.edit_split_transactions = true;
        crate::db::save_settings(&conn, &settings).expect("save");
        assert!(
            crate::db::load_settings(&conn)
                .expect("reload")
                .edit_split_transactions
        );
        cleanup(&path);
    }

    #[test]
    fn the_salary_category_cannot_be_deleted_and_comes_back_with_a_salary() {
        let (conn, path) = temp_db();
        let saved = save_typed_record(
            &conn,
            &salary(None, 4_465_000, "2026-03-01", Some(standard_legs())),
        )
        .expect("save");
        let refused = crate::commands::delete_category_in_db(&conn, SALARY_CATEGORY)
            .expect_err("Salary is refused");
        assert!(refused.contains("Salary category"), "{refused}");
        let kept = get_record_by_id(&conn, &saved.id).unwrap().unwrap();
        assert_eq!(kept.category_id.as_deref(), Some(SALARY_CATEGORY));
        assert_eq!(kept.legs, standard_legs());

        // A database where Salary was archived before this rule: the next salary restores it.
        conn.execute(
            "UPDATE categories SET archived = 1 WHERE id = ?1",
            rusqlite::params![SALARY_CATEGORY],
        )
        .unwrap();
        save_typed_record(
            &conn,
            &salary(None, 4_465_000, "2026-04-01", Some(standard_legs())),
        )
        .expect("save the next salary");
        let archived: i64 = conn
            .query_row(
                "SELECT archived FROM categories WHERE id = ?1",
                rusqlite::params![SALARY_CATEGORY],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(archived, 0);

        // Any other category still deletes as before.
        crate::commands::delete_category_in_db(&conn, "cat_wages").expect("wages archive");
        cleanup(&path);
    }

    #[test]
    fn saving_unchanged_legs_writes_no_leg_row() {
        let (conn, path) = temp_db();
        let saved = save_typed_record(
            &conn,
            &salary(None, 4_465_000, "2026-03-01", Some(standard_legs())),
        )
        .expect("save");
        conn.execute_batch(
            "CREATE TEMP TABLE leg_writes (what TEXT);
             CREATE TEMP TRIGGER leg_insert AFTER INSERT ON record_legs
               BEGIN INSERT INTO leg_writes VALUES ('insert'); END;
             CREATE TEMP TRIGGER leg_delete AFTER DELETE ON record_legs
               BEGIN INSERT INTO leg_writes VALUES ('delete'); END;
             CREATE TEMP TRIGGER leg_update AFTER UPDATE ON record_legs
               BEGIN INSERT INTO leg_writes VALUES ('update'); END;",
        )
        .unwrap();
        let writes = |conn: &Connection| -> i64 {
            conn.query_row("SELECT COUNT(*) FROM leg_writes", [], |r| r.get(0))
                .unwrap()
        };

        // A note-only edit sends the same legs, as the Salary form does.
        let mut note_only = salary(
            Some(&saved.id),
            4_465_000,
            "2026-03-01",
            Some(standard_legs()),
        );
        note_only.note = Some("March".to_string());
        let edited = save_typed_record(&conn, &note_only).expect("note-only edit");
        assert_eq!(edited.note.as_deref(), Some("March"));
        assert_eq!(edited.legs, standard_legs());
        assert_eq!(writes(&conn), 0, "unchanged legs are not rewritten");

        // A real change to the legs is written.
        let mut fewer = standard_legs();
        fewer.pop();
        save_typed_record(
            &conn,
            &salary(Some(&saved.id), 4_715_000, "2026-03-01", Some(fewer.clone())),
        )
        .expect("legs edit");
        assert!(writes(&conn) > 0, "changed legs are written");
        assert_eq!(get_record_by_id(&conn, &saved.id).unwrap().unwrap().legs, fewer);
        cleanup(&path);
    }

    #[test]
    fn a_category_a_split_uses_cannot_be_deleted_and_a_split_leaves_salary_archived() {
        let (conn, path) = temp_db();
        conn.execute(
            "UPDATE categories SET archived = 1 WHERE id = ?1",
            rusqlite::params![SALARY_CATEGORY],
        )
        .unwrap();
        let saved = save_typed_record(
            &conn,
            &spending(None, 100_000, &today(), Some(vec![part("cat_necessities", 40_000)])),
        )
        .expect("save split");
        let salary_archived: i64 = conn
            .query_row(
                "SELECT archived FROM categories WHERE id = ?1",
                rusqlite::params![SALARY_CATEGORY],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(salary_archived, 1, "only a salary restores the Salary category");

        for used in ["cat_food", "cat_necessities"] {
            let refused = crate::commands::delete_category_in_db(&conn, used)
                .expect_err("a category a split uses is refused");
            assert!(refused.contains("used by a split"), "{refused}");
        }
        let kept = get_record_by_id(&conn, &saved.id).unwrap().unwrap();
        assert_eq!(kept.category_id.as_deref(), Some("cat_food"));
        assert_eq!(kept.legs, vec![part("cat_necessities", 40_000)]);

        // Once the split is a plain record again, the category deletes as before.
        save_typed_record(&conn, &spending(Some(&saved.id), 100_000, &today(), Some(vec![])))
            .expect("unsplit");
        crate::commands::delete_category_in_db(&conn, "cat_necessities").expect("now deletable");
        cleanup(&path);
    }

    fn buy_of(id: &str, legs: Option<Vec<RecordLeg>>) -> BuyHoldingInput {
        BuyHoldingInput {
            holding_id: None,
            new_holding: Some(NewHoldingInput {
                account_id: "bitkub".to_string(),
                asset_class: "crypto".to_string(),
                market: None,
                name: "BTC".to_string(),
            }),
            record: RecordInput {
                kind: "transfer".to_string(),
                account_id: Some("bitkub".to_string()),
                category_id: None,
                units: Some("0.5".to_string()),
                ..salary(Some(id), 100_000, &today(), legs)
            },
        }
    }

    #[test]
    fn a_buy_with_no_legs_clears_a_split_and_a_buy_without_legs_is_refused() {
        let (conn, path) = temp_db();
        let split = save_typed_record(
            &conn,
            &spending(None, 100_000, &today(), Some(vec![part("cat_necessities", 40_000)])),
        )
        .expect("save split");
        let holdings = || -> i64 {
            conn.query_row("SELECT COUNT(*) FROM holdings", [], |r| r.get(0))
                .unwrap()
        };

        let refused_holdings = holdings();
        let refused = buy_holding(&conn, &buy_of(&split.id, None)).expect_err("refused");
        assert!(refused.contains("split"), "{refused}");
        assert_eq!(holdings(), refused_holdings, "a refused buy writes no holding");
        let kept = get_record_by_id(&conn, &split.id).unwrap().unwrap();
        assert_eq!(kept.kind, "spending");
        assert_eq!(kept.legs, vec![part("cat_necessities", 40_000)]);

        let bought = buy_holding(&conn, &buy_of(&split.id, Some(vec![]))).expect("buy");
        assert_eq!(bought.kind, "transfer");
        assert!(bought.to_holding_id.is_some());
        assert!(bought.legs.is_empty());
        assert!(legs_of(&conn, &split.id).unwrap().is_empty());
        cleanup(&path);
    }

    #[test]
    fn a_balance_check_adjustment_cannot_be_split() {
        let (conn, path) = temp_db();
        let plain = save_typed_record(&conn, &spending(None, 100_000, &today(), None))
            .expect("save record");
        conn.execute(
            "UPDATE records SET adjusts_since = ?2 WHERE id = ?1",
            params![plain.id, "2026-01-01"],
        )
        .unwrap();

        let refused = save_typed_record(
            &conn,
            &spending(
                Some(&plain.id),
                100_000,
                &today(),
                Some(vec![part("cat_necessities", 40_000)]),
            ),
        )
        .expect_err("an adjustment is not split");
        assert!(
            refused.contains("A balance check adjustment can't be split."),
            "{refused}"
        );
        assert!(legs_of(&conn, &plain.id).unwrap().is_empty());

        save_typed_record(&conn, &spending(Some(&plain.id), 90_000, &today(), None))
            .expect("an adjustment still saves without parts");
        cleanup(&path);
    }
}
