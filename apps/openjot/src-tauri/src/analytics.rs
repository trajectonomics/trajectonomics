use std::collections::BTreeMap;

use chrono::{Datelike, Duration, Local, NaiveDate};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::db::{
    compute_streaks, fetch_tags_for_record, list_categories, list_tags, load_settings,
    first_occurrence_on_or_after, next_occurrence, FutureRecordItem, RecordItem,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PeriodRange {
    pub start_date: String,
    pub end_date: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DayGroup {
    pub local_date: String,
    pub day_of_week: String,
    pub day_number: u32,
    pub spending_satang: i64,
    pub income_satang: i64,
    pub transfer_count: usize,
    pub records: Vec<RecordItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomePayload {
    pub period: PeriodRange,
    pub total_spending_satang: i64,
    pub total_income_satang: i64,
    pub total_transfer_satang: i64,
    pub remaining_satang: i64,
    pub day_groups: Vec<DayGroup>,
    pub future_records: Vec<FutureRecordItem>,
    pub future_total_satang: i64,
    pub needs_review_count: usize,
    pub today_jotted_count: usize,
    pub sync_streak_days: i32,
    pub categorize_streak_days: i32,
    pub best_streak_days: i32,
    /// Open debts across every period and account: what Home's Debts card shows.
    /// `openDebt*` is what people owe the person; `oweDebt*` is what the person owes.
    pub open_debt_count: i64,
    pub open_debt_satang: i64,
    pub owe_debt_count: i64,
    pub owe_debt_satang: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryBreakdown {
    pub category_id: Option<String>,
    pub name_en: String,
    pub name_th: String,
    pub icon: String,
    pub color: String,
    pub amount_satang: i64,
    /// The part of `amount_satang` that is outside the budget (ADR 0019). A real category
    /// keeps it, so a tile can show how much of its colour is outside the budget.
    #[serde(default)]
    pub non_budget_satang: i64,
    pub count: usize,
    pub percentage: f64,
    /// True only for the computed `nonbudget:*` entries (ADR 0013).
    #[serde(default)]
    pub non_budget: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TagBreakdown {
    pub tag_id: String,
    pub name: String,
    pub color: String,
    pub amount_satang: i64,
    pub count: usize,
    pub percentage: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SummaryPayload {
    pub period: PeriodRange,
    pub income_satang: i64,
    pub spending_satang: i64,
    pub transfer_satang: i64,
    pub remaining_satang: i64,
    pub by_category: Vec<CategoryBreakdown>,
    pub by_tag: Vec<TagBreakdown>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrendBar {
    pub label: String,
    pub start_date: String,
    pub end_date: String,
    pub amount_satang: i64,
    pub is_current: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComparePayload {
    pub bars: Vec<TrendBar>,
    pub average_satang: i64,
    pub current_satang: i64,
    pub delta_vs_average_satang: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BudgetItem {
    pub id: String,
    pub scope_type: String,
    pub scope_id: Option<String>,
    pub scope_label: String,
    pub scope_icon: Option<String>,
    pub scope_color: String,
    pub period_type: String,
    pub limit_satang: i64,
    pub spent_satang: i64,
    pub remaining_satang: i64,
    pub spent_pct: f64,
    pub today_pace_pct: f64,
    pub avg_daily_spent_satang: i64,
    pub avg_daily_remaining_satang: i64,
    pub days_remaining: i64,
    pub alert_threshold_pct: i32,
}

const MONTH_SHORT_EN: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

pub fn compute_month_period(offset: i32, month_start_day: i32) -> (NaiveDate, NaiveDate, String) {
    compute_month_period_on(Local::now().date_naive(), offset, month_start_day)
}

/// `compute_month_period` for a given today, so the period rule is testable without the clock.
pub fn compute_month_period_on(
    today: NaiveDate,
    offset: i32,
    month_start_day: i32,
) -> (NaiveDate, NaiveDate, String) {
    let start_day = month_start_day.clamp(1, 28) as u32;

    // Anchor month based on whether today >= start_day
    let mut base_year = today.year();
    let mut base_month = today.month() as i32;
    if today.day() < start_day {
        base_month -= 1;
        if base_month < 1 {
            base_month = 12;
            base_year -= 1;
        }
    }

    let total_months = base_year * 12 + (base_month - 1) + offset;
    let y = total_months.div_euclid(12);
    let m = (total_months.rem_euclid(12) + 1) as u32;

    let start = NaiveDate::from_ymd_opt(y, m, start_day).unwrap_or(today);
    let next_total = total_months + 1;
    let ny = next_total.div_euclid(12);
    let nm = (next_total.rem_euclid(12) + 1) as u32;
    let next_start = NaiveDate::from_ymd_opt(ny, nm, start_day).unwrap_or(start + Duration::days(30));
    let end = next_start - Duration::days(1);

    let label = if start_day == 1 {
        format!("{} {}", MONTH_SHORT_EN[(m - 1) as usize], y % 100)
    } else {
        format!(
            "{} {} - {} {}",
            start.day(),
            MONTH_SHORT_EN[(start.month() - 1) as usize],
            end.day(),
            MONTH_SHORT_EN[(end.month() - 1) as usize]
        )
    };
    (start, end, label)
}

pub fn query_records_in_range(
    conn: &Connection,
    start_ymd: &str,
    end_ymd: &str,
    account_ids: Option<&[String]>,
) -> Result<Vec<RecordItem>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT r.id, r.kind, r.amount_satang, r.currency, r.local_date, r.local_time,
                    r.account_id, r.category_id, r.payee_raw, r.note, r.source, r.parse_status,
                    r.is_reviewed, r.recurring_rule_id, s.trans_ref, s.qr_raw, s.ocr_text, s.image_path, r.created_at,
                    r.pocket_id, r.to_account_id, r.to_pocket_id, r.counts_as_income,
                    r.category_confirmed, r.to_holding_id, r.units, r.out_of_budget,
                    r.sender_acct_last4, r.receiver_acct_last4
             FROM records r
             LEFT JOIN slips s ON s.record_id = r.id
             WHERE r.local_date >= ?1 AND r.local_date <= ?2
             ORDER BY r.local_date DESC, COALESCE(r.local_time, '00:00') DESC, r.created_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![start_ymd, end_ymd], |r| {
            Ok(RecordItem {
                id: r.get(0)?,
                kind: r.get(1)?,
                amount_satang: r.get(2)?,
                currency: r.get(3)?,
                local_date: r.get(4)?,
                local_time: r.get(5)?,
                account_id: r.get(6)?,
                category_id: r.get(7)?,
                payee_raw: r.get(8)?,
                note: r.get(9)?,
                source: r.get(10)?,
                parse_status: r.get(11)?,
                is_reviewed: r.get::<_, i32>(12)? != 0,
                recurring_rule_id: r.get(13)?,
                tag_ids: Vec::new(),
                slip_ref: r.get(14)?,
                slip_qr_raw: r.get(15)?,
                slip_ocr_text: r.get(16)?,
                slip_image_path: r.get(17)?,
                created_at: r.get(18)?,
                pocket_id: r.get(19)?,
                to_account_id: r.get(20)?,
                to_pocket_id: r.get(21)?,
                counts_as_income: r.get::<_, i32>(22)? != 0,
                category_confirmed: r.get::<_, i32>(23)? != 0,
                to_holding_id: r.get(24)?,
                units: r.get(25)?,
                out_of_budget: r.get::<_, i32>(26)? != 0,
                sender_acct_last4: r.get(27)?,
                receiver_acct_last4: r.get(28)?,
                debts: Vec::new(),
                non_budget_satang: 0,
                payback: None,
                legs: Vec::new(),
            })
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for item in rows {
        let mut rec = item.map_err(|e| e.to_string())?;
        if let Some(filter) = account_ids
            && !filter.is_empty() {
                let matched = rec
                    .account_id
                    .as_ref()
                    .map(|a| filter.iter().any(|f| f == a))
                    .unwrap_or(false);
                if !matched {
                    continue;
                }
            }
        rec.tag_ids = fetch_tags_for_record(conn, &rec.id);
        out.push(rec);
    }
    crate::debts::attach(conn, &mut out)?;
    crate::legs::attach(conn, &mut out)?;
    Ok(out)
}

pub fn build_home_payload(
    conn: &Connection,
    period_offset: i32,
    account_ids: Option<&[String]>,
) -> Result<HomePayload, String> {
    let settings = load_settings(conn)?;
    let (start, end, label) = compute_month_period(period_offset, settings.month_start_day);
    let start_ymd = start.format("%Y-%m-%d").to_string();
    let end_ymd = end.format("%Y-%m-%d").to_string();

    let records = query_records_in_range(conn, &start_ymd, &end_ymd, account_ids)?;

    let mut total_spending = 0i64;
    let mut total_income = 0i64;
    let mut total_transfer = 0i64;
    let mut needs_review_count = 0usize;
    let mut today_jotted_count = 0usize;
    let today_ymd = Local::now().format("%Y-%m-%d").to_string();

    let mut by_day: BTreeMap<String, Vec<RecordItem>> = BTreeMap::new();
    for rec in records {
        match rec.kind.as_str() {
            // Budget view: only the record's own part counts, never what is owed back, and an
            // income record's borrowed part is left out the same way (ADR 0015).
            "spending" => total_spending += rec.amount_satang - rec.non_budget_satang,
            "income" => {
                if rec.counts_as_income {
                    total_income += rec.amount_satang - rec.non_budget_satang;
                }
            }
            "transfer" => total_transfer += rec.amount_satang,
            _ => {}
        }
        if rec.parse_status != "ok" {
            needs_review_count += 1;
        }
        if rec.created_at.starts_with(&today_ymd) && rec.source.starts_with("slip") {
            today_jotted_count += 1;
        }
        by_day.entry(rec.local_date.clone()).or_default().push(rec);
    }

    let mut day_groups: Vec<DayGroup> = Vec::new();
    for (date_str, recs) in by_day.into_iter().rev() {
        let parsed = NaiveDate::parse_from_str(&date_str, "%Y-%m-%d")
            .unwrap_or_else(|_| Local::now().date_naive());
        let dow = if date_str == today_ymd {
            "Today".to_string()
        } else {
            parsed.format("%a").to_string()
        };
        let spending_satang = recs
            .iter()
            .filter(|r| r.kind == "spending")
            .map(|r| r.amount_satang - r.non_budget_satang)
            .sum();
        let income_satang = recs
            .iter()
            .filter(|r| r.kind == "income" && r.counts_as_income)
            .map(|r| r.amount_satang - r.non_budget_satang)
            .sum();
        let transfer_count = recs.iter().filter(|r| r.kind == "transfer").count();

        day_groups.push(DayGroup {
            local_date: date_str,
            day_of_week: dow,
            day_number: parsed.day(),
            spending_satang,
            income_satang,
            transfer_count,
            records: recs,
        });
    }

    let future_records = upcoming_occurrences(conn, start, end)?;
    let future_total_satang: i64 = future_records
        .iter()
        .filter(|f| f.kind == "spending")
        .map(|f| f.amount_satang)
        .sum();

    let (sync_streak, cat_streak, best_streak) = compute_streaks(conn);
    let debt_totals = crate::debts::open_debt_totals(conn)?;

    Ok(HomePayload {
        period: PeriodRange {
            start_date: start_ymd,
            end_date: end_ymd,
            label,
        },
        total_spending_satang: total_spending,
        total_income_satang: total_income,
        total_transfer_satang: total_transfer,
        remaining_satang: total_income - total_spending,
        day_groups,
        future_records,
        future_total_satang,
        needs_review_count,
        today_jotted_count,
        sync_streak_days: sync_streak,
        categorize_streak_days: cat_streak,
        best_streak_days: best_streak,
        open_debt_count: debt_totals.open_count,
        open_debt_satang: debt_totals.open_satang,
        owe_debt_count: debt_totals.owe_count,
        owe_debt_satang: debt_totals.owe_satang,
    })
}

pub fn build_summary_payload(
    conn: &Connection,
    period_offset: i32,
    kind: &str,
    account_ids: Option<&[String]>,
    include_non_budget: bool,
) -> Result<SummaryPayload, String> {
    let settings = load_settings(conn)?;
    let (start, end, label) = compute_month_period(period_offset, settings.month_start_day);
    let start_ymd = start.format("%Y-%m-%d").to_string();
    let end_ymd = end.format("%Y-%m-%d").to_string();

    let records = query_records_in_range(conn, &start_ymd, &end_ymd, account_ids)?;
    let categories = list_categories(conn)?;
    let tags = list_tags(conn)?;

    let mut income = 0i64;
    let mut spending = 0i64;
    let mut transfer = 0i64;

    /// One Summary entry: its amount, how many records it holds and the outside-budget part.
    #[derive(Default)]
    struct CategoryTotal {
        amount: i64,
        count: usize,
        non_budget: i64,
    }

    let mut cat_totals: BTreeMap<Option<String>, CategoryTotal> = BTreeMap::new();
    let mut tag_totals: BTreeMap<String, (i64, usize)> = BTreeMap::new();

    for rec in &records {
        // The budget view leaves out whatever is owed back; the tick adds it back. A
        // repayment's paid part is on its payments, not on a debt of its own (ADR 0015).
        let budget_amount = rec.amount_satang - rec.non_budget_satang;
        let non_budget_part = rec.non_budget_satang.max(0);
        match rec.kind.as_str() {
            "income" => {
                if rec.counts_as_income {
                    // A borrowed income record's borrowed part is not income until the tick.
                    income += budget_amount;
                    if include_non_budget {
                        income += rec.non_budget_satang;
                    }
                } else if include_non_budget {
                    income += rec.amount_satang;
                }
            }
            "spending" => {
                spending += if include_non_budget {
                    rec.amount_satang
                } else {
                    budget_amount
                };
            }
            "transfer" => transfer += rec.amount_satang,
            _ => {}
        }
        let split_here = crate::legs::is_split(&rec.legs)
            && rec.kind == kind
            && (kind == "spending" || (kind == "income" && rec.counts_as_income));
        if split_here {
            // A split's parts go under their own categories; its record total and tags stay
            // whole (ADR 0022 decision 6). It has no debts, so it is wholly in or out.
            for (cid, amount) in crate::legs::category_parts(rec) {
                if include_non_budget {
                    let entry = cat_totals.entry(cid).or_default();
                    entry.amount += amount;
                    if rec.non_budget_satang > 0 {
                        entry.non_budget += amount;
                    }
                    entry.count += 1;
                } else if rec.non_budget_satang == 0 {
                    let entry = cat_totals.entry(cid).or_default();
                    entry.amount += amount;
                    entry.count += 1;
                }
            }
            let tag_amount = if include_non_budget {
                Some(rec.amount_satang)
            } else {
                Some(budget_amount).filter(|amount| *amount > 0)
            };
            if let Some(tag_amount) = tag_amount {
                for tid in &rec.tag_ids {
                    let te = tag_totals.entry(tid.clone()).or_insert((0, 0));
                    te.0 += tag_amount;
                    te.1 += 1;
                }
            }
            continue;
        }
        match (rec.kind == kind, kind) {
            (true, "income") => {
                if rec.counts_as_income {
                    if include_non_budget {
                        // With the tick on the record keeps its own category, and the
                        // borrowed part rides along as this entry's outside-budget part.
                        let entry = cat_totals.entry(rec.category_id.clone()).or_default();
                        entry.amount += rec.amount_satang;
                        entry.non_budget += non_budget_part;
                        entry.count += 1;
                        for tid in &rec.tag_ids {
                            let te = tag_totals.entry(tid.clone()).or_insert((0, 0));
                            te.0 += rec.amount_satang;
                            te.1 += 1;
                        }
                    } else if budget_amount > 0 {
                        let entry = cat_totals.entry(rec.category_id.clone()).or_default();
                        entry.amount += budget_amount;
                        entry.count += 1;
                        for tid in &rec.tag_ids {
                            let te = tag_totals.entry(tid.clone()).or_insert((0, 0));
                            te.0 += budget_amount;
                            te.1 += 1;
                        }
                    }
                } else if include_non_budget {
                    // A payback keeps its own category when it has one, else the computed
                    // "Paid back" entry carries the whole amount outside the budget.
                    let id = rec.category_id.clone().or_else(|| {
                        Some(crate::debts::NON_BUDGET_PAYBACK.to_string())
                    });
                    let entry = cat_totals.entry(id).or_default();
                    entry.amount += rec.amount_satang;
                    entry.non_budget += rec.amount_satang;
                    entry.count += 1;
                    for tid in &rec.tag_ids {
                        let te = tag_totals.entry(tid.clone()).or_insert((0, 0));
                        te.0 += rec.amount_satang;
                        te.1 += 1;
                    }
                }
            }
            (true, "spending") => {
                if !include_non_budget {
                    if budget_amount > 0 {
                        let entry = cat_totals.entry(rec.category_id.clone()).or_default();
                        entry.amount += budget_amount;
                        entry.count += 1;
                        for tid in &rec.tag_ids {
                            let te = tag_totals.entry(tid.clone()).or_insert((0, 0));
                            te.0 += budget_amount;
                            te.1 += 1;
                        }
                    }
                } else {
                    // Every spending record keeps its real category; `non_budget_satang`
                    // says how much of it is outside the budget (ADR 0019).
                    let entry = cat_totals.entry(rec.category_id.clone()).or_default();
                    entry.amount += rec.amount_satang;
                    entry.non_budget += non_budget_part;
                    entry.count += 1;
                    for tid in &rec.tag_ids {
                        let te = tag_totals.entry(tid.clone()).or_insert((0, 0));
                        te.0 += rec.amount_satang;
                        te.1 += 1;
                    }
                }
            }
            (true, _) => {
                let entry = cat_totals.entry(rec.category_id.clone()).or_default();
                entry.amount += rec.amount_satang;
                entry.count += 1;
                for tid in &rec.tag_ids {
                    let te = tag_totals.entry(tid.clone()).or_insert((0, 0));
                    te.0 += rec.amount_satang;
                    te.1 += 1;
                }
            }
            _ => {}
        }
    }

    let denom = match kind {
        "income" => income,
        "transfer" => transfer,
        _ => spending,
    };

    let mut by_category: Vec<CategoryBreakdown> = cat_totals
        .into_iter()
        .map(|(cid, total)| {
            let pct = if denom > 0 {
                (total.amount as f64 / denom as f64) * 100.0
            } else {
                0.0
            };
            let mut non_budget = false;
            let (name_en, name_th, icon, color) =
                match cid.as_deref().and_then(crate::debts::non_budget_meta) {
                    Some((name_en, name_th, icon, color)) => {
                        non_budget = true;
                        (
                            name_en.to_string(),
                            name_th.to_string(),
                            icon.to_string(),
                            color.to_string(),
                        )
                    }
                    None => {
                        let meta = cid
                            .as_deref()
                            .and_then(|id| categories.iter().find(|c| c.id == id));
                        (
                            meta.map(|m| m.name_en.clone())
                                .unwrap_or_else(|| "Uncategorized".into()),
                            meta.map(|m| m.name_th.clone())
                                .unwrap_or_else(|| "ยังไม่ระบุหมวด".into()),
                            meta.map(|m| m.icon.clone()).unwrap_or_else(|| "leaf".into()),
                            meta.map(|m| m.color.clone()).unwrap_or_else(|| "#64748b".into()),
                        )
                    }
                };
            CategoryBreakdown {
                category_id: cid,
                name_en,
                name_th,
                icon,
                color,
                amount_satang: total.amount,
                non_budget_satang: total.non_budget,
                count: total.count,
                percentage: (pct * 10.0).round() / 10.0,
                non_budget,
            }
        })
        .collect();
    by_category.sort_by(|a, b| b.amount_satang.cmp(&a.amount_satang));

    let mut by_tag: Vec<TagBreakdown> = tag_totals
        .into_iter()
        .map(|(tid, (amt, count))| {
            let meta = tags.iter().find(|t| t.id == tid);
            let pct = if denom > 0 {
                (amt as f64 / denom as f64) * 100.0
            } else {
                0.0
            };
            TagBreakdown {
                tag_id: tid,
                name: meta.map(|m| m.name.clone()).unwrap_or_else(|| "tag".into()),
                color: meta.map(|m| m.color.clone()).unwrap_or_else(|| "#3b82f6".into()),
                amount_satang: amt,
                count,
                percentage: (pct * 10.0).round() / 10.0,
            }
        })
        .collect();
    by_tag.sort_by(|a, b| b.amount_satang.cmp(&a.amount_satang));

    Ok(SummaryPayload {
        period: PeriodRange {
            start_date: start_ymd,
            end_date: end_ymd,
            label,
        },
        income_satang: income,
        spending_satang: spending,
        transfer_satang: transfer,
        remaining_satang: income - spending,
        by_category,
        by_tag,
    })
}

/// Bound value for the account filter in the aggregate queries below. `None`
/// (or an empty list) means every account, as in `query_records_in_range`.
/// Otherwise it is a JSON array that SQLite expands with `json_each`, so the
/// SQL text stays fixed and the ids are only ever bound as a parameter.
fn account_filter_param(account_ids: Option<&[String]>) -> Result<Option<String>, String> {
    match account_ids {
        Some(ids) if !ids.is_empty() => serde_json::to_string(ids)
            .map(Some)
            .map_err(|e| e.to_string()),
        _ => Ok(None),
    }
}

pub fn build_compare_payload(
    conn: &Connection,
    period_offset: i32,
    kind: &str,
    months: i32,
    account_ids: Option<&[String]>,
    include_non_budget: bool,
) -> Result<ComparePayload, String> {
    let settings = load_settings(conn)?;
    let accounts = account_filter_param(account_ids)?;
    let include = if include_non_budget { 1 } else { 0 };
    let count = months.clamp(3, 12);
    let mut bars = Vec::new();
    let mut prior_sum = 0i64;
    let mut prior_count = 0i64;
    let mut current_satang = 0i64;

    for i in (0..count).rev() {
        let off = period_offset - i;
        let (start, end, label) = compute_month_period(off, settings.month_start_day);
        let start_ymd = start.format("%Y-%m-%d").to_string();
        let end_ymd = end.format("%Y-%m-%d").to_string();
        let amt: i64 = conn
            .query_row(
                "SELECT COALESCE(SUM(
                            CASE WHEN ?5 = 0
                                 THEN r.amount_satang - COALESCE(nb.non_budget_satang, 0)
                                 ELSE r.amount_satang END), 0)
                 FROM records r
                 LEFT JOIN record_non_budget nb ON nb.record_id = r.id
                 WHERE r.kind = ?1 AND r.local_date >= ?2 AND r.local_date <= ?3
                   AND (r.kind != 'income' OR r.counts_as_income = 1 OR ?5 = 1)
                   AND (?4 IS NULL OR r.account_id IN (SELECT value FROM json_each(?4)))",
                params![kind, start_ymd, end_ymd, accounts, include],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let is_current = i == 0;
        if is_current {
            current_satang = amt;
        } else {
            prior_sum += amt;
            prior_count += 1;
        }
        bars.push(TrendBar {
            label,
            start_date: start_ymd,
            end_date: end_ymd,
            amount_satang: amt,
            is_current,
        });
    }

    let average_satang = if prior_count > 0 {
        prior_sum / prior_count
    } else {
        current_satang
    };
    Ok(ComparePayload {
        bars,
        average_satang,
        current_satang,
        delta_vs_average_satang: current_satang - average_satang,
    })
}

pub fn build_budgets(
    conn: &Connection,
    period_offset: i32,
    account_ids: Option<&[String]>,
) -> Result<Vec<BudgetItem>, String> {
    let settings = load_settings(conn)?;
    let accounts = account_filter_param(account_ids)?;
    let (start, end, _) = compute_month_period(period_offset, settings.month_start_day);
    let start_ymd = start.format("%Y-%m-%d").to_string();
    let end_ymd = end.format("%Y-%m-%d").to_string();
    let today = Local::now().date_naive();

    let total_days = ((end - start).num_days() + 1).max(1);
    let elapsed_days = if today < start {
        0
    } else if today > end {
        total_days
    } else {
        (today - start).num_days() + 1
    };
    let days_remaining = (total_days - elapsed_days).max(0);
    let today_pace_pct = ((elapsed_days as f64 / total_days as f64) * 100.0).clamp(0.0, 100.0);

    let categories = list_categories(conn)?;
    let tags = list_tags(conn)?;

    let mut stmt = conn
        .prepare(
            "SELECT id, scope_type, scope_id, period_type, limit_satang, alert_threshold_pct
             FROM budgets WHERE active = 1",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, i32>(5)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for row in rows {
        let (id, scope_type, scope_id, period_type, limit_satang, alert_threshold_pct) =
            row.map_err(|e| e.to_string())?;
        let spent_satang: i64 = match (scope_type.as_str(), scope_id.as_deref()) {
            ("category", Some(cid)) => conn
                .query_row(
                    "SELECT COALESCE(SUM(CASE WHEN p.is_split = 0 THEN r.amount_satang - COALESCE(nb.non_budget_satang, 0)
                                              WHEN COALESCE(nb.non_budget_satang, 0) = 0 THEN p.amount_satang
                                              ELSE 0 END), 0)
                     FROM record_category_parts p
                     JOIN records r ON r.id = p.record_id
                     LEFT JOIN record_non_budget nb ON nb.record_id = r.id
                     WHERE r.kind = 'spending' AND p.category_id = ?1 AND r.local_date >= ?2 AND r.local_date <= ?3
                       AND (?4 IS NULL OR r.account_id IN (SELECT value FROM json_each(?4)))",
                    params![cid, start_ymd, end_ymd, accounts],
                    |r| r.get(0),
                )
                .unwrap_or(0),
            ("tag", Some(tid)) => conn
                .query_row(
                    "SELECT COALESCE(SUM(r.amount_satang - COALESCE(nb.non_budget_satang, 0)), 0)
                     FROM records r JOIN record_tags rt ON rt.record_id = r.id
                     LEFT JOIN record_non_budget nb ON nb.record_id = r.id
                     WHERE r.kind = 'spending' AND rt.tag_id = ?1 AND r.local_date >= ?2 AND r.local_date <= ?3
                       AND (?4 IS NULL OR r.account_id IN (SELECT value FROM json_each(?4)))",
                    params![tid, start_ymd, end_ymd, accounts],
                    |r| r.get(0),
                )
                .unwrap_or(0),
            _ => conn
                .query_row(
                    "SELECT COALESCE(SUM(r.amount_satang - COALESCE(nb.non_budget_satang, 0)), 0)
                     FROM records r
                     LEFT JOIN record_non_budget nb ON nb.record_id = r.id
                     WHERE r.kind = 'spending' AND r.local_date >= ?1 AND r.local_date <= ?2
                       AND (?3 IS NULL OR r.account_id IN (SELECT value FROM json_each(?3)))",
                    params![start_ymd, end_ymd, accounts],
                    |r| r.get(0),
                )
                .unwrap_or(0),
        };

        let (scope_label, scope_icon, scope_color) = match (scope_type.as_str(), scope_id.as_deref())
        {
            ("category", Some(cid)) => categories
                .iter()
                .find(|c| c.id == cid)
                .map(|c| {
                    let lbl = if settings.language == "th" {
                        c.name_th.clone()
                    } else {
                        c.name_en.clone()
                    };
                    (lbl, Some(c.icon.clone()), c.color.clone())
                })
                .unwrap_or_else(|| ("Category".into(), None, "#f59e0b".into())),
            ("tag", Some(tid)) => tags
                .iter()
                .find(|t| t.id == tid)
                .map(|t| (format!("#{}", t.name), Some("hash".into()), t.color.clone()))
                .unwrap_or_else(|| ("#Tag".into(), Some("hash".into()), "#3b82f6".into())),
            _ => (
                if settings.language == "th" {
                    "งบประมาณรวม".into()
                } else {
                    "Total Monthly Budget".into()
                },
                Some("wallet".into()),
                "#22c55e".into(),
            ),
        };

        let remaining_satang = limit_satang - spent_satang;
        let spent_pct = if limit_satang > 0 {
            (spent_satang as f64 / limit_satang as f64) * 100.0
        } else {
            0.0
        };
        let avg_daily_spent_satang = if elapsed_days > 0 {
            spent_satang / elapsed_days
        } else {
            0
        };
        let avg_daily_remaining_satang = if days_remaining > 0 {
            remaining_satang.max(0) / days_remaining
        } else {
            remaining_satang.max(0)
        };

        out.push(BudgetItem {
            id,
            scope_type,
            scope_id,
            scope_label,
            scope_icon,
            scope_color,
            period_type,
            limit_satang,
            spent_satang,
            remaining_satang,
            spent_pct: (spent_pct * 10.0).round() / 10.0,
            today_pace_pct: (today_pace_pct * 10.0).round() / 10.0,
            avg_daily_spent_satang,
            avg_daily_remaining_satang,
            days_remaining,
            alert_threshold_pct,
        });
    }
    Ok(out)
}

/// First characters that make a spreadsheet app read a cell as a formula
/// (OWASP "CSV Injection").
const CSV_FORMULA_PREFIXES: [char; 6] = ['=', '+', '-', '@', '\t', '\r'];

/// Makes a text cell safe to open in a spreadsheet: if it starts with a
/// formula character, a leading `'` makes the app show it as plain text.
/// Only for text columns; the date, time and amount columns are written as is.
fn csv_text_cell(text: String) -> String {
    if text.starts_with(CSV_FORMULA_PREFIXES) {
        format!("'{text}")
    } else {
        text
    }
}

pub fn export_csv(conn: &Connection) -> Result<String, String> {
    let mut wtr = csv::Writer::from_writer(vec![]);
    wtr.write_record([
        "date",
        "time",
        "kind",
        "amount_thb",
        "currency",
        "category",
        "account",
        "payee",
        "note",
        "source",
        "slip_ref",
        "pocket_id",
        "to_account_id",
        "to_pocket_id",
        "counts_as_income",
    ])
    .map_err(|e| e.to_string())?;

    let mut stmt = conn
        .prepare(
            "SELECT r.local_date, COALESCE(r.local_time, ''), r.kind, r.amount_satang, r.currency,
                    COALESCE(c.name_en, 'Uncategorized'), COALESCE(a.name_en, ''),
                    COALESCE(r.payee_raw, ''), COALESCE(r.note, ''), r.source, COALESCE(s.trans_ref, ''),
                    COALESCE(r.pocket_id, ''), COALESCE(r.to_account_id, ''),
                    COALESCE(r.to_pocket_id, ''), r.counts_as_income
             FROM records r
             LEFT JOIN categories c ON c.id = r.category_id
             LEFT JOIN accounts a ON a.id = r.account_id
             LEFT JOIN slips s ON s.record_id = r.id
             ORDER BY r.local_date DESC, r.created_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |r| {
            let satang: i64 = r.get(3)?;
            Ok([
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                csv_text_cell(r.get(2)?),
                format!("{:.2}", satang as f64 / 100.0),
                csv_text_cell(r.get(4)?),
                csv_text_cell(r.get(5)?),
                csv_text_cell(r.get(6)?),
                csv_text_cell(r.get(7)?),
                csv_text_cell(r.get(8)?),
                csv_text_cell(r.get(9)?),
                csv_text_cell(r.get(10)?),
                csv_text_cell(r.get(11)?),
                csv_text_cell(r.get(12)?),
                csv_text_cell(r.get(13)?),
                r.get::<_, i32>(14)?.to_string(),
            ])
        })
        .map_err(|e| e.to_string())?;

    for row in rows {
        let rec = row.map_err(|e| e.to_string())?;
        wtr.write_record(rec).map_err(|e| e.to_string())?;
    }
    let bytes = wtr.into_inner().map_err(|e| e.to_string())?;
    String::from_utf8(bytes).map_err(|e| e.to_string())
}

/// Occurrences of active recurring rules that fall between `start` and `end`.
/// A rule's first unposted occurrence is its `next_run_date`.
fn upcoming_occurrences(
    conn: &Connection,
    start: NaiveDate,
    end: NaiveDate,
) -> Result<Vec<FutureRecordItem>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, kind, amount_satang, next_run_date, category_id, note, frequency, day_of_month
             FROM recurring_rules WHERE active = 1 AND next_run_date <= ?1",
        )
        .map_err(|e| e.to_string())?;
    let rules = stmt
        .query_map(params![end.format("%Y-%m-%d").to_string()], |r| {
            Ok(FutureRecordItem {
                rule_id: r.get(0)?,
                kind: r.get(1)?,
                amount_satang: r.get(2)?,
                due_date: r.get(3)?,
                category_id: r.get(4)?,
                note: r.get(5)?,
                frequency: r.get(6)?,
                day_of_month: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for rule in rules {
        let Ok(next_run) = NaiveDate::parse_from_str(&rule.due_date, "%Y-%m-%d") else {
            continue;
        };
        // Skip straight to the viewed period instead of listing every earlier date.
        let Some(mut due) =
            first_occurrence_on_or_after(next_run, start, &rule.frequency, rule.day_of_month)
        else {
            continue;
        };
        while due <= end {
            out.push(FutureRecordItem {
                due_date: due.format("%Y-%m-%d").to_string(),
                ..rule.clone()
            });
            let next = next_occurrence(due, &rule.frequency, rule.day_of_month);
            if next <= due {
                break;
            }
            due = next;
        }
    }
    out.sort_by(|a, b| a.due_date.cmp(&b.due_date));
    Ok(out)
}

#[cfg(test)]
mod account_filter_tests {
    use super::*;
    use crate::db::init_db;

    fn temp_db() -> (Connection, std::path::PathBuf) {
        let path =
            std::env::temp_dir().join(format!("moojot-analytics-{}.sqlite3", uuid::Uuid::new_v4()));
        let conn = init_db(&path).expect("init db");
        (conn, path)
    }

    fn cleanup(path: &std::path::Path) {
        for suffix in ["", "-wal", "-shm"] {
            let mut file = path.as_os_str().to_os_string();
            file.push(suffix);
            let _ = std::fs::remove_file(file);
        }
    }

    fn period_start(conn: &Connection, offset: i32) -> String {
        let settings = load_settings(conn).unwrap();
        let (start, _, _) = compute_month_period(offset, settings.month_start_day);
        start.format("%Y-%m-%d").to_string()
    }

    fn add_spending(conn: &Connection, id: &str, account_id: &str, satang: i64, date: &str) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id,
                                  created_at, updated_at)
             VALUES (?1, 'spending', ?2, ?3, ?4, 'cat_food', ?3, ?3)",
            params![id, satang, date, account_id],
        )
        .unwrap();
    }

    /// Made-up spending on two accounts, this period and the one before,
    /// all in one category; this period's records also share one tag.
    fn seed_two_accounts(conn: &Connection) {
        let this_period = period_start(conn, 0);
        let last_period = period_start(conn, -1);
        add_spending(conn, "r1", "kbank", 100_000, &this_period);
        add_spending(conn, "r2", "scb", 400_000, &this_period);
        add_spending(conn, "r3", "kbank", 30_000, &last_period);
        add_spending(conn, "r4", "scb", 70_000, &last_period);
        conn.execute("INSERT INTO tags (id, name) VALUES ('t1', 'test-tag')", [])
            .unwrap();
        for record_id in ["r1", "r2"] {
            conn.execute(
                "INSERT INTO record_tags (record_id, tag_id) VALUES (?1, 't1')",
                params![record_id],
            )
            .unwrap();
        }
    }

    #[test]
    fn compare_follows_the_account_filter() {
        let (conn, path) = temp_db();
        seed_two_accounts(&conn);
        let kbank = vec!["kbank".to_string()];

        let all = build_compare_payload(&conn, 0, "spending", 3, None, false).unwrap();
        assert_eq!(all.current_satang, 500_000);
        assert_eq!(all.bars[1].amount_satang, 100_000);

        let one = build_compare_payload(&conn, 0, "spending", 3, Some(&kbank), false).unwrap();
        assert_eq!(one.current_satang, 100_000);
        assert_eq!(one.bars[1].amount_satang, 30_000);
        assert_eq!(one.average_satang, 15_000);

        // No account selected means every account, as on Home and Summary.
        let none_selected = build_compare_payload(&conn, 0, "spending", 3, Some(&[]), false).unwrap();
        assert_eq!(none_selected.current_satang, 500_000);

        cleanup(&path);
    }

    #[test]
    fn budgets_count_spending_only_in_the_filtered_accounts() {
        let (conn, path) = temp_db();
        seed_two_accounts(&conn);
        conn.execute_batch(
            "INSERT INTO budgets (id, scope_type, scope_id, limit_satang) VALUES
                ('b_total', 'total', NULL, 1000000),
                ('b_food', 'category', 'cat_food', 800000),
                ('b_tag', 'tag', 't1', 600000);",
        )
        .unwrap();
        let kbank = vec!["kbank".to_string()];
        let budget = |items: &[BudgetItem], id: &str| -> (i64, i64) {
            let item = items.iter().find(|b| b.id == id).unwrap();
            (item.spent_satang, item.limit_satang)
        };

        let all = build_budgets(&conn, 0, None).unwrap();
        assert_eq!(budget(&all, "b_total"), (500_000, 1_000_000));
        assert_eq!(budget(&all, "b_food"), (500_000, 800_000));
        assert_eq!(budget(&all, "b_tag"), (500_000, 600_000));

        // Limits stay the same; only the spent amounts follow the filter.
        let one = build_budgets(&conn, 0, Some(&kbank)).unwrap();
        assert_eq!(budget(&one, "b_total"), (100_000, 1_000_000));
        assert_eq!(budget(&one, "b_food"), (100_000, 800_000));
        assert_eq!(budget(&one, "b_tag"), (100_000, 600_000));

        cleanup(&path);
    }
}

#[cfg(test)]
mod csv_export_tests {
    use super::*;
    use crate::db::init_db;

    fn temp_db() -> (Connection, std::path::PathBuf) {
        let path =
            std::env::temp_dir().join(format!("moojot-csv-{}.sqlite3", uuid::Uuid::new_v4()));
        let conn = init_db(&path).expect("init db");
        (conn, path)
    }

    fn cleanup(path: &std::path::Path) {
        for suffix in ["", "-wal", "-shm"] {
            let mut file = path.as_os_str().to_os_string();
            file.push(suffix);
            let _ = std::fs::remove_file(file);
        }
    }

    fn add_record(conn: &Connection, id: &str, date: &str, payee: &str, note: &str) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id,
                                  payee_raw, note, created_at, updated_at)
             VALUES (?1, 'spending', 1250, ?2, 'test_acct', 'test_cat', ?3, ?4, ?2, ?2)",
            params![id, date, payee, note],
        )
        .unwrap();
    }

    /// Exported rows, keyed by date, parsed back with a CSV reader.
    fn export_rows(conn: &Connection) -> BTreeMap<String, csv::StringRecord> {
        let text = export_csv(conn).unwrap();
        csv::Reader::from_reader(text.as_bytes())
            .records()
            .map(|row| {
                let row = row.unwrap();
                (row[0].to_string(), row)
            })
            .collect()
    }

    #[test]
    fn text_cells_that_look_like_formulas_are_exported_as_text() {
        let (conn, path) = temp_db();
        conn.execute(
            "INSERT INTO accounts (id, name_en, name_th, kind, color)
             VALUES ('test_acct', '-Test account', '-Test account', 'bank', '#000000')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO categories (id, name_en, name_th, kind, icon, color)
             VALUES ('test_cat', '+Test category', '+Test category', 'spending', 'leaf', '#000000')",
            [],
        )
        .unwrap();
        add_record(&conn, "r1", "2026-01-01", "=1+2", "@A1");
        add_record(&conn, "r2", "2026-01-02", "\t1", "\r1");
        add_record(&conn, "r3", "2026-01-03", "Cafe 1+1", "");

        let rows = export_rows(&conn);
        // Columns: date, time, kind, amount_thb, currency, category, account, payee, note, ...
        let first = &rows["2026-01-01"];
        assert_eq!(&first[3], "12.50");
        assert_eq!(&first[5], "'+Test category");
        assert_eq!(&first[6], "'-Test account");
        assert_eq!(&first[7], "'=1+2");
        assert_eq!(&first[8], "'@A1");

        let second = &rows["2026-01-02"];
        assert_eq!(&second[7], "'\t1");
        assert_eq!(&second[8], "'\r1");

        // Text that doesn't start with a formula character is unchanged.
        let third = &rows["2026-01-03"];
        assert_eq!(&third[7], "Cafe 1+1");
        assert_eq!(&third[8], "");

        cleanup(&path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::init_db;

    fn temp_db() -> (Connection, std::path::PathBuf) {
        let path =
            std::env::temp_dir().join(format!("moojot-analytics-{}.sqlite3", uuid::Uuid::new_v4()));
        let conn = init_db(&path).expect("init db");
        (conn, path)
    }

    fn cleanup(path: &std::path::Path) {
        for suffix in ["", "-wal", "-shm"] {
            let mut file = path.as_os_str().to_os_string();
            file.push(suffix);
            let _ = std::fs::remove_file(file);
        }
    }

    fn ymd(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, "%Y-%m-%d").expect("valid date")
    }

    fn add_rule(conn: &Connection, kind: &str, amount: i64, frequency: &str, next_run: NaiveDate) {
        conn.execute(
            "INSERT INTO recurring_rules
                (id, kind, amount_satang, frequency, day_of_month, next_run_date, active)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1)",
            params![
                uuid::Uuid::new_v4().to_string(),
                kind,
                amount,
                frequency,
                next_run.day() as i32,
                next_run.format("%Y-%m-%d").to_string()
            ],
        )
        .expect("insert rule");
    }

    #[test]
    fn future_records_only_count_the_viewed_period() {
        let (conn, path) = temp_db();
        let (_, end, _) = compute_month_period(0, 1);
        add_rule(&conn, "spending", 50_000, "yearly", end);
        add_rule(
            &conn,
            "spending",
            70_000,
            "yearly",
            end + Duration::days(400),
        );

        let home = build_home_payload(&conn, 0, None).expect("home payload");

        let due: Vec<&str> = home
            .future_records
            .iter()
            .map(|f| f.due_date.as_str())
            .collect();
        assert_eq!(due, [end.format("%Y-%m-%d").to_string()]);
        assert_eq!(home.future_total_satang, 50_000);
        cleanup(&path);
    }

    #[test]
    fn future_records_list_each_occurrence_in_the_period() {
        let (conn, path) = temp_db();
        add_rule(&conn, "spending", 10_000, "weekly", ymd("2026-03-04"));
        add_rule(&conn, "income", 990_000, "monthly", ymd("2026-01-31"));
        add_rule(&conn, "spending", 20_000, "monthly", ymd("2026-04-01"));

        let items = upcoming_occurrences(&conn, ymd("2026-03-01"), ymd("2026-03-31"))
            .expect("upcoming occurrences");

        let due: Vec<(&str, &str)> = items
            .iter()
            .map(|f| (f.due_date.as_str(), f.kind.as_str()))
            .collect();
        assert_eq!(
            due,
            [
                ("2026-03-04", "spending"),
                ("2026-03-11", "spending"),
                ("2026-03-18", "spending"),
                ("2026-03-25", "spending"),
                ("2026-03-31", "income"),
            ]
        );
        cleanup(&path);
    }

    #[test]
    fn future_records_skip_ahead_from_a_far_past_next_run_date() {
        let (conn, path) = temp_db();
        // Mistyped year: the rule's next date is in year 26.
        add_rule(&conn, "spending", 10_000, "weekly", ymd("0026-03-04"));

        let items = upcoming_occurrences(&conn, ymd("2026-03-01"), ymd("2026-03-31"))
            .expect("upcoming occurrences");

        assert!(
            !items.is_empty() && items.len() <= 5,
            "{} items",
            items.len()
        );
        assert!(items.iter().all(|f| f.due_date.as_str() >= "2026-03-01"));
        cleanup(&path);
    }

    #[test]
    fn a_buy_is_never_spending_or_income() {
        let (conn, path) = temp_db();
        let today = Local::now().format("%Y-%m-%d").to_string();
        let holding = crate::holdings::add_holding(
            &conn,
            &crate::holdings::AddHoldingInput {
                account_id: "kbank".to_string(),
                asset_class: "crypto".to_string(),
                market: None,
                name: "BTC".to_string(),
                units: "1".to_string(),
                value_satang: Some(10_000),
                cost_satang: None,
            },
        )
        .expect("add holding");
        let record = |kind: &str, amount: i64, to_holding: Option<&str>, units: Option<&str>| {
            crate::db::RecordInput {
                out_of_budget: false,
                id: None,
                kind: kind.to_string(),
                amount_satang: amount,
                local_date: today.clone(),
                local_time: None,
                account_id: Some("kbank".to_string()),
                category_id: None,
                payee_raw: None,
                note: None,
                tag_ids: Vec::new(),
                recurring_frequency: None,
                pocket_id: None,
                to_account_id: None,
                to_pocket_id: None,
                to_holding_id: to_holding.map(str::to_string),
                units: units.map(str::to_string),
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
            }
        };
        crate::db::upsert_record(&conn, &record("spending", 12_000, None, None)).unwrap();
        crate::db::upsert_record(&conn, &record("income", 50_000, None, None)).unwrap();
        crate::db::upsert_record(
            &conn,
            &record("transfer", 30_000, Some(&holding), Some("0.01")),
        )
        .unwrap();

        let home = build_home_payload(&conn, 0, None).expect("home payload");
        assert_eq!(home.total_spending_satang, 12_000);
        assert_eq!(home.total_income_satang, 50_000);
        cleanup(&path);
    }

    #[test]
    fn a_period_crosses_new_year_and_a_mid_month_start_names_both_ends() {
        // 3 January is before the 15th, so the period that contains it began last December.
        let (start, end, label) = compute_month_period_on(ymd("2027-01-03"), 0, 15);
        assert_eq!(start, ymd("2026-12-15"));
        assert_eq!(end, ymd("2027-01-14"));
        assert_eq!(label, "15 Dec - 14 Jan");

        // A first-of-month period is named for its month, and an offset moves whole months.
        let (start, end, label) = compute_month_period_on(ymd("2027-01-03"), -1, 1);
        assert_eq!(start, ymd("2026-12-01"));
        assert_eq!(end, ymd("2026-12-31"));
        assert_eq!(label, "Dec 26");

        // A month start outside 1..=28 is clamped, never an impossible date.
        let (start, end, _) = compute_month_period_on(ymd("2027-01-20"), 0, 99);
        assert_eq!(start, ymd("2026-12-28"));
        assert_eq!(end, ymd("2027-01-27"));
    }

    #[test]
    fn the_home_lists_only_the_chosen_accounts_and_flags_what_needs_review() {
        let (conn, path) = temp_db();
        let today = Local::now().format("%Y-%m-%d").to_string();
        let created = format!("{today}T09:00:00+07:00");
        let insert = |id: &str, account: Option<&str>, source: &str, status: &str, kind: &str| {
            conn.execute(
                "INSERT INTO records (id, kind, amount_satang, local_date, account_id, source,
                                      parse_status, is_reviewed, created_at, updated_at)
                 VALUES (?1, ?2, 1000, ?3, ?4, ?5, ?6, 1, ?7, ?7)",
                params![id, kind, today, account, source, status, created],
            )
            .expect("insert record");
        };
        insert(
            "rec-kbank",
            Some("kbank"),
            "slip_auto",
            "needs_review",
            "adjustment",
        );
        insert("rec-cash", Some("cash"), "manual", "ok", "spending");
        insert("rec-none", None, "manual", "ok", "spending");

        let only_cash =
            query_records_in_range(&conn, &today, &today, Some(&["cash".to_string()])).unwrap();
        let ids: Vec<&str> = only_cash.iter().map(|r| r.id.as_str()).collect();
        assert_eq!(ids, ["rec-cash"]);

        // No filter and an empty filter both mean every account; a record with
        // no account is left out as soon as a filter is set.
        assert_eq!(
            query_records_in_range(&conn, &today, &today, Some(&[]))
                .unwrap()
                .len(),
            3
        );
        assert_eq!(
            query_records_in_range(&conn, &today, &today, None)
                .unwrap()
                .len(),
            3
        );
        assert_eq!(
            query_records_in_range(&conn, &today, &today, Some(&["kbank".to_string()]))
                .unwrap()
                .len(),
            1
        );

        let home = build_home_payload(&conn, 0, None).expect("home payload");
        assert_eq!(home.needs_review_count, 1);
        assert_eq!(home.today_jotted_count, 1);
        assert_eq!(home.day_groups[0].day_of_week, "Today");
        assert_eq!(home.day_groups[0].local_date, today);
        cleanup(&path);
    }

    #[test]
    fn the_summary_splits_the_budget_from_what_is_owed_and_paid_back() {
        let (conn, path) = temp_db();
        let today = Local::now().format("%Y-%m-%d").to_string();
        let ann = crate::debts::save_person(
            &conn,
            &crate::debts::PersonInput {
                id: None,
                name: "Ann".to_string(),
                contact_key: None,
                phone: None,
                note: None,
                photo_path: None,
            },
        )
        .expect("save person")
        .id;
        conn.execute(
            "INSERT INTO tags (id, name, color) VALUES ('tag-food', 'food', '#111111')",
            [],
        )
        .expect("insert tag");

        let input = |kind: &str, amount: i64, category: Option<&str>, counts_as_income: bool| {
            crate::db::RecordInput {
                out_of_budget: false,
                id: None,
                kind: kind.to_string(),
                amount_satang: amount,
                local_date: today.clone(),
                local_time: None,
                account_id: Some("kbank".to_string()),
                category_id: category.map(str::to_string),
                payee_raw: None,
                note: None,
                tag_ids: vec!["tag-food".to_string()],
                recurring_frequency: None,
                pocket_id: None,
                to_account_id: None,
                to_pocket_id: None,
                to_holding_id: None,
                units: None,
                counts_as_income,
                debts: None,
                payback: None,
                legs: None,
            }
        };

        // 1,000 spent, 300 of it lent: the budget sees 700.
        let mut spending = input("spending", 100_000, Some("cat_food"), true);
        spending.debts = Some(vec![crate::db::DebtInput {
            id: None,
            person_id: ann,
            kind: "lent".to_string(),
            amount_satang: 30_000,
            photo_path: None,
        }]);
        crate::db::upsert_record(&conn, &spending).unwrap();
        // 50 spent wholly outside the budget by hand.
        let mut outside = input("spending", 5_000, Some("cat_food"), true);
        outside.out_of_budget = true;
        crate::db::upsert_record(&conn, &outside).unwrap();
        // 20 that is a payback rather than income, and 100 of real income.
        crate::db::upsert_record(&conn, &input("income", 2_000, None, false)).unwrap();
        crate::db::upsert_record(&conn, &input("income", 10_000, Some("cat_food"), true)).unwrap();

        let plain = build_summary_payload(&conn, 0, "spending", None, false).unwrap();
        assert_eq!(plain.spending_satang, 70_000);
        let food = plain
            .by_category
            .iter()
            .find(|c| c.category_id.as_deref() == Some("cat_food"))
            .expect("the food entry");
        assert_eq!((food.amount_satang, food.count), (70_000, 1));
        assert!(!food.non_budget);
        assert!(plain.by_category.iter().all(|c| !c.non_budget));
        assert_eq!(plain.by_tag.len(), 1);
        assert_eq!(
            (
                plain.by_tag[0].tag_id.as_str(),
                plain.by_tag[0].name.as_str(),
                plain.by_tag[0].amount_satang
            ),
            ("tag-food", "food", 70_000)
        );

        // With the tick, the owed and hand-marked parts stay in their real category and report
        // their combined outside-budget share via `non_budget_satang` (ADR 0019).
        let full = build_summary_payload(&conn, 0, "spending", None, true).unwrap();
        assert_eq!(full.spending_satang, 105_000);
        let food_full = full
            .by_category
            .iter()
            .find(|c| c.category_id.as_deref() == Some("cat_food"))
            .expect("the food entry");
        assert_eq!(
            (food_full.amount_satang, food_full.non_budget_satang, food_full.count),
            (105_000, 35_000, 2)
        );
        assert!(!food_full.non_budget);
        assert!(full.by_category.iter().all(|c| !c.non_budget));
        // A spending record's tags follow the whole amount once the tick is on.
        assert_eq!(full.by_tag.len(), 1);
        assert_eq!(full.by_tag[0].amount_satang, 105_000);

        // Income: a payback is not income until the tick, which also names it.
        let income_plain = build_summary_payload(&conn, 0, "income", None, false).unwrap();
        assert_eq!(income_plain.income_satang, 10_000);
        let income_full = build_summary_payload(&conn, 0, "income", None, true).unwrap();
        assert_eq!(income_full.income_satang, 12_000);
        let paid = income_full
            .by_category
            .iter()
            .find(|c| c.category_id.as_deref() == Some(crate::debts::NON_BUDGET_PAYBACK))
            .expect("the paid-back entry");
        assert_eq!(paid.amount_satang, 2_000);
        assert_eq!(income_full.by_tag.len(), 1);
        assert_eq!(income_full.by_tag[0].amount_satang, 12_000);
        cleanup(&path);
    }

    #[test]
    fn a_tag_the_list_does_not_know_still_gets_a_name_and_colour() {
        let (conn, path) = temp_db();
        let today = Local::now().format("%Y-%m-%d").to_string();
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, created_at, updated_at)
             VALUES ('rec-orphan-tag', 'spending', 4_000, ?1, 'now', 'now')",
            params![today],
        )
        .expect("insert record");
        // A link whose tag row is gone: only a database that once lost it can hold this.
        conn.execute_batch("PRAGMA foreign_keys = OFF;")
            .expect("relax the foreign key for this fixture");
        conn.execute(
            "INSERT INTO record_tags (record_id, tag_id) VALUES ('rec-orphan-tag', 'tag-gone')",
            [],
        )
        .expect("insert an orphaned tag link");
        conn.execute_batch("PRAGMA foreign_keys = ON;")
            .expect("restore the foreign key");

        let summary = build_summary_payload(&conn, 0, "spending", None, false).unwrap();
        assert_eq!(summary.by_tag.len(), 1);
        let tag = &summary.by_tag[0];
        assert_eq!(
            (tag.tag_id.as_str(), tag.name.as_str(), tag.color.as_str()),
            ("tag-gone", "tag", "#3b82f6")
        );
        assert_eq!(tag.amount_satang, 4_000);
        // An unknown category reads the same way rather than disappearing.
        assert_eq!(summary.by_category[0].name_en, "Uncategorized");
        cleanup(&path);
    }

    #[test]
    fn a_transfer_summary_groups_by_category_and_tag() {
        let (conn, path) = temp_db();
        let today = Local::now().format("%Y-%m-%d").to_string();
        conn.execute(
            "INSERT INTO tags (id, name, color) VALUES ('tag-move', 'move', '#abcdef')",
            [],
        )
        .expect("insert tag");
        crate::db::upsert_record(
            &conn,
            &crate::db::RecordInput {
                out_of_budget: false,
                id: None,
                kind: "transfer".to_string(),
                amount_satang: 25_000,
                local_date: today,
                local_time: None,
                account_id: Some("kbank".to_string()),
                category_id: Some("cat_food".to_string()),
                payee_raw: None,
                note: None,
                tag_ids: vec!["tag-move".to_string()],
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
            },
        )
        .expect("save the transfer");

        let summary = build_summary_payload(&conn, 0, "transfer", None, false).unwrap();
        assert_eq!(summary.transfer_satang, 25_000);
        assert_eq!(summary.income_satang, 0);
        assert_eq!(summary.spending_satang, 0);
        let category = &summary.by_category[0];
        assert_eq!(category.category_id.as_deref(), Some("cat_food"));
        assert_eq!((category.amount_satang, category.count), (25_000, 1));
        assert_eq!(summary.by_tag[0].tag_id, "tag-move");
        assert_eq!(summary.by_tag[0].amount_satang, 25_000);
        assert_eq!(summary.by_tag[0].name, "move");
        cleanup(&path);
    }

    #[test]
    fn every_budget_scope_names_itself_and_the_edges_of_the_month_are_counted() {
        let (conn, path) = temp_db();
        conn.execute(
            "INSERT INTO tags (id, name, color) VALUES ('tag-trip', 'trip', '#123456')",
            [],
        )
        .expect("insert tag");
        conn.execute_batch(
            "INSERT INTO budgets (id, scope_type, scope_id, period_type, limit_satang, alert_threshold_pct)
             VALUES ('b-cat', 'category', 'cat_food', 'monthly', 100000, 80),
                    ('b-tag', 'tag', 'tag-trip', 'monthly', 50000, 70),
                    ('b-total', 'total', NULL, 'monthly', 0, 60),
                    ('b-gone-cat', 'category', 'cat_gone', 'monthly', 1000, 50),
                    ('b-gone-tag', 'tag', 'tag-gone', 'monthly', 1000, 50);",
        )
        .expect("insert budgets");
        let mut settings = load_settings(&conn).unwrap();
        settings.language = "th".to_string();
        crate::db::save_settings(&conn, &settings).unwrap();
        let cat_food_th = list_categories(&conn)
            .unwrap()
            .into_iter()
            .find(|c| c.id == "cat_food")
            .expect("seeded food category")
            .name_th;

        let budgets = build_budgets(&conn, 0, None).unwrap();
        let label = |id: &str| {
            budgets
                .iter()
                .find(|b| b.id == id)
                .unwrap_or_else(|| panic!("missing budget {id}"))
                .scope_label
                .clone()
        };
        assert_eq!(label("b-cat"), cat_food_th);
        assert_eq!(label("b-tag"), "#trip");
        assert_eq!(label("b-total"), "งบประมาณรวม");
        assert_eq!(label("b-gone-cat"), "Category");
        assert_eq!(label("b-gone-tag"), "#Tag");

        // A zero limit never divides by zero and keeps the threshold it was given.
        let total = budgets.iter().find(|b| b.id == "b-total").unwrap();
        assert_eq!(
            (
                total.spent_pct,
                total.alert_threshold_pct,
                total.spent_satang
            ),
            (0.0, 60, 0)
        );

        // A month that is wholly ahead: nothing has elapsed, so no daily spend yet.
        let ahead = build_budgets(&conn, 1, None).unwrap();
        let total = ahead.iter().find(|b| b.id == "b-total").unwrap();
        assert_eq!(
            (total.today_pace_pct, total.avg_daily_spent_satang),
            (0.0, 0)
        );
        assert!(total.days_remaining > 0);

        // A month that is wholly behind: every day elapsed, no day remains.
        let behind = build_budgets(&conn, -1, None).unwrap();
        let total = behind.iter().find(|b| b.id == "b-total").unwrap();
        assert_eq!(total.days_remaining, 0);
        assert_eq!(total.today_pace_pct, 100.0);
        assert_eq!(
            (
                total.avg_daily_spent_satang,
                total.avg_daily_remaining_satang
            ),
            (0, 0)
        );
        cleanup(&path);
    }

    #[test]
    fn a_rule_with_an_impossible_date_is_left_out_and_the_last_date_lists_once() {
        let (conn, path) = temp_db();
        conn.execute(
            "INSERT INTO recurring_rules (id, kind, amount_satang, frequency, day_of_month, next_run_date, active)
             VALUES ('rule-bad', 'spending', 1000, 'monthly', 3, '2026-02-30', 1)",
            [],
        )
        .expect("insert the impossible rule");
        assert!(
            upcoming_occurrences(&conn, ymd("2026-02-01"), ymd("2026-03-01"))
                .expect("upcoming occurrences")
                .is_empty()
        );

        // A yearly rule already at chrono's last date cannot step forward, so it lists once.
        let last = NaiveDate::MAX;
        conn.execute(
            "INSERT INTO recurring_rules (id, kind, amount_satang, frequency, day_of_month, next_run_date, active)
             VALUES ('rule-last', 'spending', 5000, 'yearly', NULL, ?1, 1)",
            params![last.format("%Y-%m-%d").to_string()],
        )
        .expect("insert the last-date rule");
        let items =
            upcoming_occurrences(&conn, last - Duration::days(1), last).expect("occurrences");
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].due_date, last.format("%Y-%m-%d").to_string());
        cleanup(&path);
    }
}
