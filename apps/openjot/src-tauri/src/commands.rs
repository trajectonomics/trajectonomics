use base64::Engine as _;
use chrono::{Duration, Local, NaiveDate};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;

use crate::analytics::{
    build_budgets, build_compare_payload, build_home_payload, build_summary_payload, export_csv,
    BudgetItem, ComparePayload, HomePayload, SummaryPayload,
};
use crate::banks::ALL_BANKS;
use crate::categorizer::{
    auto_categorize_uncategorized as cat_auto_categorize, classify_local, delete_user_rule,
    list_user_rules, upsert_user_rule, PayeeRule,
};
use crate::db::{
    fetch_tags_for_record, list_accounts, list_categories, list_tags,
    list_known_media_ids, list_scanned_months as list_scanned_month_rows, load_settings,
    normalize_payee, post_due_recurring,
    record_activity_synced, remember_scanned_media as remember_scanned_media_rows,
    remember_scanned_months as remember_scanned_month_rows, save_settings,
    set_record_category as set_record_category_in_db, upsert_record,
    Account,
    AppSettings, Category, DbState, RecordInput, RecordItem, Tag,
};
use crate::holdings::{self, AddHoldingInput, BuyHoldingInput, UpdateHoldingInput};
use crate::slip_parser::{call_akson_ocr, parse_slip_qr, parse_slip_text};
use crate::suggest::{suggest_for_records, RecordSuggestion};
use crate::wallet::{self, PocketItem, ReconcileBalanceInput, WalletsPayload};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlipScanCandidate {
    pub media_store_id: String,
    pub content_sha256: String,
    pub album_name: String,
    pub qr_raw: Option<String>,
    pub ocr_text: String,
    pub image_path: Option<String>,
    pub image_base64: Option<String>,
    pub mime_type: Option<String>,
    pub date_added_sec: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SlipScanReport {
    pub scanned: usize,
    pub imported: usize,
    pub duplicates: usize,
    pub skipped_non_slip: usize,
    pub needs_review: usize,
    pub akson_calls: usize,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BudgetInput {
    pub id: Option<String>,
    pub scope_type: String,
    pub scope_id: Option<String>,
    pub period_type: String,
    pub limit_satang: i64,
    pub alert_threshold_pct: i32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryInput {
    pub name_en: String,
    pub name_th: String,
    pub kind: String,
    pub icon: String,
    pub color: String,
}

#[tauri::command]
pub fn get_home_data(
    state: State<'_, DbState>,
    period_offset: i32,
    account_ids: Option<Vec<String>>,
) -> Result<HomePayload, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    build_home_payload(&conn, period_offset, account_ids.as_deref())
}

#[tauri::command]
pub fn get_summary_data(
    state: State<'_, DbState>,
    period_offset: i32,
    kind: String,
    account_ids: Option<Vec<String>>,
    include_non_budget: Option<bool>,
) -> Result<SummaryPayload, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    build_summary_payload(
        &conn,
        period_offset,
        &kind,
        account_ids.as_deref(),
        include_non_budget.unwrap_or(false),
    )
}

#[tauri::command]
pub fn get_compare_data(
    state: State<'_, DbState>,
    period_offset: i32,
    kind: String,
    months: Option<i32>,
    account_ids: Option<Vec<String>>,
    include_non_budget: Option<bool>,
) -> Result<ComparePayload, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    build_compare_payload(
        &conn,
        period_offset,
        &kind,
        months.unwrap_or(6),
        account_ids.as_deref(),
        include_non_budget.unwrap_or(false),
    )
}

#[tauri::command]
pub fn get_budgets(
    state: State<'_, DbState>,
    period_offset: i32,
    account_ids: Option<Vec<String>>,
) -> Result<Vec<BudgetItem>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    build_budgets(&conn, period_offset, account_ids.as_deref())
}

#[tauri::command]
pub fn upsert_budget(state: State<'_, DbState>, input: BudgetInput) -> Result<String, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let id = input
        .id
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| Uuid::now_v7().to_string());
    conn.execute(
        "INSERT INTO budgets (id, scope_type, scope_id, period_type, limit_satang, alert_threshold_pct, active)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1)
         ON CONFLICT(id) DO UPDATE SET
           scope_type = excluded.scope_type,
           scope_id = excluded.scope_id,
           period_type = excluded.period_type,
           limit_satang = excluded.limit_satang,
           alert_threshold_pct = excluded.alert_threshold_pct,
           active = 1",
        params![
            id,
            input.scope_type,
            input.scope_id,
            input.period_type,
            input.limit_satang,
            input.alert_threshold_pct.clamp(10, 100)
        ],
    )
    .map_err(|e| format!("upsert budget: {e}"))?;
    Ok(id)
}

#[tauri::command]
pub fn delete_budget(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    conn.execute("DELETE FROM budgets WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn save_record(state: State<'_, DbState>, input: RecordInput) -> Result<RecordItem, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    crate::db::save_typed_record(&conn, &input)
}

/// Confirms a category guess: files the record without marking it reviewed or touching any
/// other field, then teaches the payee rule the way `save_record` does.
#[tauri::command]
pub fn set_record_category(
    state: State<'_, DbState>,
    record_id: String,
    category_id: String,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    set_record_category_in_db(&conn, &record_id, &category_id)
}

#[tauri::command]
pub fn delete_record(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    delete_record_in_db(&conn, &id)
}

/// A plain delete: the sync triggers keep the record's tombstone, and the foreign keys cascade to
/// its tags, slips, claims, legs and debts (ADR 0023).
pub fn delete_record_in_db(conn: &rusqlite::Connection, id: &str) -> Result<(), String> {
    conn.execute("DELETE FROM records WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn delete_recurring_rule(state: State<'_, DbState>, rule_id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    conn.execute("DELETE FROM recurring_rules WHERE id = ?1", params![rule_id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn post_due_recurring_records(state: State<'_, DbState>) -> Result<usize, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    post_due_recurring(&conn, Local::now().date_naive())
}

#[tauri::command]
pub fn search_records(state: State<'_, DbState>, query: String) -> Result<Vec<RecordItem>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    search_records_in_db(&conn, &query)
}

/// The amount half of search, in the same place the text half is: a query that is only a
/// number also matches each record's amount in baht, so "539" finds 539.00 and 1,539.50.
/// Same cleaning and rule as `amountNeedle` in src/lib/searchAmount.ts.
fn amount_pattern(query: &str) -> Option<String> {
    let mut cleaned: String = query
        .to_lowercase()
        .chars()
        .filter(|c| *c != ',' && *c != '฿' && !c.is_whitespace())
        .collect();
    for suffix in ["baht", "thb", "บาท"] {
        if let Some(rest) = cleaned.strip_suffix(suffix) {
            cleaned = rest.to_string();
            break;
        }
    }
    let cleaned = cleaned.trim_end_matches('.');
    if is_amount_query(cleaned) {
        Some(format!("%{}%", cleaned))
    } else {
        None
    }
}

/// Two or more whole digits, or any whole digits with one or two decimal places: one
/// bare digit is too noisy to call an amount.
fn is_amount_query(text: &str) -> bool {
    let (whole, fraction) = match text.split_once('.') {
        Some((whole, fraction)) => (whole, Some(fraction)),
        None => (text, None),
    };
    if whole.is_empty() || !whole.chars().all(|c| c.is_ascii_digit()) {
        return false;
    }
    match fraction {
        None => whole.len() >= 2,
        Some(fraction) => {
            !fraction.is_empty()
                && fraction.len() <= 2
                && fraction.chars().all(|c| c.is_ascii_digit())
        }
    }
}

/// Search over payees, notes, category names, slip references and amounts. Amount hits
/// are OR-ed with the text hits, and the order and limit stay the same for both.
pub fn search_records_in_db(
    conn: &rusqlite::Connection,
    query: &str,
) -> Result<Vec<RecordItem>, String> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let pattern = format!("%{}%", q.to_lowercase());
    let amount = amount_pattern(q);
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
             LEFT JOIN categories c ON c.id = r.category_id
             WHERE lower(COALESCE(r.payee_raw, '')) LIKE ?1
                OR lower(COALESCE(r.note, '')) LIKE ?1
                OR lower(COALESCE(c.name_en, '')) LIKE ?1
                OR lower(COALESCE(c.name_th, '')) LIKE ?1
                OR lower(COALESCE(s.trans_ref, '')) LIKE ?1
                OR (?2 IS NOT NULL AND printf('%.2f', r.amount_satang / 100.0) LIKE ?2)
             ORDER BY r.local_date DESC, r.created_at DESC
             LIMIT 200",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![pattern, amount], |r| {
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
        rec.tag_ids = fetch_tags_for_record(conn, &rec.id);
        out.push(rec);
    }
    crate::debts::attach(conn, &mut out)?;
    crate::legs::attach(conn, &mut out)?;
    Ok(out)
}

/// One record by id, with its debts: the Debts screen opens a record from any period.
#[tauri::command]
pub fn get_record(state: State<'_, DbState>, id: String) -> Result<Option<RecordItem>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    crate::db::get_record_by_id(&conn, &id)
}

#[tauri::command]
pub fn get_last_salary(state: State<'_, DbState>) -> Result<Option<RecordItem>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    crate::legs::last_salary(&conn)
}

#[tauri::command]
pub fn list_people(state: State<'_, DbState>) -> Result<Vec<crate::debts::PersonItem>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    crate::debts::list_people(&conn)
}

/// The Person to suggest for a new spending record's owed-back row (ADR 0019).
#[tauri::command]
pub fn suggest_debt_person(
    state: State<'_, DbState>,
    payee: Option<String>,
) -> Result<Option<String>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    crate::debts::suggest_debt_person(&conn, payee.as_deref())
}

#[tauri::command]
pub fn save_person(
    state: State<'_, DbState>,
    input: crate::debts::PersonInput,
) -> Result<crate::debts::PersonItem, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    crate::debts::save_person(&conn, &input)
}

#[tauri::command]
pub fn archive_person(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    crate::debts::archive_person(&conn, &id)
}

#[tauri::command]
pub fn list_debts(
    state: State<'_, DbState>,
    status: String,
) -> Result<Vec<crate::debts::DebtItem>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    crate::debts::list_debts(&conn, &status)
}

#[tauri::command]
pub fn pay_back(
    state: State<'_, DbState>,
    input: crate::debts::PayBackInput,
) -> Result<RecordItem, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    crate::debts::pay_back(&conn, &input)
}

#[tauri::command]
pub fn set_debt_forgiven(
    state: State<'_, DbState>,
    debt_id: String,
    forgiven: bool,
) -> Result<crate::debts::DebtItem, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    crate::debts::set_debt_forgiven(&conn, &debt_id, forgiven)
}

/// Every photo file still in use, so the Android side can prune the rest (ADR 0015).
#[tauri::command]
pub fn photo_paths_in_use(state: State<'_, DbState>) -> Result<Vec<String>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    crate::debts::photo_paths_in_use(&conn)
}

#[tauri::command]
pub fn get_accounts(state: State<'_, DbState>) -> Result<Vec<Account>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    list_accounts(&conn)
}

#[tauri::command]
pub fn toggle_account_enabled(
    state: State<'_, DbState>,
    id: String,
    enabled: bool,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    conn.execute(
        "UPDATE accounts SET enabled = ?2 WHERE id = ?1",
        params![id, if enabled { 1 } else { 0 }],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn get_wallets(state: State<'_, DbState>) -> Result<WalletsPayload, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    wallet::build_wallets(&conn)
}

#[tauri::command]
pub fn create_pocket(
    state: State<'_, DbState>,
    account_id: String,
    name: String,
    icon: Option<String>,
    color: Option<String>,
) -> Result<PocketItem, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    wallet::create_pocket(&conn, &account_id, &name, icon.as_deref(), color.as_deref())
}

#[tauri::command]
pub fn rename_pocket(
    state: State<'_, DbState>,
    id: String,
    name: String,
) -> Result<PocketItem, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    wallet::rename_pocket(&conn, &id, &name)
}

#[tauri::command]
pub fn update_pocket(
    state: State<'_, DbState>,
    id: String,
    name: String,
    icon: Option<String>,
    color: Option<String>,
) -> Result<PocketItem, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    wallet::update_pocket(&conn, &id, &name, icon.as_deref(), color.as_deref())
}

#[tauri::command]
pub fn archive_pocket(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    wallet::archive_pocket(&conn, &id)
}

#[tauri::command]
pub fn remove_wallet(state: State<'_, DbState>, account_id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    wallet::remove_wallet(&conn, &account_id)
}

#[tauri::command]
pub fn remove_pocket(
    state: State<'_, DbState>,
    id: String,
    move_to_main: bool,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    wallet::remove_pocket(&conn, &id, move_to_main)
}

#[tauri::command]
pub fn reconcile_guess(
    state: State<'_, DbState>,
    account_id: String,
    pocket_id: Option<String>,
) -> Result<wallet::ReconcileGuess, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    wallet::reconcile_guess(&conn, &account_id, pocket_id.as_deref())
}

#[tauri::command]
pub fn reconcile_balance(
    state: State<'_, DbState>,
    input: ReconcileBalanceInput,
) -> Result<WalletsPayload, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    wallet::reconcile_balance(&conn, &input)
}

#[tauri::command]
pub fn buy_holding(
    state: State<'_, DbState>,
    input: BuyHoldingInput,
) -> Result<WalletsPayload, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    holdings::buy_holding(&conn, &input)?;
    wallet::build_wallets(&conn)
}

#[tauri::command]
pub fn add_holding(
    state: State<'_, DbState>,
    input: AddHoldingInput,
) -> Result<WalletsPayload, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    holdings::add_holding(&conn, &input)?;
    wallet::build_wallets(&conn)
}

#[tauri::command]
pub fn update_holding(
    state: State<'_, DbState>,
    input: UpdateHoldingInput,
) -> Result<WalletsPayload, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    holdings::update_holding(&conn, &input)?;
    wallet::build_wallets(&conn)
}

#[tauri::command]
pub fn remove_holding(
    state: State<'_, DbState>,
    holding_id: String,
) -> Result<WalletsPayload, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    holdings::remove_holding(&conn, &holding_id)?;
    wallet::build_wallets(&conn)
}

/// Downloads every due asset class's public price file (ADR 0014). It never blocks another
/// command on the network, and the frontend calls it without showing an error.
#[tauri::command]
pub async fn refresh_prices(
    state: State<'_, DbState>,
) -> Result<crate::prices::RefreshReport, String> {
    let client = crate::prices::feed_client()?;
    crate::prices::refresh(
        &state.0,
        &client,
        crate::prices::PRICES_BASE,
        Local::now().fixed_offset(),
        crate::prices::failed_classes(),
    )
    .await
}

/// The instruments the stored price files carry, for the add-holding form's suggestions.
#[tauri::command]
pub fn price_feed_instruments(
    state: State<'_, DbState>,
) -> Result<Vec<crate::prices::FeedInstrument>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    crate::prices::feed_instruments(&conn)
}

#[tauri::command]
pub fn get_categories(state: State<'_, DbState>) -> Result<Vec<Category>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    list_categories(&conn)
}

#[tauri::command]
pub fn create_category(
    state: State<'_, DbState>,
    input: CategoryInput,
) -> Result<Category, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let id = format!("cat_custom_{}", Uuid::now_v7().simple());
    conn.execute(
        "INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, 100, 0)",
        params![id, input.name_en, input.name_th, input.kind, input.icon, input.color],
    )
    .map_err(|e| e.to_string())?;
    Ok(Category {
        id,
        name_en: input.name_en,
        name_th: input.name_th,
        kind: input.kind,
        icon: input.icon,
        color: input.color,
        is_system: false,
        sort_order: 100,
        archived: false,
    })
}

#[tauri::command]
pub fn delete_category(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    delete_category_in_db(&conn, &id)
}

/// Deletes a person's category, or archives a system one, after taking it off every record, with
/// its payee rules and budgets, in one transaction (ADR 0023). The Salary category is refused:
/// every payslip is filed under it (ADR 0022 decision 4).
pub fn delete_category_in_db(conn: &rusqlite::Connection, id: &str) -> Result<(), String> {
    if id == crate::legs::SALARY_CATEGORY {
        return Err("The Salary category holds your payslips, so it can't be deleted.".to_string());
    }
    // A split needs its main category and every part's (ADR 0022 decision 5): nulling one would
    // leave a split with no main category or a part on a category that is gone.
    let in_splits: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM records r
             WHERE EXISTS (SELECT 1 FROM record_legs l WHERE l.record_id = r.id AND l.kind = 'category')
               AND (r.category_id = ?1
                    OR EXISTS (SELECT 1 FROM record_legs l WHERE l.record_id = r.id AND l.category_id = ?1))",
            params![id],
            |r| r.get(0),
        )
        .map_err(|e| format!("count splits on the category: {e}"))?;
    if in_splits > 0 {
        return Err(format!(
            "category used by a split: {in_splits} split records use this category. Change their parts first."
        ));
    }
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    tx.execute(
        // The category is gone, so the person's choice is too: a later rule match must not train.
        "UPDATE records SET category_id = NULL, category_confirmed = 0 WHERE category_id = ?1",
        params![id],
    )
    .map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM payee_rules WHERE category_id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    tx.execute(
        "DELETE FROM budgets WHERE scope_type = 'category' AND scope_id = ?1",
        params![id],
    )
    .map_err(|e| e.to_string())?;
    let deleted = tx
        .execute(
            "DELETE FROM categories WHERE id = ?1 AND is_system = 0",
            params![id],
        )
        .map_err(|e| e.to_string())?;
    if deleted == 0 {
        tx.execute(
            "UPDATE categories SET archived = 1 WHERE id = ?1",
            params![id],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_tags(state: State<'_, DbState>) -> Result<Vec<Tag>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    list_tags(&conn)
}

#[tauri::command]
pub fn create_tag(
    state: State<'_, DbState>,
    name: String,
    color: Option<String>,
) -> Result<Tag, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let trimmed = name.trim().trim_start_matches('#').to_string();
    if trimmed.is_empty() {
        return Err("Tag name cannot be empty".to_string());
    }
    let id = format!("tag_{}", Uuid::now_v7().simple());
    let c = color.unwrap_or_else(|| "#3b82f6".to_string());
    conn.execute(
        "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES (?1, ?2, ?3, 0, 50)",
        params![id, trimmed, c],
    )
    .map_err(|e| e.to_string())?;
    Ok(Tag {
        id,
        name: trimmed,
        color: c,
        disabled: false,
        sort_order: 50,
    })
}

#[tauri::command]
pub fn toggle_tag_disabled(
    state: State<'_, DbState>,
    id: String,
    disabled: bool,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    conn.execute(
        "UPDATE tags SET disabled = ?2 WHERE id = ?1",
        params![id, if disabled { 1 } else { 0 }],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn get_settings(state: State<'_, DbState>) -> Result<AppSettings, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    load_settings(&conn)
}

#[tauri::command]
pub fn update_settings(state: State<'_, DbState>, settings: AppSettings) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    save_settings(&conn, &settings)
}

#[tauri::command]
pub fn get_album_scan_keywords(state: State<'_, DbState>) -> Result<Vec<String>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let accounts = list_accounts(&conn)?;
    let mut keywords: Vec<String> = Vec::new();
    for bank in ALL_BANKS {
        let is_enabled = accounts
            .iter()
            .find(|a| a.id == bank.id)
            .map(|a| a.enabled)
            .unwrap_or(true);
        if is_enabled {
            for kw in bank.album_keywords {
                keywords.push((*kw).to_string());
            }
        }
    }
    Ok(keywords)
}

#[tauri::command]
pub fn list_known_slip_media_ids(state: State<'_, DbState>) -> Result<Vec<String>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    list_known_media_ids(&conn)
}

#[tauri::command]
pub fn remember_scanned_media(state: State<'_, DbState>, ids: Vec<String>) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    remember_scanned_media_rows(&conn, &ids)
}

#[tauri::command]
pub fn list_scanned_months(state: State<'_, DbState>) -> Result<Vec<String>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    list_scanned_month_rows(&conn)
}

#[tauri::command]
pub fn remember_scanned_months(state: State<'_, DbState>, months: Vec<String>) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    remember_scanned_month_rows(&conn, &months)
}

/// True when the import gate skips a candidate before any AksonOCR call. A non-slip (an FX
/// exchange, a stock order, a 0.00 interest notice) is always skipped. An image with no decoded
/// QR is skipped too when it has no slip amount, a confidence below the bar, or neither a date
/// nor anything else a slip prints (a reference, a masked account). A list screenshot from an
/// expense app has a total and none of those, so it is skipped. A slip whose Thai date the
/// phone could not read still has its reference and accounts, so it is kept.
fn is_skipped_non_slip(
    parsed: &crate::slip_parser::ParsedSlipData,
    parsed_qr: Option<&crate::slip_parser::ParsedQr>,
) -> bool {
    parsed.is_non_slip
        || (parsed_qr.is_none() && parsed.amount_satang.unwrap_or(0) <= 0)
        || (parsed_qr.is_none() && parsed.confidence < 0.35)
        || (parsed_qr.is_none()
            && parsed.occurred_date.is_none()
            && parsed.trans_ref.is_none()
            && parsed.sender_acct_last4.is_none()
            && parsed.receiver_acct_last4.is_none())
}

#[tauri::command]
pub async fn import_slip_candidates(
    state: State<'_, DbState>,
    candidates: Vec<SlipScanCandidate>,
) -> Result<SlipScanReport, String> {
    let settings = {
        let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        load_settings(&conn)?
    };

    let mut report = SlipScanReport {
        scanned: candidates.len(),
        imported: 0,
        duplicates: 0,
        skipped_non_slip: 0,
        needs_review: 0,
        akson_calls: 0,
    };

    for cand in candidates {
        // 1. Check SHA-256 duplicate before doing any OCR or cloud call!
        let sha_exists: bool = {
            let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
            conn.query_row(
                "SELECT 1 FROM slips WHERE content_sha256 = ?1",
                params![cand.content_sha256],
                |_| Ok(true),
            )
            .optional()
            .unwrap_or(None)
            .unwrap_or(false)
        };
        if sha_exists {
            report.duplicates += 1;
            continue;
        }

        // 2. Validate QR first (BOT Slip Verify Mini-QR or TrueMoney Slip QR)
        let parsed_qr = cand.qr_raw.as_deref().and_then(|raw| parse_slip_qr(raw).ok());

        // Check (sending_bank, trans_ref) duplicate if QR parsed
        if let Some(ref qr) = parsed_qr {
            let ref_exists: bool = {
                let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
                conn.query_row(
                    "SELECT 1 FROM slips WHERE sending_bank = ?1 AND trans_ref = ?2",
                    params![qr.sending_bank.as_deref().unwrap_or("truemoney"), qr.trans_ref],
                    |_| Ok(true),
                )
                .optional()
                .unwrap_or(None)
                .unwrap_or(false)
            };
            if ref_exists {
                report.duplicates += 1;
                continue;
            }
        }

        // 3. Parse local Latin OCR text first (0 AksonOCR credits!)
        let mut combined_ocr = cand.ocr_text.clone();
        let mut parsed = parse_slip_text(
            &combined_ocr,
            parsed_qr.as_ref(),
            &settings.owner_names,
            Some(&cand.album_name),
        );

        // Skip non-slip images: FX currency exchanges, stock buy/sell orders, 0.00 interest notices,
        // or random photos with no valid Slip QR and no clear slip amount, confidence or date.
        if is_skipped_non_slip(&parsed, parsed_qr.as_ref()) {
            report.skipped_non_slip += 1;
            continue;
        }

        // 4. Smart Credit-Saving Router: only call AksonOCR when Thai / missing fields & API key present!
        let should_call_akson = !settings.akson_ocr_api_key.trim().is_empty()
            && (settings.english_ocr_engine == "akson_only" || parsed.needs_thai_ocr);

        if should_call_akson
            && let Some(ref b64) = cand.image_base64
                && let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(b64) {
                    let mime = cand.mime_type.as_deref().unwrap_or("image/jpeg");
                    let model = if settings.akson_ocr_model.is_empty() {
                        "AksonOCR-preview"
                    } else {
                        &settings.akson_ocr_model
                    };
                    if let Ok(thai_text) =
                        call_akson_ocr(&bytes, mime, &settings.akson_ocr_api_key, model).await
                    {
                        report.akson_calls += 1;
                        combined_ocr = thai_text;
                        parsed = parse_slip_text(
                            &combined_ocr,
                            parsed_qr.as_ref(),
                            &settings.owner_names,
                            Some(&cand.album_name),
                        );
                    }
                }

        // 5. Insert record + slip row into SQLite
        let fallback_date = chrono::DateTime::from_timestamp(cand.date_added_sec, 0)
            .map(|dt| dt.with_timezone(&Local).format("%Y-%m-%d").to_string())
            .unwrap_or_else(|| Local::now().format("%Y-%m-%d").to_string());

        let local_date = parsed.occurred_date.clone().unwrap_or(fallback_date);
        let kind = if parsed.is_self_transfer {
            "transfer"
        } else {
            "spending"
        };
        let amount_satang = parsed.amount_satang.unwrap_or(0);
        let parse_status = if parsed.amount_satang.unwrap_or(0) > 0 && parsed_qr.is_some() {
            "ok"
        } else {
            "needs_review"
        };
        // Money arrived in the person's own wallet, said by the bank's own wording and with
        // the person named as receiver. A BOT QR names the sender's bank, so its arrival
        // wallet is unknown and it teaches nothing (ADR 0018).
        let direction = slip_direction(
            &parsed,
            parsed_qr.as_ref(),
            &combined_ocr,
            &settings.owner_names,
        );
        let own = SlipOwnHints::from_parsed(&parsed, &settings.owner_names);

        let stored = {
            let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
            let category_id = if kind == "spending" {
                classify_local(
                    &conn,
                    parsed.receiver_name.as_deref(),
                    parsed.memo.as_deref(),
                    Some(&combined_ocr),
                )
            } else {
                None
            };
            let note = parsed.memo.clone().or_else(|| {
                if parsed_qr.is_none() {
                    Some("E-slip has no QR code (OCR fallback)".to_string())
                } else {
                    None
                }
            });
            store_imported_slip(
                &conn,
                &ImportedSlip {
                    kind,
                    amount_satang,
                    local_date: &local_date,
                    local_time: parsed.occurred_time.as_deref(),
                    account_id: parsed.bank_id.as_deref(),
                    category_id: category_id.as_deref(),
                    payee_raw: parsed.receiver_name.as_deref(),
                    note: note.as_deref(),
                    parse_status,
                    media_store_id: &cand.media_store_id,
                    content_sha256: &cand.content_sha256,
                    sending_bank: parsed_qr
                        .as_ref()
                        .and_then(|q| q.sending_bank.as_deref())
                        .or(parsed.bank_id.as_deref()),
                    trans_ref: parsed_qr
                        .as_ref()
                        .map(|q| q.trans_ref.as_str())
                        .or(parsed.trans_ref.as_deref()),
                    qr_raw: cand.qr_raw.as_deref(),
                    ocr_text: &combined_ocr,
                    image_path: cand.image_path.as_deref(),
                    album_name: Some(&cand.album_name),
                    detected_bank: parsed.bank_id.as_deref(),
                    sender_acct_last4: parsed.sender_acct_last4.as_deref(),
                    receiver_acct_last4: parsed.receiver_acct_last4.as_deref(),
                    direction,
                    own,
                },
            )?
        };
        if !stored {
            report.duplicates += 1;
            continue;
        }
        if parse_status == "needs_review" {
            report.needs_review += 1;
        }
        report.imported += 1;
    }

    if (report.imported > 0 || report.scanned > 0)
        && let Ok(conn) = state.0.lock() {
            record_activity_synced(&conn, report.imported.max(1) as i32);
            // Cross-bank own-account pass so newly imported slips also inherit known own accounts
            let _ = run_reparse_slips_inner(&conn, false);
        }

    Ok(report)
}

/// One parsed slip, ready to be written as a record plus its `slips` row.
struct ImportedSlip<'a> {
    kind: &'a str,
    amount_satang: i64,
    local_date: &'a str,
    local_time: Option<&'a str>,
    account_id: Option<&'a str>,
    category_id: Option<&'a str>,
    payee_raw: Option<&'a str>,
    note: Option<&'a str>,
    parse_status: &'a str,
    media_store_id: &'a str,
    content_sha256: &'a str,
    sending_bank: Option<&'a str>,
    trans_ref: Option<&'a str>,
    qr_raw: Option<&'a str>,
    ocr_text: &'a str,
    image_path: Option<&'a str>,
    album_name: Option<&'a str>,
    detected_bank: Option<&'a str>,
    /// The last four visible digits of the sender's masked account (ADR 0018).
    sender_acct_last4: Option<&'a str>,
    /// The last four visible digits of the receiver's masked account (ADR 0018).
    receiver_acct_last4: Option<&'a str>,
    /// Which way the slip moves the person's money, as far as the app can tell.
    direction: SlipDirection,
    /// What the slip says about the person's own accounts (ADR 0018).
    own: SlipOwnHints,
}

/// Which side of a slip is the person's own money (ADR 0018). `Unknown` is an arrival the app
/// cannot safely attribute to a wallet, so it teaches nothing.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SlipDirection {
    Outgoing,
    Incoming,
    Unknown,
}

/// The bank's words for money arriving, used only when the receiver is one of the person's
/// own names. A slip with a BOT QR is excluded because the QR's bank code names the sender's
/// bank, not the wallet that received the money, so the arrival's wallet is unknown.
fn slip_says_money_in(ocr: &str) -> bool {
    let lower = ocr.to_lowercase();
    [
        "เงินเข้า",
        "รับเงิน",
        "ได้รับเงิน",
        "โอนเงินเข้า",
        "you received",
        "money received",
        "received money",
        "incoming transfer",
        "deposit received",
    ]
    .iter()
    .any(|marker| lower.contains(marker))
}

fn slip_direction(
    parsed: &crate::slip_parser::ParsedSlipData,
    qr: Option<&crate::slip_parser::ParsedQr>,
    ocr: &str,
    owner_names: &[String],
) -> SlipDirection {
    if !slip_says_money_in(ocr)
        || !crate::slip_parser::name_matches_owner(parsed.receiver_name.as_deref(), owner_names)
    {
        return SlipDirection::Outgoing;
    }
    if qr.is_some() || parsed.receiver_acct_last4.is_none() {
        return SlipDirection::Unknown;
    }
    SlipDirection::Incoming
}

/// What one slip says about the person's own accounts (ADR 0018), decided from the parser's
/// flags so the import and the re-parse share one rule.
#[derive(Debug, Clone, Copy, Default)]
struct SlipOwnHints {
    /// The sender's digits may be learned: the sender is one of the person's names, the slip
    /// is a name self-transfer, or it pays a merchant or biller. A plain person-to-person
    /// transfer from someone else teaches nothing.
    learn_sender: bool,
    /// The parser's name rule already calls this a self-transfer.
    is_self_transfer: bool,
    /// The receiver is printed as one of the person's names.
    receiver_is_owner: bool,
    /// A merchant-QR, top-up or bill payment. These are the person's own spending and are
    /// never turned into a transfer by a matching account number.
    pays_merchant_or_biller: bool,
}

impl SlipOwnHints {
    fn from_parsed(parsed: &crate::slip_parser::ParsedSlipData, owner_names: &[String]) -> Self {
        let sender_is_owner =
            crate::slip_parser::name_matches_owner(parsed.sender_name.as_deref(), owner_names);
        let receiver_is_owner =
            crate::slip_parser::name_matches_owner(parsed.receiver_name.as_deref(), owner_names);
        let pays_merchant_or_biller =
            parsed.is_top_up || parsed.is_merchant_qr || parsed.is_bill_payment;
        Self {
            learn_sender: sender_is_owner
                || parsed.is_named_self_transfer
                || pays_merchant_or_biller,
            is_self_transfer: parsed.is_self_transfer,
            receiver_is_owner,
            pays_merchant_or_biller,
        }
    }
}

/// Writes the record and its slip row. Returns `Ok(false)` when the slip is a duplicate.
fn store_imported_slip(conn: &rusqlite::Connection, slip: &ImportedSlip<'_>) -> Result<bool, String> {
    let now = Local::now().to_rfc3339();
    let record_id = Uuid::now_v7().to_string();
    let slip_id = Uuid::now_v7().to_string();
    let payee_norm = slip.payee_raw.map(normalize_payee);

    // Check the same (sending_bank, trans_ref) pair the slips row will carry. The earlier
    // QR-only check misses OCR-only slips and TrueMoney slips stored under a text-detected bank.
    if let (Some(bank), Some(trans_ref)) = (slip.sending_bank, slip.trans_ref) {
        let exists = conn
            .query_row(
                "SELECT 1 FROM slips WHERE sending_bank = ?1 AND trans_ref = ?2",
                params![bank, trans_ref],
                |_| Ok(true),
            )
            .optional()
            .map_err(|e| format!("check slip reference: {e}"))?
            .unwrap_or(false);
        if exists {
            return Ok(false);
        }
    }

    // Record, slip row and the learned own account are written together, so a failed slip
    // insert leaves no record and a failed learn leaves no partial import.
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin slip insert: {e}"))?;

    // Learn the person's own account from this slip before placing the record, so a pocket
    // created by this sighting already names the slot (ADR 0018). An outgoing slip teaches
    // the sender's wallet only when the slip says the sender is the person; an arriving one
    // teaches the receiver's; an arrival whose wallet cannot be named teaches nothing.
    let (learn_account, learn_last4) = match slip.direction {
        SlipDirection::Outgoing if slip.own.learn_sender => {
            (slip.account_id, slip.sender_acct_last4)
        }
        SlipDirection::Outgoing => (None, None),
        SlipDirection::Incoming => (slip.account_id, slip.receiver_acct_last4),
        SlipDirection::Unknown => (None, None),
    };
    // Learning is a hint, not part of the import: a failed pocket, move or backfill is
    // logged and the slip is still stored exactly as the parser read it.
    let pocket_id: Option<String> = match (learn_account, learn_last4) {
        (Some(account), Some(last4)) => match is_known_wallet(&tx, account) {
            Ok(true) => wallet::learn_own_account(
                &tx,
                account,
                last4,
                wallet::SeenMode::Increment(1),
                &now,
            )
            .unwrap_or_else(|error| {
                eprintln!("own-account learning skipped: {error}");
                None
            }),
            Ok(false) => None,
            Err(error) => {
                eprintln!("own-account wallet check skipped: {error}");
                None
            }
        },
        _ => None,
    };

    // A receiver the app knows as exactly one of the person's own accounts makes this a
    // transfer between slots, but only with a second signal that the slip is the person's
    // own move: the name rule, the owner name, or a hand-taught row. Digits alone never turn
    // a spending slip into a transfer, and a merchant/bill payment never does (ADR 0018).
    let mut kind = slip.kind;
    let mut category_id = slip.category_id;
    let mut to_account_id: Option<String> = None;
    let mut to_pocket_id: Option<String> = None;
    if slip.direction == SlipDirection::Outgoing
        && !slip.own.pays_merchant_or_biller
        && let Some(last4) = slip.receiver_acct_last4
    {
        match wallet::destination_for_last4(&tx, last4, slip.account_id, pocket_id.as_deref()) {
            Ok(Some(destination)) => {
                let own_move = slip.own.is_self_transfer
                    || slip.own.receiver_is_owner
                    || destination.taught_by_hand;
                if own_move {
                    kind = "transfer";
                    category_id = None;
                    to_account_id = Some(destination.account_id);
                    to_pocket_id = destination.pocket_id;
                }
            }
            Ok(None) => {}
            Err(error) => eprintln!("own-account destination skipped: {error}"),
        }
    }

    // ADR 0020 section 7: a bank slip that pays an enabled card's bill is a transfer to the card.
    let card_bill = card_bill_card(&tx, slip)?;
    if let Some(CardBill { card, .. }) = card_bill {
        kind = "transfer";
        category_id = None;
        to_account_id = Some(card.to_string());
        to_pocket_id = None;
    }

    // The record the slip's `slips` row points at, and what is written as a new record. A
    // completed placeholder, or a transfer check adjustment that the slip's money covers, is
    // the payment itself, so nothing new is written for that part (ADR 0020 section 7).
    let mut written_amount = slip.amount_satang;
    let mut slip_record_id = record_id.clone();
    let mut write_new = true;
    if let Some(bill) = card_bill {
        let (after, through) = card_bill_window(bill.day);
        match completed_placeholder(
            &tx,
            bill.card,
            bill.bank,
            slip.amount_satang,
            &after,
            &through,
        )? {
            Some(placeholder) => {
                slip_record_id = placeholder;
                write_new = false;
            }
            None => {
                let (left, oldest) = claim_transfer_checks(
                    &tx,
                    bill.card,
                    bill.bank,
                    &slip_id,
                    slip.amount_satang,
                    bill.day,
                )?;
                written_amount = left;
                if left == 0 {
                    write_new = false;
                    if let Some(adjustment) = oldest {
                        slip_record_id = adjustment;
                    }
                }
            }
        }
    }

    let write_record = || -> Result<(), String> {
        tx.execute(
            "INSERT INTO records (
            id, kind, amount_satang, currency, local_date, local_time,
            account_id, category_id, payee_raw, payee_normalized, note,
            source, parse_status, is_reviewed, recurring_rule_id, created_at, updated_at,
            pocket_id, to_account_id, to_pocket_id, sender_acct_last4, receiver_acct_last4
         ) VALUES (?1, ?2, ?3, 'THB', ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'slip_auto', ?11, 0, NULL, ?12, ?12,
                   ?13, ?14, ?15, ?16, ?17)",
            params![
                record_id,
                kind,
                written_amount,
                slip.local_date,
                slip.local_time,
                slip.account_id,
                category_id,
                slip.payee_raw,
                payee_norm,
                slip.note,
                slip.parse_status,
                now,
                pocket_id,
                to_account_id,
                to_pocket_id,
                slip.sender_acct_last4,
                slip.receiver_acct_last4
            ],
        )
        .map_err(|e| format!("insert slip record: {e}"))?;
        Ok(())
    };
    match card_bill {
        Some(bill) if write_new => {
            let (after, through) = card_bill_window(bill.day);
            crate::cards::replace_placeholder(
                &tx,
                bill.card,
                written_amount,
                &after,
                &through,
                |_: &()| record_id.clone(),
                write_record,
            )?;
        }
        _ if write_new => write_record()?,
        _ => {}
    }

    tx.execute(
        "INSERT INTO slips (
            id, record_id, media_store_id, content_sha256, sending_bank, trans_ref, qr_raw, ocr_text,
            image_path, album_name, detected_bank, parsed_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![
            slip_id,
            slip_record_id,
            slip.media_store_id,
            slip.content_sha256,
            slip.sending_bank,
            slip.trans_ref,
            slip.qr_raw,
            slip.ocr_text,
            slip.image_path,
            slip.album_name,
            slip.detected_bank,
            now
        ],
    )
    .map_err(|e| format!("insert slip metadata: {e}"))?;
    tx.commit().map_err(|e| format!("commit slip insert: {e}"))?;
    Ok(true)
}

/// A bank slip that pays an enabled card's bill (ADR 0020 section 7).
#[derive(Debug, Clone, Copy)]
struct CardBill<'a> {
    card: &'static str,
    bank: &'a str,
    day: NaiveDate,
}

/// The card an outgoing slip from a bank wallet pays, when the receiver names exactly one card's
/// payee mark and that card's wallet is enabled. An incoming slip, a generic card payee, a
/// disabled card or a slip with no bank stays a spending record (ADR 0020 section 7).
fn card_bill_card<'a>(
    conn: &rusqlite::Connection,
    slip: &ImportedSlip<'a>,
) -> Result<Option<CardBill<'a>>, String> {
    if slip.direction != SlipDirection::Outgoing || slip.amount_satang <= 0 {
        return Ok(None);
    }
    let (Some(bank), Some(receiver)) = (slip.account_id, slip.payee_raw) else {
        return Ok(None);
    };
    let Some(card) = crate::cards::card_for_payee(receiver) else {
        return Ok(None);
    };
    let Ok(day) = NaiveDate::parse_from_str(slip.local_date, "%Y-%m-%d") else {
        return Ok(None);
    };
    if !is_known_wallet(conn, bank)? {
        return Ok(None);
    }
    let enabled: Option<i64> = conn
        .query_row(
            "SELECT enabled FROM accounts WHERE id = ?1",
            params![card.id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("read card wallet: {e}"))?;
    Ok((enabled == Some(1)).then_some(CardBill {
        card: card.id,
        bank,
        day,
    }))
}

/// The dates a card-bill slip may match: `day` ± 5 days, as the `(after, through]` bounds
/// `replace_placeholder` takes (ADR 0020 section 6).
fn card_bill_window(day: NaiveDate) -> (String, String) {
    (
        (day - Duration::days(6)).format("%Y-%m-%d").to_string(),
        (day + Duration::days(5)).format("%Y-%m-%d").to_string(),
    )
}

/// A completed placeholder of the card, paid from this bank, that no slip points at yet
/// (ADR 0020 section 7, rule 1). A placeholder a slip already points at stands for that slip.
fn completed_placeholder(
    conn: &rusqlite::Connection,
    card: &str,
    bank: &str,
    amount_satang: i64,
    after: &str,
    through: &str,
) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT r.id FROM records r
         WHERE r.kind = 'transfer' AND r.source = 'pdf_statement' AND r.account_id = ?1
           AND r.to_account_id = ?2 AND r.to_holding_id IS NULL AND r.amount_satang = ?3
           AND r.local_date > ?4 AND r.local_date <= ?5
           AND NOT EXISTS (SELECT 1 FROM slips s WHERE s.record_id = r.id)
         ORDER BY r.created_at, r.id
         LIMIT 1",
        params![bank, card, amount_satang, after, through],
        |r| r.get(0),
    )
    .optional()
    .map_err(|e| format!("find completed placeholder: {e}"))
}

/// Spreads a card-bill slip over the transfer check adjustments from its bank into the card
/// whose windows hold its day, oldest first (ADR 0020 section 7, rule 2). Each part is a
/// `slip:<slips.id>` claim, and an adjustment's room is its amount less its slip claims.
/// Returns what no adjustment took and the oldest adjustment a part landed on.
fn claim_transfer_checks(
    conn: &rusqlite::Connection,
    card: &str,
    bank: &str,
    slip_id: &str,
    amount_satang: i64,
    day: NaiveDate,
) -> Result<(i64, Option<String>), String> {
    let day = day.format("%Y-%m-%d").to_string();
    let mut stmt = conn
        .prepare(
            "SELECT r.id, r.amount_satang FROM records r
             WHERE r.kind = 'transfer' AND r.account_id = ?1 AND r.to_account_id = ?2
               AND r.adjusts_since IS NOT NULL
               AND r.adjusts_since < ?3 AND ?3 <= r.local_date
             ORDER BY r.created_at, r.id",
        )
        .map_err(|e| format!("prepare transfer check adjustments: {e}"))?;
    let adjustments = stmt
        .query_map(params![bank, card, day], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))
        })
        .map_err(|e| format!("query transfer check adjustments: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let claim_key = format!("slip:{slip_id}");
    let mut left = amount_satang;
    let mut oldest = None;
    for (id, amount) in adjustments {
        if left == 0 {
            break;
        }
        if crate::debts::has_debt_links(conn, &id) {
            continue;
        }
        // A claim whose slip row is gone (its transfer was deleted) frees its room again.
        let claimed: i64 = conn
            .query_row(
                "SELECT COALESCE(SUM(amount_satang), 0) FROM record_claims
                 WHERE record_id = ?1 AND claim_key LIKE 'slip:%'
                   AND EXISTS (SELECT 1 FROM slips s WHERE 'slip:' || s.id = record_claims.claim_key)",
                params![id],
                |r| r.get(0),
            )
            .map_err(|e| format!("read slip claims: {e}"))?;
        let room = amount - claimed;
        if room <= 0 {
            continue;
        }
        let part = room.min(left);
        conn.execute(
            "INSERT INTO record_claims (claim_key, record_id, amount_satang) VALUES (?1, ?2, ?3)",
            params![claim_key, id, part],
        )
        .map_err(|e| format!("claim transfer check adjustment: {e}"))?;
        left -= part;
        if oldest.is_none() {
            oldest = Some(id);
        }
    }
    Ok((left, oldest))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReparseReport {
    pub updated: usize,
    pub removed_non_slips: usize,
    pub transfers_detected: usize,
}

fn run_reparse_slips_inner(
    conn: &rusqlite::Connection,
    prune_non_slips: bool,
) -> Result<ReparseReport, String> {
    let settings = load_settings(conn)?;
    let mut stmt = conn
        .prepare(
            "SELECT r.id, r.local_date, r.category_id, s.qr_raw, s.ocr_text, r.is_reviewed, r.kind,
                    s.album_name, r.account_id, r.to_account_id, r.to_pocket_id,
                    r.to_holding_id, r.created_at
             FROM records r
             JOIN slips s ON s.record_id = r.id
             WHERE r.source LIKE 'slip%'
             ORDER BY r.created_at, r.id",
        )
        .map_err(|e| e.to_string())?;

    struct ParsedSlipRow {
        record_id: String,
        orig_date: String,
        orig_cat: Option<String>,
        qr: Option<crate::slip_parser::ParsedQr>,
        ocr: String,
        album_name: Option<String>,
        account_id: Option<String>,
        to_account_id: Option<String>,
        to_pocket_id: Option<String>,
        is_buy: bool,
    }

    let rows: Vec<(
        String,
        String,
        Option<String>,
        Option<String>,
        Option<String>,
        bool,
        String,
        Option<String>,
        Option<String>,
        Option<String>,
        Option<String>,
        Option<String>,
        String,
    )> = stmt
        .query_map([], |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get::<_, i32>(5)? != 0,
                r.get(6)?,
                r.get(7)?,
                r.get(8)?,
                r.get(9)?,
                r.get(10)?,
                r.get(11)?,
                r.get(12)?,
            ))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    drop(stmt);

    // Pass 1: parse every slip, learn its own account digits, and collect the unreviewed
    // records a re-parse may rewrite. Every sighting counts once, so running this after every
    // import never inflates a count (ADR 0018).
    let mut parsed_rows = Vec::with_capacity(rows.len());
    let mut learned_owners: Vec<String> = settings.owner_names.clone();
    // count, the record's date of the first sighting, and its created time.
    let mut sightings: std::collections::BTreeMap<(String, String), (i64, String, String)> =
        std::collections::BTreeMap::new();

    for (
        rec_id,
        orig_date,
        orig_cat,
        qr_raw,
        ocr_text,
        reviewed,
        kind,
        album_name,
        account_id,
        to_account_id,
        to_pocket_id,
        to_holding_id,
        created_at,
    ) in rows
    {
        let qr = qr_raw.as_deref().and_then(|raw| parse_slip_qr(raw).ok());
        let ocr = ocr_text.as_deref().unwrap_or("");
        let parsed = parse_slip_text(
            ocr,
            qr.as_ref(),
            &settings.owner_names,
            album_name.as_deref(),
        );
        let direction = slip_direction(&parsed, qr.as_ref(), ocr, &settings.owner_names);

        // The digits are a fact about the slip the person never edits, so a reviewed record
        // keeps them too: a later hand edit needs them to teach its destination.
        if let Some(ref last4) = parsed.sender_acct_last4 {
            conn.execute(
                "UPDATE records SET sender_acct_last4 = ?2
                 WHERE id = ?1 AND sender_acct_last4 IS NULL",
                params![rec_id, last4],
            )
            .map_err(|e| format!("store slip sender digits: {e}"))?;
        }
        if let Some(ref last4) = parsed.receiver_acct_last4 {
            conn.execute(
                "UPDATE records SET receiver_acct_last4 = ?2
                 WHERE id = ?1 AND receiver_acct_last4 IS NULL",
                params![rec_id, last4],
            )
            .map_err(|e| format!("store slip receiver digits: {e}"))?;
        }

        // A slip the user marked as income was paid by someone else, so its sender is not
        // one of the user's own names or accounts.
        let user_said_income = reviewed && kind == "income";
        if !parsed.is_non_slip && !user_said_income {
            let own = SlipOwnHints::from_parsed(&parsed, &settings.owner_names);
            let (learn_account, learn_last4) = match direction {
                SlipDirection::Outgoing if own.learn_sender => {
                    (parsed.bank_id.as_deref(), parsed.sender_acct_last4.as_deref())
                }
                SlipDirection::Outgoing => (None, None),
                SlipDirection::Incoming => {
                    (parsed.bank_id.as_deref(), parsed.receiver_acct_last4.as_deref())
                }
                SlipDirection::Unknown => (None, None),
            };
            if let (Some(account), Some(last4)) = (learn_account, learn_last4)
                && is_known_wallet(conn, account)? {
                    let entry = sightings
                        .entry((account.to_string(), last4.to_string()))
                        .or_insert((0, orig_date.clone(), created_at.clone()));
                    entry.0 += 1;
                    if (orig_date.as_str(), created_at.as_str()) < (entry.1.as_str(), entry.2.as_str()) {
                        entry.1 = orig_date.clone();
                        entry.2 = created_at.clone();
                    }
                }
            if let Some(ref sender) = parsed.sender_name
                && !learned_owners.iter().any(|o| o.eq_ignore_ascii_case(sender)) {
                    learned_owners.push(sender.clone());
                }
        }
        // A record the user saved from the record sheet is reviewed. Its own-account hints
        // above are still learned, but its fields are never overwritten or pruned below.
        if !reviewed {
            parsed_rows.push(ParsedSlipRow {
                record_id: rec_id,
                orig_date,
                orig_cat,
                qr,
                ocr: ocr.to_string(),
                album_name,
                account_id,
                to_account_id,
                to_pocket_id,
                is_buy: to_holding_id.is_some(),
            });
        }
    }

    // One learn call per account number, with the number of slips that showed it. Learn in
    // the order the slips were seen (record date, then created time) so the account seen
    // first becomes the wallet's main slot, whatever its digits are (ADR 0018).
    let mut learns: Vec<_> = sightings.into_iter().collect();
    learns.sort_by(|a, b| {
        (&a.1.1, &a.1.2, &a.0.1, &a.0.0).cmp(&(&b.1.1, &b.1.2, &b.0.1, &b.0.0))
    });
    for ((account, last4), (count, _, first_seen)) in learns {
        wallet::learn_own_account(
            conn,
            &account,
            &last4,
            wallet::SeenMode::AtLeast(count),
            &first_seen,
        )?;
    }

    // Pass 2: re-evaluate with learned own names and the own accounts each wallet now knows.
    let now = Local::now().to_rfc3339();
    let mut report = ReparseReport {
        updated: 0,
        removed_non_slips: 0,
        transfers_detected: 0,
    };

    for row in parsed_rows {
        let ParsedSlipRow {
            record_id: rec_id,
            orig_date,
            orig_cat,
            qr,
            ocr,
            album_name,
            account_id,
            to_account_id,
            to_pocket_id,
            is_buy,
        } = row;
        let mut parsed = parse_slip_text(
            &ocr,
            qr.as_ref(),
            &learned_owners,
            album_name.as_deref(),
        );
        let direction = slip_direction(&parsed, qr.as_ref(), &ocr, &settings.owner_names);
        let own = SlipOwnHints::from_parsed(&parsed, &settings.owner_names);

        // A record with debts or paybacks is never rewritten from under them: its kind and
        // amount are what the person's owed money is measured against (ADR 0013).
        if crate::debts::has_debt_links(conn, &rec_id) {
            continue;
        }
        // A split's amount and parts are the person's (ADR 0022): the re-parse never rewrites or
        // prunes it, though its own-account hints were still learned above.
        if !crate::legs::legs_of(conn, &rec_id)?.is_empty() {
            continue;
        }
        // ADR 0020 section 7: a slip that the statement turned into a card bill payment is a
        // transfer into the card, and the re-parse never rewrites it.
        if let Some(target) = to_account_id.as_deref()
            && crate::cards::is_card_account(conn, target)?
        {
            continue;
        }

        let should_prune = parsed.is_non_slip
            || (qr.is_none() && parsed.amount_satang.unwrap_or(0) <= 0);
        if prune_non_slips && should_prune {
            conn.execute("DELETE FROM records WHERE id = ?1", params![rec_id])
                .map_err(|e| e.to_string())?;
            report.removed_non_slips += 1;
            continue;
        }

        let source_account = account_id.as_deref().or(parsed.bank_id.as_deref());
        let source_last4 = match direction {
            SlipDirection::Outgoing => parsed.sender_acct_last4.as_deref(),
            SlipDirection::Incoming => parsed.receiver_acct_last4.as_deref(),
            SlipDirection::Unknown => None,
        };
        let source_pocket: Option<String> = match (source_account, source_last4) {
            (Some(account), Some(last4)) => wallet::own_pocket_for(conn, account, last4)?.flatten(),
            _ => None,
        };

        let mut to_account = to_account_id;
        let mut to_pocket = to_pocket_id;
        if direction == SlipDirection::Outgoing
            && !is_buy
            && let Some(recv_last4) = parsed.receiver_acct_last4.as_deref()
        {
            let destination = wallet::destination_for_last4(
                conn,
                recv_last4,
                source_account,
                source_pocket.as_deref(),
            )?;
            // Digits alone never turn spending into a transfer: a name self-transfer, the
            // owner name, or a hand-taught row must also say this is the person's own move.
            // A merchant-QR, top-up or bill payment never does (ADR 0018).
            let own_move = own.is_self_transfer
                || own.receiver_is_owner
                || destination.as_ref().is_some_and(|d| d.taught_by_hand);
            if own_move && !own.pays_merchant_or_biller {
                parsed.is_self_transfer = true;
                if let Some(destination) = destination {
                    to_account = Some(destination.account_id);
                    to_pocket = destination.pocket_id;
                }
            }
            if let Some(account) = to_account.as_deref()
                && to_pocket.is_none()
            {
                to_pocket = wallet::own_pocket_for(conn, account, recv_last4)?.flatten();
            }
        }

        let kind = if parsed.is_self_transfer {
            report.transfers_detected += 1;
            "transfer"
        } else {
            "spending"
        };
        // Only a transfer has a destination side. A slip that stopped being a transfer keeps
        // no stale target.
        let (to_account, to_pocket) = if kind == "transfer" {
            (to_account, to_pocket)
        } else {
            (None, None)
        };
        let amount_satang = parsed.amount_satang.unwrap_or(0);
        let local_date = parsed.occurred_date.clone().unwrap_or(orig_date);
        let parse_status = if amount_satang > 0 && qr.is_some() {
            "ok"
        } else {
            "needs_review"
        };
        let cat_id = if kind == "transfer" {
            None
        } else {
            orig_cat.or_else(|| {
                classify_local(
                    conn,
                    parsed.receiver_name.as_deref(),
                    parsed.memo.as_deref(),
                    Some(&ocr),
                )
            })
        };
        let payee_norm = parsed.receiver_name.as_deref().map(normalize_payee);
        let note = parsed.memo.clone().or_else(|| {
            if qr.is_none() {
                Some("E-slip has no QR code (OCR fallback)".to_string())
            } else {
                None
            }
        });

        conn.execute(
            "UPDATE records
             SET kind = ?2, amount_satang = ?3, local_date = ?4, local_time = ?5,
                 account_id = COALESCE(account_id, ?6), category_id = ?7,
                 payee_raw = ?8, payee_normalized = ?9, note = ?10,
                 parse_status = ?11, updated_at = ?12,
                 pocket_id = COALESCE(pocket_id, ?13),
                 to_account_id = ?14, to_pocket_id = ?15,
                 sender_acct_last4 = COALESCE(?16, sender_acct_last4),
                 receiver_acct_last4 = COALESCE(?17, receiver_acct_last4)
             WHERE id = ?1",
            params![
                rec_id,
                kind,
                amount_satang,
                local_date,
                parsed.occurred_time,
                parsed.bank_id,
                cat_id,
                parsed.receiver_name,
                payee_norm,
                note,
                parse_status,
                now,
                source_pocket,
                to_account,
                to_pocket,
                parsed.sender_acct_last4,
                parsed.receiver_acct_last4
            ],
        )
        .map_err(|e| e.to_string())?;
        report.updated += 1;
    }

    Ok(report)
}

/// Own-account learning only makes sense for a seeded wallet. This keeps a slip that names
/// a bank the app does not have, or a credit-card-only account, from creating an orphan
/// mapping.
fn is_known_wallet(conn: &rusqlite::Connection, account_id: &str) -> Result<bool, String> {
    let kind: Option<String> = conn
        .query_row(
            "SELECT kind FROM accounts WHERE id = ?1",
            params![account_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("check learn wallet: {e}"))?;
    Ok(kind.is_some_and(|kind| {
        crate::wallet::is_wallet_kind(&kind) && !crate::cards::is_card_kind(&kind)
    }))
}

#[tauri::command]
pub fn reparse_all_slips(state: State<'_, DbState>) -> Result<ReparseReport, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    run_reparse_slips_inner(&conn, true)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackfillTarget {
    pub media_store_id: String,
    pub content_sha256: String,
    pub needs_thai_ocr: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackfillResultItem {
    pub content_sha256: String,
    pub image_path: Option<String>,
    pub ocr_text: Option<String>,
}

#[tauri::command]
pub fn get_backfill_targets(state: State<'_, DbState>) -> Result<Vec<BackfillTarget>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT media_store_id, content_sha256, ocr_text, image_path
             FROM slips
             WHERE media_store_id IS NOT NULL AND media_store_id != ''",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            let media_id: String = r.get(0)?;
            let sha: String = r.get(1)?;
            let ocr: String = r.get::<_, Option<String>>(2)?.unwrap_or_default();
            let img_path: Option<String> = r.get(3)?;
            let parsed = parse_slip_text(&ocr, None, &[], None);
            Ok((media_id, sha, img_path.is_none(), parsed.needs_thai_ocr))
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for item in rows {
        let (media_store_id, content_sha256, missing_img, needs_thai_ocr) =
            item.map_err(|e| e.to_string())?;
        if missing_img || needs_thai_ocr {
            out.push(BackfillTarget {
                media_store_id,
                content_sha256,
                needs_thai_ocr,
            });
        }
    }
    Ok(out)
}

#[tauri::command]
pub fn apply_slip_backfill(
    state: State<'_, DbState>,
    items: Vec<BackfillResultItem>,
) -> Result<usize, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let mut count = 0usize;
    for item in items {
        if let Some(ref img_path) = item.image_path {
            conn.execute(
                "UPDATE slips SET image_path = ?2 WHERE content_sha256 = ?1",
                params![item.content_sha256, img_path],
            )
            .map_err(|e| e.to_string())?;
            count += 1;
        }
        if let Some(ref ocr_text) = item.ocr_text
            && !ocr_text.trim().is_empty() {
                conn.execute(
                    "UPDATE slips SET ocr_text = ?2 WHERE content_sha256 = ?1",
                    params![item.content_sha256, ocr_text],
                )
                .map_err(|e| e.to_string())?;
            }
    }
    Ok(count)
}

#[tauri::command]
pub fn list_payee_rules(state: State<'_, DbState>) -> Result<Vec<PayeeRule>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    list_user_rules(&conn)
}

#[tauri::command]
pub fn upsert_payee_rule(
    state: State<'_, DbState>,
    pattern: String,
    category_id: String,
) -> Result<PayeeRule, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    upsert_user_rule(&conn, &pattern, &category_id)
}

#[tauri::command]
pub fn delete_payee_rule(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    delete_user_rule(&conn, &id)
}

#[tauri::command]
pub fn auto_categorize_uncategorized(state: State<'_, DbState>) -> Result<usize, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    cat_auto_categorize(&conn)
}

#[tauri::command]
pub fn suggest_categories(
    state: State<'_, DbState>,
    record_ids: Vec<String>,
) -> Result<Vec<RecordSuggestion>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    suggest_for_records(&conn, &record_ids)
}

#[tauri::command]
pub fn export_records_csv(state: State<'_, DbState>) -> Result<String, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    export_csv(&conn)
}

#[tauri::command]
pub fn export_backup_json(state: State<'_, DbState>) -> Result<String, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let payload = backup_payload(&conn)?;
    serde_json::to_string_pretty(&payload).map_err(|e| e.to_string())
}

/// The window start each check adjustment carries, by record id (ADR 0020 section 9).
fn list_adjusts_since(
    conn: &rusqlite::Connection,
) -> Result<std::collections::HashMap<String, String>, String> {
    let mut stmt = conn
        .prepare("SELECT id, adjusts_since FROM records WHERE adjusts_since IS NOT NULL")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<_, _>>().map_err(|e| e.to_string())
}

/// Every claim a statement line or a slip holds on a record (ADR 0020 section 9).
fn list_record_claims(conn: &rusqlite::Connection) -> Result<Vec<serde_json::Value>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT claim_key, record_id, amount_satang FROM record_claims
             ORDER BY claim_key, record_id",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(serde_json::json!({
                "claimKey": r.get::<_, String>(0)?,
                "recordId": r.get::<_, String>(1)?,
                "amountSatang": r.get::<_, i64>(2)?,
            }))
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<_, _>>().map_err(|e| e.to_string())
}

/// The backup's JSON, with the intake receipt secrets on purpose (ADR 0001,
/// decision 10): the backup is how the person can delete what they shared from
/// another phone.
pub fn backup_payload(conn: &rusqlite::Connection) -> Result<serde_json::Value, String> {
    let accounts = list_accounts(conn)?;
    let categories = list_categories(conn)?;
    let tags = list_tags(conn)?;
    let mut records = serde_json::to_value(crate::analytics::query_records_in_range(
        conn,
        "1970-01-01",
        "2999-12-31",
        None,
    )?)
    .map_err(|e| e.to_string())?;
    let adjusts_since = list_adjusts_since(conn)?;
    for record in records.as_array_mut().into_iter().flatten() {
        let Some(date) = record["id"].as_str().and_then(|id| adjusts_since.get(id)) else {
            continue;
        };
        record["adjustsSince"] = serde_json::json!(date);
    }
    let record_claims = list_record_claims(conn)?;
    let pockets = wallet::list_all_pockets(conn)?;
    let balance_anchors = wallet::list_all_anchors(conn)?;
    let own_bank_accounts = wallet::list_own_bank_accounts(conn)?;
    let holdings = holdings::list_all_holdings(conn)?;
    let holding_checks = holdings::list_all_holding_checks(conn)?;
    let debts = crate::debts::export_rows(conn)?;
    let people = debts["people"].clone();
    let debt_rows = debts["debts"].clone();
    let debt_payments = debts["debtPayments"].clone();
    let intake_receipts = crate::intake::list_stored_receipts(conn)?;
    Ok(serde_json::json!({
        // The "app" marker stays "MooJot": restore (#578) reads it, so every backup keeps one marker.
        "app": "MooJot",
        "version": 1,
        "exportedAt": Local::now().to_rfc3339(),
        "accounts": accounts,
        "categories": categories,
        "tags": tags,
        "records": records,
        "recordClaims": record_claims,
        "pockets": pockets,
        "balanceAnchors": balance_anchors,
        "ownBankAccounts": own_bank_accounts,
        "holdings": holdings,
        "holdingChecks": holding_checks,
        "people": people,
        "debts": debt_rows,
        "debtPayments": debt_payments,
        "intakeReceipts": intake_receipts,
    }))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportStatementInput {
    pub pdf_base64: String,
    /// Used only to decrypt this PDF. Never stored or returned.
    pub password: Option<String>,
}

#[tauri::command]
pub fn import_statement_pdf(
    state: State<'_, DbState>,
    input: ImportStatementInput,
) -> Result<crate::statement::ImportStatementReport, String> {
    let encoded = input
        .pdf_base64
        .trim()
        .rsplit_once(',')
        .map(|(_, data)| data)
        .unwrap_or(input.pdf_base64.trim());
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|_| "invalid pdf data".to_string())?;
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    crate::statement::import_statement_pdf(&conn, &bytes, input.password.as_deref())
}

/// Whether Home asks about sharing the slips the person moved to another wallet.
#[tauri::command]
pub fn slip_feedback_prompt(
    state: State<'_, DbState>,
) -> Result<crate::db::SlipFeedbackPrompt, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    // A correction made after this instant waits for the next launch.
    let started = crate::APP_STARTED_AT.get().cloned().unwrap_or_else(|| {
        chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
    });
    crate::db::slip_feedback_prompt(&conn, &started)
}

/// Stores the person's answer to the slip-feedback card. Sends nothing.
#[tauri::command]
pub fn slip_feedback_answer(state: State<'_, DbState>, choice: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    crate::db::slip_feedback_answer(&conn, &choice)
}

/// Posts one feedback to the intake Worker (#1195) and keeps the receipt it answers with.
/// The DB lock is taken only after the request, so no other command waits on the network.
#[tauri::command]
pub async fn send_feedback(
    app: tauri::AppHandle,
    state: State<'_, DbState>,
    input: crate::intake::FeedbackInput,
) -> Result<crate::intake::FeedbackSaved, String> {
    let app_version = app.package_info().version.to_string();
    let receipt = crate::intake::post_feedback(&input, &app_version).await?;
    let sent_on = Local::now().format("%Y-%m-%d").to_string();
    {
        let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        crate::intake::save_intake_receipt(&conn, &receipt, None, false, &sent_on)?;
    }
    Ok(crate::intake::FeedbackSaved {
        id: receipt.id,
        expires_on: receipt.expires_on,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{RecordInput, RecordItem, get_record_by_id, init_db};

    // Synthetic slip text: no real names or account numbers.
    const SLIP_OCR: &str = "\
K PLUS
Transfer Successful
21 Nov 26 17:28
From
MR. TEST SENDER
XXX-X-X1234-X
To
MS. TEST RECEIVER
XXX-X-X5678-X
Amount 2,922.50 THB
Fee 0.00 THB
Memo
Lunch
Ref. 202611211728ABC12";

    fn temp_db() -> (rusqlite::Connection, std::path::PathBuf) {
        let path = std::env::temp_dir().join(format!("moojot-cmd-{}.sqlite3", Uuid::new_v4()));
        (init_db(&path).expect("init db"), path)
    }

    fn cleanup(path: &std::path::Path) {
        let _ = std::fs::remove_file(path);
        for suffix in ["-wal", "-shm"] {
            let mut p = path.as_os_str().to_os_string();
            p.push(suffix);
            let _ = std::fs::remove_file(p);
        }
    }

    fn insert_slip_record(conn: &rusqlite::Connection, record_id: &str) {
        insert_slip_record_with(conn, record_id, SLIP_OCR);
    }

    fn insert_slip_record_with(conn: &rusqlite::Connection, record_id: &str, ocr: &str) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, source, parse_status,
                                  is_reviewed, created_at, updated_at)
             VALUES (?1, 'spending', 292250, 'THB', '2026-11-21', 'slip_auto', 'needs_review', 0, 'now', 'now')",
            params![record_id],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO slips (id, record_id, content_sha256, ocr_text, parsed_at)
             VALUES (?1, ?2, ?3, ?4, 'now')",
            params![
                Uuid::new_v4().to_string(),
                record_id,
                Uuid::new_v4().to_string(),
                ocr
            ],
        )
        .unwrap();
    }

    /// An old slip record with the date and creation time a re-parse orders sightings by.
    fn insert_slip_record_dated(
        conn: &rusqlite::Connection,
        record_id: &str,
        local_date: &str,
        created_at: &str,
        ocr: &str,
    ) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, source, parse_status,
                                  is_reviewed, created_at, updated_at)
             VALUES (?1, 'spending', 292250, 'THB', ?2, 'slip_auto', 'needs_review', 0, ?3, ?3)",
            params![record_id, local_date, created_at],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO slips (id, record_id, content_sha256, ocr_text, parsed_at)
             VALUES (?1, ?2, ?3, ?4, 'now')",
            params![
                Uuid::new_v4().to_string(),
                record_id,
                Uuid::new_v4().to_string(),
                ocr
            ],
        )
        .unwrap();
    }

    #[test]
    fn the_backup_carries_the_intake_receipt_secrets() {
        let (conn, path) = temp_db();
        let receipt = crate::intake::Receipt {
            id: "0123456789abcdefghijkl".into(),
            secret: "0123456789abcdefghijklmnopqrstuvwxyzABCDEFG".into(),
            kind: "donation".into(),
            expires_on: "2027-05-31".into(),
        };
        crate::intake::save_intake_receipt(&conn, &receipt, Some("rec-1"), true, "2026-12-03")
            .expect("save receipt");

        let payload = backup_payload(&conn).expect("backup");
        assert_eq!(payload["app"].as_str(), Some("MooJot"));
        assert_eq!(
            payload["intakeReceipts"][0]["secret"].as_str(),
            Some(receipt.secret.as_str())
        );
        assert_eq!(
            payload["intakeReceipts"][0]["recordId"].as_str(),
            Some("rec-1")
        );
        assert_eq!(
            payload["intakeReceipts"][0]["withImage"].as_bool(),
            Some(true)
        );
        cleanup(&path);
    }

    #[test]
    fn the_backup_keeps_a_hand_marked_record_out_of_budget() {
        let (conn, path) = temp_db();
        let saved = upsert_record(
            &conn,
            &RecordInput {
                id: None,
                kind: "spending".to_string(),
                amount_satang: 50_000,
                local_date: "2026-03-18".to_string(),
                local_time: None,
                account_id: Some("cash".to_string()),
                category_id: Some("cat_food".to_string()),
                payee_raw: Some("Test Cafe".to_string()),
                note: None,
                tag_ids: Vec::new(),
                recurring_frequency: None,
                pocket_id: None,
                to_account_id: None,
                to_pocket_id: None,
                to_holding_id: None,
                units: None,
                counts_as_income: true,
                out_of_budget: true,
                debts: None,
                payback: None,
                legs: None,
            },
        )
        .expect("save hand mark");

        let payload = backup_payload(&conn).expect("backup");
        let row = payload["records"]
            .as_array()
            .expect("records")
            .iter()
            .find(|row| row["id"].as_str() == Some(saved.id.as_str()))
            .expect("record in backup")
            .clone();
        assert_eq!(row["outOfBudget"], serde_json::json!(true));
        let restored: RecordItem = serde_json::from_value(row.clone()).expect("restore");
        assert!(restored.out_of_budget);

        // A backup written before the field existed reads as inside the budget.
        let mut old = row;
        old.as_object_mut()
            .expect("record object")
            .remove("outOfBudget");
        let old: RecordItem = serde_json::from_value(old).expect("old backup record");
        assert!(!old.out_of_budget);
        cleanup(&path);
    }

    #[test]
    fn reparse_keeps_user_edits_on_reviewed_slip_records() {
        let (conn, path) = temp_db();
        insert_slip_record(&conn, "rec-edited");
        insert_slip_record(&conn, "rec-untouched");

        // The user corrects the slip record in the record sheet.
        upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
                id: Some("rec-edited".into()),
                kind: "income".into(),
                amount_satang: 150_000,
                local_date: "2026-11-20".into(),
                local_time: Some("09:00".into()),
                account_id: Some("scb".into()),
                category_id: Some("cat_salary".into()),
                payee_raw: Some("Edited payee".into()),
                note: Some("my note".into()),
                tag_ids: Vec::new(),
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
        .unwrap();

        // Every later slip import runs this pass; a manual "re-parse" runs it with pruning.
        run_reparse_slips_inner(&conn, false).unwrap();
        run_reparse_slips_inner(&conn, true).unwrap();

        let edited = get_record_by_id(&conn, "rec-edited").unwrap().unwrap();
        assert_eq!(edited.kind, "income");
        assert_eq!(edited.amount_satang, 150_000);
        assert_eq!(edited.local_date, "2026-11-20");
        assert_eq!(edited.local_time.as_deref(), Some("09:00"));
        assert_eq!(edited.category_id.as_deref(), Some("cat_salary"));
        assert_eq!(edited.payee_raw.as_deref(), Some("Edited payee"));
        assert_eq!(edited.note.as_deref(), Some("my note"));
        assert_eq!(edited.parse_status, "ok");

        // Unreviewed slip records are still re-parsed.
        let untouched = get_record_by_id(&conn, "rec-untouched").unwrap().unwrap();
        assert_eq!(untouched.payee_raw.as_deref(), Some("MS. TEST RECEIVER"));
        assert_eq!(untouched.note.as_deref(), Some("Lunch"));
        assert_eq!(untouched.local_time.as_deref(), Some("17:28"));
        cleanup(&path);
    }

    #[test]
    fn reparse_skips_a_slip_record_with_parts() {
        let (conn, path) = temp_db();
        insert_slip_record(&conn, "rec-split");
        insert_slip_record(&conn, "rec-plain");
        conn.execute(
            "INSERT INTO record_legs (record_id, position, kind, category_id, label, amount_satang)
             VALUES ('rec-split', 0, 'category', 'cat_necessities', NULL, 40000)",
            [],
        )
        .unwrap();

        run_reparse_slips_inner(&conn, false).unwrap();

        let plain = get_record_by_id(&conn, "rec-plain").unwrap().unwrap();
        assert_eq!(plain.payee_raw.as_deref(), Some("MS. TEST RECEIVER"));
        let split = get_record_by_id(&conn, "rec-split").unwrap().unwrap();
        assert_eq!(split.payee_raw, None, "a split slip keeps what the person confirmed");
        assert_eq!(split.legs.len(), 1);
        cleanup(&path);
    }

    #[test]
    fn reparse_fills_a_missing_wallet_but_never_moves_a_filed_slip() {
        let (conn, path) = temp_db();
        // Synthetic MAKE slip: the parser now reads it as MAKE.
        let make_ocr = "\
PAYMENT COMPLETED
02 Dec 2026 18:57
make
by KBank
SOMCHAI K
xxx-x-x1234-x
GOODSHOP PHARMACY
xxx-x-xxxxxx9999-x
Amount
420.00 Baht
Fee
0.00 Baht
Transaction ID: 0463365a1b2c3d4eFGHi
Scan to verify";
        // Already filed in K PLUS before MAKE had its own wallet.
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, account_id,
                                  source, parse_status, is_reviewed, created_at, updated_at)
             VALUES ('rec-filed', 'spending', 42000, 'THB', '2026-12-02', 'kbank',
                     'slip_auto', 'ok', 0, 'now', 'now')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO slips (id, record_id, content_sha256, ocr_text, detected_bank, parsed_at)
             VALUES ('slip-filed', 'rec-filed', 'sha-filed', ?1, 'kbank', 'now')",
            params![make_ocr],
        )
        .unwrap();
        // A slip with no wallet yet still gets one from the re-parse.
        insert_slip_record_with(&conn, "rec-empty", make_ocr);

        run_reparse_slips_inner(&conn, false).unwrap();

        let filed = get_record_by_id(&conn, "rec-filed").unwrap().unwrap();
        assert_eq!(
            filed.account_id.as_deref(),
            Some("kbank"),
            "a re-parse never moves a slip out of its wallet"
        );
        let empty = get_record_by_id(&conn, "rec-empty").unwrap().unwrap();
        assert_eq!(empty.account_id.as_deref(), Some("make"));
        cleanup(&path);
    }

    #[test]
    fn reviewed_income_slip_does_not_teach_its_sender_as_an_owner() {
        let (conn, path) = temp_db();
        // Someone else paid the user; the user corrected the record to income.
        let incoming = SLIP_OCR
            .replace(
                "MR. TEST SENDER\nXXX-X-X1234-X",
                "MR. TEST FRIEND\nXXX-X-X1111-X",
            )
            .replace(
                "MS. TEST RECEIVER\nXXX-X-X5678-X",
                "MR. TEST SENDER\nXXX-X-X1234-X",
            );
        insert_slip_record_with(&conn, "rec-incoming", &incoming);
        upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
                id: Some("rec-incoming".into()),
                kind: "income".into(),
                amount_satang: 292_250,
                local_date: "2026-11-21".into(),
                local_time: Some("17:28".into()),
                account_id: None,
                category_id: None,
                payee_raw: Some("MR. TEST FRIEND".into()),
                note: None,
                tag_ids: Vec::new(),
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
        .unwrap();
        // Later the user pays that friend back.
        let outgoing = SLIP_OCR.replace(
            "MS. TEST RECEIVER\nXXX-X-X5678-X",
            "MR. TEST FRIEND\nXXX-X-X1111-X",
        );
        insert_slip_record_with(&conn, "rec-payback", &outgoing);

        run_reparse_slips_inner(&conn, false).unwrap();

        let payback = get_record_by_id(&conn, "rec-payback").unwrap().unwrap();
        assert_eq!(
            payback.kind, "spending",
            "paying a friend is not a transfer to yourself"
        );
        cleanup(&path);
    }

    /// A synthetic MAKE payment slip: the person paid a shop from their own MAKE account.
    fn make_slip(
        sender_last4: &str,
        receiver_name: &str,
        receiver_last4: &str,
        ref_id: &str,
    ) -> String {
        format!(
            "PAYMENT COMPLETED\nmake\n22 Nov 2026 12:47\nSOMCHAI K\nxxx-x-x{sender_last4}-x\n\
             {receiver_name}\nxxx-x-xxxxxx{receiver_last4}-x\nAmount\n48.00 Baht\nFee\n0.00 Baht\n\
             Transaction ID: {ref_id}\nScan to verify"
        )
    }

    /// A synthetic bank slip with two masked accounts. `header` decides the wallet.
    fn bank_slip(
        header: &str,
        sender_name: &str,
        sender_last4: &str,
        receiver_name: &str,
        receiver_last4: &str,
        ref_id: &str,
    ) -> String {
        format!(
            "{header}\nTransfer Successful\n21 Nov 26 17:28\nFrom\n{sender_name}\n\
             XXX-X-X{sender_last4}-X\nTo\n{receiver_name}\nXXX-X-X{receiver_last4}-X\n\
             Amount 2,922.50 THB\nFee 0.00 THB\nMemo\nLunch\nRef. {ref_id}"
        )
    }

    /// The person's configured names in these tests. A bank slip whose sender is this name is
    /// the person's own slip, and a K PLUS transfer to it is a self-transfer (ADR 0018).
    fn owner_names() -> Vec<String> {
        vec!["MR. SOMCHAI JAIDEE".to_string()]
    }

    /// The app's import path for an OCR-only slip: parse, then write through the same
    /// `store_imported_slip` the live scan calls.
    fn import_ocr_as(conn: &rusqlite::Connection, ocr: &str, sha: &str, owners: &[String]) -> bool {
        let parsed = parse_slip_text(ocr, None, owners, None);
        let kind = if parsed.is_self_transfer {
            "transfer"
        } else {
            "spending"
        };
        let direction = slip_direction(&parsed, None, ocr, owners);
        store_imported_slip(
            conn,
            &ImportedSlip {
                kind,
                amount_satang: parsed.amount_satang.unwrap_or(0),
                local_date: parsed.occurred_date.as_deref().unwrap_or("2026-11-21"),
                local_time: parsed.occurred_time.as_deref(),
                account_id: parsed.bank_id.as_deref(),
                category_id: None,
                payee_raw: parsed.receiver_name.as_deref(),
                note: None,
                parse_status: "ok",
                media_store_id: sha,
                content_sha256: sha,
                sending_bank: parsed.bank_id.as_deref(),
                trans_ref: parsed.trans_ref.as_deref(),
                qr_raw: None,
                ocr_text: ocr,
                image_path: None,
                album_name: None,
                detected_bank: parsed.bank_id.as_deref(),
                sender_acct_last4: parsed.sender_acct_last4.as_deref(),
                receiver_acct_last4: parsed.receiver_acct_last4.as_deref(),
                direction,
                own: SlipOwnHints::from_parsed(&parsed, owners),
            },
        )
        .expect("import slip")
    }

    fn import_ocr(conn: &rusqlite::Connection, ocr: &str, sha: &str) -> bool {
        import_ocr_as(conn, ocr, sha, &owner_names())
    }

    fn record_with_receiver_last4(conn: &rusqlite::Connection, last4: &str) -> RecordItem {
        let id: String = conn
            .query_row(
                "SELECT id FROM records WHERE receiver_acct_last4 = ?1
                 ORDER BY created_at DESC LIMIT 1",
                params![last4],
                |r| r.get(0),
            )
            .expect("record with receiver digits");
        get_record_by_id(conn, &id).unwrap().unwrap()
    }

    fn own_pocket(conn: &rusqlite::Connection, account_id: &str, last4: &str) -> Option<String> {
        conn.query_row(
            "SELECT pocket_id FROM own_bank_accounts WHERE account_id = ?1 AND last4 = ?2",
            params![account_id, last4],
            |r| r.get(0),
        )
        .unwrap()
    }

    #[test]
    fn an_own_account_seen_first_makes_a_later_transfer_land_in_its_wallet() {
        let (conn, path) = temp_db();
        // The person pays a shop from MAKE x2222; then a K PLUS transfer x1111 -> x2222.
        assert!(import_ocr(
            &conn,
            &make_slip("2222", "GOODSHOP PHARMACY", "9999", "0123456abcdeFGHij01"),
            "sha-order-a-make",
        ));
        assert_eq!(own_pocket(&conn, "make", "2222"), None);
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. Somchai J",
                "1111",
                "MR. SOMCHAI JAIDEE",
                "2222",
                "ORDERA0001"
            ),
            "sha-order-a-kplus",
        ));

        let record = record_with_receiver_last4(&conn, "2222");
        println!(
            "order A: kind={} account_id={:?} to_account_id={:?} to_pocket_id={:?}",
            record.kind, record.account_id, record.to_account_id, record.to_pocket_id
        );
        assert_eq!(record.kind, "transfer");
        assert_eq!(record.account_id.as_deref(), Some("kbank"));
        assert_eq!(record.to_account_id.as_deref(), Some("make"));
        assert_eq!(record.to_pocket_id, None);
        cleanup(&path);
    }

    #[test]
    fn a_later_own_account_backfills_an_earlier_transfer_destination() {
        let (conn, path) = temp_db();
        // The K PLUS transfer comes first: x2222 is not known yet, so it is a transfer to
        // outside. The MAKE slip then teaches x2222, and the earlier record is filled in.
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. Somchai J",
                "1111",
                "MR. SOMCHAI JAIDEE",
                "2222",
                "ORDERB0001"
            ),
            "sha-order-b-kplus",
        ));
        let before = record_with_receiver_last4(&conn, "2222");
        assert_eq!(before.kind, "transfer");
        assert_eq!(before.to_account_id, None);

        assert!(import_ocr(
            &conn,
            &make_slip("2222", "GOODSHOP PHARMACY", "9999", "0123456abcdeFGHij02"),
            "sha-order-b-make",
        ));
        let after = record_with_receiver_last4(&conn, "2222");
        println!(
            "order B: kind={} account_id={:?} to_account_id={:?} to_pocket_id={:?}",
            after.kind, after.account_id, after.to_account_id, after.to_pocket_id
        );
        assert_eq!(after.kind, "transfer");
        assert_eq!(after.to_account_id.as_deref(), Some("make"));
        assert_eq!(after.to_pocket_id, None);
        cleanup(&path);
    }

    #[test]
    fn a_second_sighting_creates_the_pocket_and_a_first_one_does_not() {
        let (conn, path) = temp_db();
        // x1111 is the wallet's first account and stays on Main.
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. SOMCHAI JAIDEE",
                "1111",
                "MS. SOMYING DEE",
                "5678",
                "POCKET0001"
            ),
            "sha-pocket-a1",
        ));
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. SOMCHAI JAIDEE",
                "1111",
                "MS. SOMYING DEE",
                "5678",
                "POCKET0002"
            ),
            "sha-pocket-a2",
        ));
        assert_eq!(own_pocket(&conn, "kbank", "1111"), None);
        assert_eq!(
            count(&conn, "SELECT COUNT(*) FROM pockets WHERE name = '•••1111'"),
            0
        );

        // A different account gets no pocket on its first sighting...
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. SOMCHAI JAIDEE",
                "3333",
                "MS. SOMYING DEE",
                "5678",
                "POCKET0003"
            ),
            "sha-pocket-b1",
        ));
        assert_eq!(own_pocket(&conn, "kbank", "3333"), None);
        assert_eq!(
            count(&conn, "SELECT COUNT(*) FROM pockets WHERE name = '•••3333'"),
            0
        );

        // ...and its own, named after the digits, on the second.
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. SOMCHAI JAIDEE",
                "3333",
                "MS. SOMYING DEE",
                "5678",
                "POCKET0004"
            ),
            "sha-pocket-b2",
        ));
        let pocket = own_pocket(&conn, "kbank", "3333").expect("pocket on the second sighting");
        assert_eq!(
            conn.query_row(
                "SELECT name FROM pockets WHERE id = ?1",
                params![pocket],
                |r| r.get::<_, String>(0)
            )
            .unwrap(),
            "•••3333"
        );
        assert_eq!(own_pocket(&conn, "kbank", "1111"), None);
        // The earlier x3333 record was still in Main and moved with the pocket.
        let b1: String = conn
            .query_row(
                "SELECT pocket_id FROM records WHERE receiver_acct_last4 = '5678'
                 AND sender_acct_last4 = '3333' AND local_time IS NOT NULL
                 ORDER BY created_at LIMIT 1",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(Some(b1), Some(pocket));
        cleanup(&path);
    }

    #[test]
    fn the_same_digits_at_two_wallets_are_ambiguous_and_set_no_destination() {
        let (conn, path) = temp_db();
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "SCB",
                "MR. SOMCHAI JAIDEE",
                "2222",
                "MS. SOMYING DEE",
                "5678",
                "AMBIG0001"
            ),
            "sha-ambiguous-scb",
        ));
        assert!(import_ocr(
            &conn,
            &make_slip("2222", "GOODSHOP PHARMACY", "9999", "0123456abcdeFGHij03"),
            "sha-ambiguous-make",
        ));
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. Somchai J",
                "1111",
                "MR. SOMCHAI JAIDEE",
                "2222",
                "AMBIG0002"
            ),
            "sha-ambiguous-kplus",
        ));
        let record = record_with_receiver_last4(&conn, "2222");
        println!(
            "ambiguous: kind={} account_id={:?} to_account_id={:?}",
            record.kind, record.account_id, record.to_account_id
        );
        assert_eq!(record.kind, "transfer");
        assert_eq!(record.to_account_id, None);
        cleanup(&path);
    }

    #[test]
    fn a_hand_edited_destination_teaches_the_next_slip() {
        let (conn, path) = temp_db();
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. Somchai J",
                "1111",
                "MR. SOMCHAI JAIDEE",
                "2222",
                "HAND00001"
            ),
            "sha-hand-1",
        ));
        let first = record_with_receiver_last4(&conn, "2222");
        assert_eq!(first.to_account_id, None);

        // The person opens the record and picks MAKE as the destination.
        let saved = upsert_record(
            &conn,
            &RecordInput {
                id: Some(first.id.clone()),
                kind: "transfer".into(),
                amount_satang: first.amount_satang,
                local_date: first.local_date.clone(),
                local_time: first.local_time.clone(),
                account_id: Some("kbank".into()),
                category_id: None,
                payee_raw: first.payee_raw.clone(),
                note: None,
                tag_ids: Vec::new(),
                recurring_frequency: None,
                pocket_id: None,
                to_account_id: Some("make".into()),
                to_pocket_id: None,
                to_holding_id: None,
                units: None,
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
                out_of_budget: false,
            },
        )
        .unwrap();
        assert_eq!(saved.to_account_id.as_deref(), Some("make"));
        assert_eq!(own_pocket(&conn, "make", "2222"), None);

        // The next slip with the same receiver digits lands in MAKE without a name clue.
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. SOMCHAI JAIDEE",
                "1111",
                "SOMEONE ELSE",
                "2222",
                "HAND00002"
            ),
            "sha-hand-2",
        ));
        let next = record_with_receiver_last4(&conn, "2222");
        assert_eq!(next.kind, "transfer");
        assert_eq!(next.to_account_id.as_deref(), Some("make"));
        cleanup(&path);
    }

    #[test]
    fn a_reparse_learns_from_slips_imported_before_the_table_existed() {
        let (conn, path) = temp_db();
        // Two old MAKE slips: their records predate the own-account columns and table.
        insert_slip_record_with(
            &conn,
            "rec-old-make-1",
            &make_slip("2222", "GOODSHOP PHARMACY", "9999", "0123456abcdeFGHij05"),
        );
        insert_slip_record_with(
            &conn,
            "rec-old-make-2",
            &make_slip("2222", "GOODSHOP PHARMACY", "9999", "0123456abcdeFGHij06"),
        );
        run_reparse_slips_inner(&conn, false).unwrap();
        let seen: i64 = conn
            .query_row(
                "SELECT seen_count FROM own_bank_accounts WHERE account_id = 'make' AND last4 = '2222'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(seen, 2);
        // A second re-parse sees the same two slips and must not inflate the count.
        run_reparse_slips_inner(&conn, false).unwrap();
        let seen_again: i64 = conn
            .query_row(
                "SELECT seen_count FROM own_bank_accounts WHERE account_id = 'make' AND last4 = '2222'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(seen_again, 2);
        cleanup(&path);
    }

    #[test]
    fn the_backup_carries_the_learned_own_accounts() {
        let (conn, path) = temp_db();
        assert!(import_ocr(
            &conn,
            &make_slip("2222", "GOODSHOP PHARMACY", "9999", "0123456abcdeFGHij04"),
            "sha-backup",
        ));
        let payload = backup_payload(&conn).expect("backup");
        assert_eq!(payload["app"].as_str(), Some("MooJot"));
        assert_eq!(
            payload["ownBankAccounts"][0]["accountId"].as_str(),
            Some("make")
        );
        assert_eq!(
            payload["ownBankAccounts"][0]["last4"].as_str(),
            Some("2222")
        );
        cleanup(&path);
    }

    #[test]
    fn a_slip_never_teaches_an_account_number_to_a_card() {
        let (conn, path) = temp_db();
        assert!(is_known_wallet(&conn, "kbank").unwrap());
        assert!(!is_known_wallet(&conn, "card_ktc").unwrap());
        wallet::teach_own_account(&conn, "card_ktc", "1234", None, "now").unwrap();
        let taught: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM own_bank_accounts WHERE account_id = 'card_ktc'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(taught, 0);
        cleanup(&path);
    }

    #[test]
    fn the_reparse_never_rewrites_a_transfer_into_a_card() {
        let (conn, path) = temp_db();
        insert_slip_record(&conn, "rec-bill");
        // ADR 0020 section 7, rule 2: the statement turned this unreviewed slip into a bill payment.
        conn.execute(
            "UPDATE records SET kind = 'transfer', account_id = 'kbank', to_account_id = 'card_ktc',
                 to_pocket_id = NULL, category_id = NULL
             WHERE id = 'rec-bill'",
            [],
        )
        .unwrap();
        run_reparse_slips_inner(&conn, false).unwrap();
        run_reparse_slips_inner(&conn, true).unwrap();
        let bill = get_record_by_id(&conn, "rec-bill").unwrap().unwrap();
        assert_eq!(bill.kind, "transfer");
        assert_eq!(bill.account_id.as_deref(), Some("kbank"));
        assert_eq!(bill.to_account_id.as_deref(), Some("card_ktc"));
        assert_eq!(bill.category_id, None);
        cleanup(&path);
    }

    #[test]
    fn the_backup_carries_adjusts_since_and_record_claims() {
        let (conn, path) = temp_db();
        insert_slip_record(&conn, "adj");
        insert_slip_record(&conn, "plain");
        conn.execute(
            "UPDATE records SET adjusts_since = '2026-11-01' WHERE id = 'adj'",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO record_claims (claim_key, record_id, amount_satang)
             VALUES ('stmt:abc', 'adj', 292250)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at, kept)
             VALUES ('anchor-kept', 'card_ktc', NULL, -1000000, '2026-11-20', 'now', 1)",
            [],
        )
        .unwrap();
        let payload = backup_payload(&conn).expect("backup");
        let records = payload["records"].as_array().expect("records");
        let adj = records.iter().find(|r| r["id"] == "adj").expect("adj record");
        assert_eq!(adj["adjustsSince"].as_str(), Some("2026-11-01"));
        let plain = records.iter().find(|r| r["id"] == "plain").expect("plain record");
        assert!(plain.get("adjustsSince").is_none());
        assert_eq!(payload["recordClaims"][0]["claimKey"].as_str(), Some("stmt:abc"));
        assert_eq!(payload["recordClaims"][0]["recordId"].as_str(), Some("adj"));
        assert_eq!(payload["recordClaims"][0]["amountSatang"].as_i64(), Some(292250));
        let anchors = payload["balanceAnchors"].as_array().expect("anchors");
        let kept = anchors.iter().find(|a| a["id"] == "anchor-kept").expect("kept anchor");
        assert_eq!(kept["kept"].as_bool(), Some(true));
        assert_eq!(kept["balanceSatang"].as_i64(), Some(-1_000_000));
        cleanup(&path);
    }

    #[test]
    fn a_filed_outside_transfer_is_never_rewritten_by_backfill() {
        let (conn, path) = temp_db();
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. Somchai J",
                "1111",
                "MR. SOMCHAI JAIDEE",
                "2222",
                "FILED0001"
            ),
            "sha-filed-1",
        ));
        let filed = record_with_receiver_last4(&conn, "2222");
        assert_eq!(filed.kind, "transfer");
        assert_eq!(filed.to_account_id, None);

        // The person files it as a transfer to outside by saving it from the record sheet.
        let saved = upsert_record(
            &conn,
            &RecordInput {
                id: Some(filed.id.clone()),
                kind: "transfer".into(),
                amount_satang: filed.amount_satang,
                local_date: filed.local_date.clone(),
                local_time: filed.local_time.clone(),
                account_id: filed.account_id.clone(),
                category_id: None,
                payee_raw: filed.payee_raw.clone(),
                note: Some("paid outside".into()),
                tag_ids: Vec::new(),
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
                out_of_budget: false,
            },
        )
        .unwrap();
        assert_eq!(saved.to_account_id, None);

        // A later MAKE slip teaches x2222. The filed record must keep its outside destination.
        assert!(import_ocr(
            &conn,
            &make_slip("2222", "GOODSHOP PHARMACY", "9999", "FILED0002"),
            "sha-filed-2",
        ));
        let after = get_record_by_id(&conn, &filed.id).unwrap().unwrap();
        assert_eq!(
            after.to_account_id, None,
            "a filed record keeps its destination"
        );
        assert_eq!(after.note.as_deref(), Some("paid outside"));
        cleanup(&path);
    }

    #[test]
    fn a_failed_pocket_creation_still_stores_the_slip() {
        let (conn, path) = temp_db();
        conn.execute_batch(
            "CREATE TRIGGER fail_pocket_insert BEFORE INSERT ON pockets
             BEGIN SELECT RAISE(ABORT, 'pocket insert failed'); END;",
        )
        .unwrap();
        // x9999 is the wallet's first account, so x2222 is the one that wants a pocket.
        assert!(import_ocr(
            &conn,
            &make_slip("9999", "GOODSHOP PHARMACY", "1111", "FAIL00001"),
            "sha-fail-1",
        ));
        assert!(import_ocr(
            &conn,
            &make_slip("2222", "GOODSHOP PHARMACY", "1112", "FAIL00002"),
            "sha-fail-2",
        ));
        // The second sighting tries to create the pocket and fails. The slip still imports.
        assert!(import_ocr(
            &conn,
            &make_slip("2222", "GOODSHOP PHARMACY", "1113", "FAIL00003"),
            "sha-fail-3",
        ));
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records WHERE sender_acct_last4 = '2222'"
            ),
            2
        );
        let (seen, pocket): (i64, Option<String>) = conn
            .query_row(
                "SELECT seen_count, pocket_id FROM own_bank_accounts
                 WHERE account_id = 'make' AND last4 = '2222'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(seen, 2, "the sighting is still counted");
        assert_eq!(pocket, None);
        cleanup(&path);
    }

    #[test]
    fn a_friends_transfer_teaches_nothing() {
        let (conn, path) = temp_db();
        // A friend's slip pays the person. The sender is not one of the person's names and
        // the slip is not a name self-transfer, so it says nothing about the person's own
        // accounts (ADR 0018).
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MS. SOMYING DEE",
                "5678",
                "MR. SOMCHAI JAIDEE",
                "2222",
                "FRIEND001"
            ),
            "sha-friend",
        ));
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM own_bank_accounts"), 0);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM records"), 1);
        cleanup(&path);
    }

    #[test]
    fn a_make_payment_teaches_its_sender() {
        let (conn, path) = temp_db();
        assert!(import_ocr(
            &conn,
            &make_slip("2222", "GOODSHOP PHARMACY", "9999", "TEACH0001"),
            "sha-teach-make",
        ));
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM own_bank_accounts WHERE account_id = 'make' AND last4 = '2222'"
            ),
            1
        );
        cleanup(&path);
    }

    #[test]
    fn a_name_self_transfer_teaches_its_sender() {
        let (conn, path) = temp_db();
        // No owner name is configured; the printed sender and receiver are the same person.
        assert!(import_ocr_as(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. SOMCHAI JAIDEE",
                "1111",
                "MR. SOMCHAI JAIDEE",
                "2222",
                "SELF00001"
            ),
            "sha-self-name",
            &[],
        ));
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM own_bank_accounts WHERE account_id = 'kbank' AND last4 = '1111'"
            ),
            1
        );
        cleanup(&path);
    }

    #[test]
    fn a_merchant_payment_whose_digits_match_an_own_account_stays_spending() {
        let (conn, path) = temp_db();
        // x2222 is already known as the person's MAKE account.
        assert!(import_ocr(
            &conn,
            &make_slip("2222", "GOODSHOP PHARMACY", "9999", "MERCH00001"),
            "sha-merchant-make",
        ));
        // A K SHOP payment whose receiver number happens to end in 2222 is still a purchase.
        let merchant = "\
Payment Completed
Fee:
7 Dec 26 1:33 PM
MR. Somchai K
KBank
XXX-X-X1111-x
K SHOP (NOODLE
HOUSE)
XXX-X-X2222-x
Amount:
523.00 Baht
0.00 Baht";
        assert!(import_ocr(&conn, merchant, "sha-merchant-kplus"));
        let record = record_with_receiver_last4(&conn, "2222");
        println!(
            "merchant: kind={} to_account_id={:?} receiver_last4={:?}",
            record.kind, record.to_account_id, record.receiver_acct_last4
        );
        assert_eq!(record.receiver_acct_last4.as_deref(), Some("2222"));
        assert_eq!(record.kind, "spending", "a merchant payment stays spending");
        assert_eq!(record.to_account_id, None);
        cleanup(&path);
    }

    #[test]
    fn editing_only_a_note_teaches_nothing() {
        let (conn, path) = temp_db();
        // Order B: the destination was learned from the digits, not chosen by the person.
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. Somchai J",
                "1111",
                "MR. SOMCHAI JAIDEE",
                "2222",
                "NOTE00001"
            ),
            "sha-note-kplus",
        ));
        assert!(import_ocr(
            &conn,
            &make_slip("2222", "GOODSHOP PHARMACY", "9999", "NOTE00002"),
            "sha-note-make",
        ));
        let record = record_with_receiver_last4(&conn, "2222");
        assert_eq!(record.to_account_id.as_deref(), Some("make"));
        let (seen, taught): (i64, i64) = conn
            .query_row(
                "SELECT seen_count, taught_by_hand FROM own_bank_accounts
                 WHERE account_id = 'make' AND last4 = '2222'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(taught, 0);

        // The person edits only the note; the sheet sends the same destination.
        upsert_record(
            &conn,
            &RecordInput {
                id: Some(record.id.clone()),
                kind: "transfer".into(),
                amount_satang: record.amount_satang,
                local_date: record.local_date.clone(),
                local_time: record.local_time.clone(),
                account_id: record.account_id.clone(),
                category_id: None,
                payee_raw: record.payee_raw.clone(),
                note: Some("lunch with the team".into()),
                tag_ids: Vec::new(),
                recurring_frequency: None,
                pocket_id: None,
                to_account_id: Some("make".into()),
                to_pocket_id: None,
                to_holding_id: None,
                units: None,
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
                out_of_budget: false,
            },
        )
        .unwrap();
        let (seen_after, taught_after): (i64, i64) = conn
            .query_row(
                "SELECT seen_count, taught_by_hand FROM own_bank_accounts
                 WHERE account_id = 'make' AND last4 = '2222'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(seen_after, seen, "a note edit is not a new sighting");
        assert_eq!(taught_after, 0, "a note edit does not teach the wallet");
        cleanup(&path);
    }

    #[test]
    fn changing_the_destination_to_a_pocket_replaces_the_row() {
        let (conn, path) = temp_db();
        // Order B: x2222 is known as MAKE's main account and fills the earlier transfer in.
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. Somchai J",
                "1111",
                "MR. SOMCHAI JAIDEE",
                "2222",
                "REPLACE001"
            ),
            "sha-replace-kplus",
        ));
        assert!(import_ocr(
            &conn,
            &make_slip("2222", "GOODSHOP PHARMACY", "9999", "REPLACE002"),
            "sha-replace-make",
        ));
        // A misread taught the same digits for another wallet; the hand choice must clear it.
        conn.execute(
            "INSERT INTO own_bank_accounts
                 (account_id, last4, pocket_id, seen_count, first_seen_at, taught_by_hand)
             VALUES ('scb', '2222', NULL, 1, '2026-11-01T00:00:00+07:00', 0)",
            [],
        )
        .unwrap();
        let record = record_with_receiver_last4(&conn, "2222");
        assert_eq!(record.to_account_id.as_deref(), Some("make"));
        let pocket = crate::wallet::create_pocket(&conn, "make", "Savings", None, None).unwrap();

        // The person moves the transfer from MAKE's main slot into its Savings pocket.
        let saved = upsert_record(
            &conn,
            &RecordInput {
                id: Some(record.id.clone()),
                kind: "transfer".into(),
                amount_satang: record.amount_satang,
                local_date: record.local_date.clone(),
                local_time: record.local_time.clone(),
                account_id: record.account_id.clone(),
                category_id: None,
                payee_raw: record.payee_raw.clone(),
                note: None,
                tag_ids: Vec::new(),
                recurring_frequency: None,
                pocket_id: None,
                to_account_id: Some("make".into()),
                to_pocket_id: Some(pocket.id.clone()),
                to_holding_id: None,
                units: None,
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
                out_of_budget: false,
            },
        )
        .unwrap();
        assert_eq!(saved.to_pocket_id.as_deref(), Some(pocket.id.as_str()));
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM own_bank_accounts WHERE last4 = '2222'"
            ),
            1,
            "the hand choice replaces every other row with the same digits"
        );
        let (pocket_id, taught): (Option<String>, i64) = conn
            .query_row(
                "SELECT pocket_id, taught_by_hand FROM own_bank_accounts
                 WHERE account_id = 'make' AND last4 = '2222'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(pocket_id.as_deref(), Some(pocket.id.as_str()));
        assert_eq!(taught, 1);

        // A later slip with the same digits lands in the pocket the person chose.
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. Somchai J",
                "1111",
                "MR. SOMCHAI JAIDEE",
                "2222",
                "REPLACE003"
            ),
            "sha-replace-next",
        ));
        let next = record_with_receiver_last4(&conn, "2222");
        assert_eq!(next.kind, "transfer");
        assert_eq!(next.to_account_id.as_deref(), Some("make"));
        assert_eq!(next.to_pocket_id.as_deref(), Some(pocket.id.as_str()));
        cleanup(&path);
    }

    #[test]
    fn a_reparse_learns_the_account_seen_first_as_the_main_slot() {
        let (conn, path) = temp_db();
        // The larger digits were seen first: a re-parse must learn in slip order, not digit
        // order, so x9999 stays on Main and x1111 gets the pocket.
        insert_slip_record_dated(
            &conn,
            "rec-9999-a",
            "2026-11-01",
            "2026-12-01T00:00:00+07:00",
            &bank_slip(
                "K PLUS",
                "MR. SOMCHAI JAIDEE",
                "9999",
                "MR. SOMCHAI JAIDEE",
                "5678",
                "MAIN00001",
            ),
        );
        insert_slip_record_dated(
            &conn,
            "rec-9999-b",
            "2026-11-02",
            "2026-12-01T00:00:01+07:00",
            &bank_slip(
                "K PLUS",
                "MR. SOMCHAI JAIDEE",
                "9999",
                "MR. SOMCHAI JAIDEE",
                "5678",
                "MAIN00002",
            ),
        );
        insert_slip_record_dated(
            &conn,
            "rec-1111-a",
            "2026-11-03",
            "2026-12-01T00:00:02+07:00",
            &bank_slip(
                "K PLUS",
                "MR. SOMCHAI JAIDEE",
                "1111",
                "MR. SOMCHAI JAIDEE",
                "5678",
                "MAIN00003",
            ),
        );
        insert_slip_record_dated(
            &conn,
            "rec-1111-b",
            "2026-11-04",
            "2026-12-01T00:00:03+07:00",
            &bank_slip(
                "K PLUS",
                "MR. SOMCHAI JAIDEE",
                "1111",
                "MR. SOMCHAI JAIDEE",
                "5678",
                "MAIN00004",
            ),
        );
        run_reparse_slips_inner(&conn, false).unwrap();
        assert_eq!(own_pocket(&conn, "kbank", "9999"), None);
        let pocket = own_pocket(&conn, "kbank", "1111").expect("the later account gets a pocket");
        assert_eq!(
            conn.query_row(
                "SELECT name FROM pockets WHERE id = ?1",
                params![pocket],
                |r| r.get::<_, String>(0)
            )
            .unwrap(),
            "•••1111"
        );
        cleanup(&path);
    }

    #[test]
    fn an_auto_pocket_does_not_enable_a_disabled_wallet() {
        let (conn, path) = temp_db();
        conn.execute("UPDATE accounts SET enabled = 0 WHERE id = 'kbank'", [])
            .unwrap();
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. SOMCHAI JAIDEE",
                "1111",
                "MS. SOMYING DEE",
                "5678",
                "DISABLED01"
            ),
            "sha-disabled-1",
        ));
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. SOMCHAI JAIDEE",
                "3333",
                "MS. SOMYING DEE",
                "5678",
                "DISABLED02"
            ),
            "sha-disabled-2",
        ));
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. SOMCHAI JAIDEE",
                "3333",
                "MS. SOMYING DEE",
                "5678",
                "DISABLED03"
            ),
            "sha-disabled-3",
        ));
        assert_eq!(own_pocket(&conn, "kbank", "3333"), None);
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM pockets WHERE account_id = 'kbank'"
            ),
            0,
            "a disabled wallet gets no pocket"
        );
        assert_eq!(
            count(&conn, "SELECT enabled FROM accounts WHERE id = 'kbank'"),
            0,
            "learning never enables a wallet"
        );

        // Once the person enables the wallet, the next sighting makes the pocket, with no
        // balance check so it shows Set balance instead of claiming 0.
        conn.execute("UPDATE accounts SET enabled = 1 WHERE id = 'kbank'", [])
            .unwrap();
        assert!(import_ocr(
            &conn,
            &bank_slip(
                "K PLUS",
                "MR. SOMCHAI JAIDEE",
                "3333",
                "MS. SOMYING DEE",
                "5678",
                "DISABLED04"
            ),
            "sha-disabled-4",
        ));
        let pocket = own_pocket(&conn, "kbank", "3333").expect("pocket after enabling");
        assert_eq!(
            conn.query_row(
                "SELECT COUNT(*) FROM balance_anchors WHERE pocket_id = ?1",
                params![pocket],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
            0,
            "an auto pocket starts with no balance check"
        );
        cleanup(&path);
    }

    /// A slip read by OCR only (no QR): the bank and reference come from the text.
    fn ocr_only_slip<'a>(media_id: &'a str, sha: &'a str) -> ImportedSlip<'a> {
        ImportedSlip {
            kind: "spending",
            amount_satang: 292_250,
            local_date: "2026-11-21",
            local_time: Some("17:28"),
            account_id: Some("kbank"),
            category_id: None,
            payee_raw: Some("MS. TEST RECEIVER"),
            note: Some("E-slip has no QR code (OCR fallback)"),
            parse_status: "needs_review",
            media_store_id: media_id,
            content_sha256: sha,
            sending_bank: Some("kbank"),
            trans_ref: Some("202611211728ABC12"),
            qr_raw: None,
            ocr_text: "synthetic slip text",
            image_path: None,
            album_name: None,
            detected_bank: Some("kbank"),
            sender_acct_last4: None,
            receiver_acct_last4: None,
            direction: SlipDirection::Outgoing,
            own: SlipOwnHints::default(),
        }
    }

    fn count(conn: &rusqlite::Connection, sql: &str) -> i64 {
        conn.query_row(sql, [], |r| r.get(0)).unwrap()
    }

    #[test]
    fn second_copy_of_a_slip_is_a_duplicate_not_an_orphan_record() {
        let (conn, path) = temp_db();
        // The same slip saved twice (e.g. a screenshot and the bank's saved image):
        // different image bytes, same bank + transaction reference.
        assert_eq!(
            store_imported_slip(&conn, &ocr_only_slip("media-1", "sha-1")),
            Ok(true)
        );
        assert_eq!(
            store_imported_slip(&conn, &ocr_only_slip("media-2", "sha-2")),
            Ok(false)
        );

        assert_eq!(count(&conn, "SELECT COUNT(*) FROM records"), 1);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM slips"), 1);
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records r WHERE NOT EXISTS (SELECT 1 FROM slips s WHERE s.record_id = r.id)"
            ),
            0
        );
        cleanup(&path);
    }

    #[test]
    fn failed_slip_insert_leaves_no_record_behind() {
        let (conn, path) = temp_db();
        assert_eq!(
            store_imported_slip(&conn, &ocr_only_slip("media-1", "sha-1")),
            Ok(true)
        );
        // Same image hash, different reference: the slips row violates its UNIQUE hash.
        let mut again = ocr_only_slip("media-2", "sha-1");
        again.trans_ref = Some("OTHERREF");
        assert!(store_imported_slip(&conn, &again).is_err());

        assert_eq!(count(&conn, "SELECT COUNT(*) FROM records"), 1);
        cleanup(&path);
    }

    fn save_amount_record(
        conn: &rusqlite::Connection,
        amount_satang: i64,
        local_date: &str,
        note: &str,
    ) -> RecordItem {
        upsert_record(
            conn,
            &RecordInput {
                id: None,
                kind: "spending".to_string(),
                amount_satang,
                local_date: local_date.to_string(),
                local_time: None,
                account_id: Some("cash".to_string()),
                category_id: None,
                payee_raw: None,
                note: Some(note.to_string()),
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
                legs: None,
            },
        )
        .expect("save record")
    }

    #[test]
    fn search_finds_amounts_as_well_as_text() {
        let (conn, path) = temp_db();
        let older = save_amount_record(&conn, 53_900, "2026-03-01", "coffee");
        let newer = save_amount_record(&conn, 153_950, "2026-03-02", "coffee");
        let small = save_amount_record(&conn, 4_000, "2026-03-03", "coffee");

        let ids = |query: &str| -> Vec<String> {
            search_records_in_db(&conn, query)
                .expect("search")
                .into_iter()
                .map(|record| record.id)
                .collect()
        };

        // "539" is part of both 539.00 and 1,539.50, newest first.
        assert_eq!(ids("539"), vec![newer.id.clone(), older.id.clone()]);
        // A decimal narrows it to the amount it starts with.
        assert_eq!(ids("539.5"), vec![newer.id.clone()]);
        assert_eq!(ids("40"), vec![small.id.clone()]);
        // The text search still runs, by note.
        assert_eq!(ids("coffee").len(), 3);
        // One bare digit is not an amount query, and no note here has one.
        assert!(ids("5").is_empty());
        assert!(ids("").is_empty());
        cleanup(&path);
    }

    #[test]
    fn an_amount_query_ignores_a_currency_word_and_a_trailing_dot() {
        assert_eq!(
            amount_pattern("1,234.50 baht").as_deref(),
            Some("%1234.50%")
        );
        assert_eq!(amount_pattern(" ฿89 ").as_deref(), Some("%89%"));
        assert_eq!(amount_pattern("12.").as_deref(), Some("%12%"));
        assert_eq!(amount_pattern("5"), None);
        assert_eq!(amount_pattern("12.345"), None);
        assert_eq!(amount_pattern(""), None);
        assert_eq!(amount_pattern("๑๒"), None);

        // The suffix strip stops at the first currency word it meets.
        assert!(is_amount_query("539"));
        assert!(!is_amount_query("539.5.5"));
        assert!(!is_amount_query(".5"));
    }

    fn parsed_slip(
        receiver: Option<&str>,
        receiver_last4: Option<&str>,
    ) -> crate::slip_parser::ParsedSlipData {
        crate::slip_parser::ParsedSlipData {
            amount_satang: Some(1_000),
            fee_satang: None,
            occurred_date: None,
            occurred_time: None,
            sender_name: None,
            receiver_name: receiver.map(str::to_string),
            sender_acct_last4: None,
            receiver_acct_last4: receiver_last4.map(str::to_string),
            memo: None,
            bank_id: Some("kbank".to_string()),
            trans_ref: None,
            is_self_transfer: false,
            is_named_self_transfer: false,
            is_merchant_qr: false,
            is_bill_payment: false,
            is_non_slip: false,
            has_thai_script: false,
            confidence: 1.0,
            needs_thai_ocr: false,
            is_top_up: false,
        }
    }

    #[test]
    fn a_slip_arrives_only_when_the_words_and_the_receiver_both_say_so() {
        let owner = vec!["Test Receiver".to_string()];
        assert!(slip_says_money_in("You received 100.00 THB"));
        assert!(slip_says_money_in("เงินเข้า 100.00"));
        assert!(!slip_says_money_in("Transfer Successful"));

        let parsed = parsed_slip(Some("MS. TEST RECEIVER"), Some("5678"));
        // No arrival wording: outgoing, whatever the receiver says.
        assert_eq!(
            slip_direction(&parsed, None, "Transfer Successful", &owner),
            SlipDirection::Outgoing
        );
        // Arrival wording, but the receiver is somebody else.
        let other = parsed_slip(Some("MR. SOMEONE ELSE"), Some("5678"));
        assert_eq!(
            slip_direction(&other, None, "You received", &owner),
            SlipDirection::Outgoing
        );

        // The owner received it, but a QR names the sender's bank and not the wallet.
        let qr = crate::slip_parser::ParsedQr {
            kind: crate::slip_parser::QrKind::TrueMoneySlip,
            sending_bank: None,
            trans_ref: "REF".to_string(),
            qr_date_ymd: None,
            crc_valid: true,
        };
        assert_eq!(
            slip_direction(&parsed, Some(&qr), "You received", &owner),
            SlipDirection::Unknown
        );
        // No receiver digits: the wallet cannot be named either.
        let no_digits = parsed_slip(Some("MS. TEST RECEIVER"), None);
        assert_eq!(
            slip_direction(&no_digits, None, "You received", &owner),
            SlipDirection::Unknown
        );
        // The owner's name, arrival wording and receiver digits make an arrival.
        assert_eq!(
            slip_direction(&parsed, None, "You received", &owner),
            SlipDirection::Incoming
        );
    }

    type Row = (String, Option<String>, Option<String>, i64);

    const KTC_HEADER: &str = "Krungthai Card\nKTC CREDIT CARD\n";

    /// A synthetic K PLUS transfer that pays `receiver`. The sender is not the person, so the
    /// slip teaches nothing and a second slip never opens a pocket.
    fn card_bill_slip(receiver: &str, amount: &str, day: u32, ref_id: &str) -> String {
        format!(
            "K PLUS\nTransfer Successful\n{day:02} Nov 26 17:28\nFrom\nMR. TEST SENDER\n\
             XXX-X-X1234-X\nTo\n{receiver}\nXXX-X-X5678-X\nAmount {amount} THB\nFee 0.00 THB\n\
             Memo\nCard bill\nRef. {ref_id}"
        )
    }

    fn row(kind: &str, from: Option<&str>, to: Option<&str>, amount: i64) -> Row {
        (
            kind.to_string(),
            from.map(str::to_string),
            to.map(str::to_string),
            amount,
        )
    }

    fn bill_records(conn: &rusqlite::Connection) -> Vec<Row> {
        let mut stmt = conn
            .prepare(
                "SELECT kind, account_id, to_account_id, amount_satang FROM records
                 ORDER BY created_at, id",
            )
            .unwrap();
        stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, i64>(3)?,
            ))
        })
        .unwrap()
        .map(Result::unwrap)
        .collect()
    }

    fn balance_of(conn: &rusqlite::Connection, account_id: &str) -> Option<i64> {
        wallet::slot_balance(conn, account_id, None)
            .unwrap()
            .balance_satang
    }

    fn enable_card(conn: &rusqlite::Connection, card: &str) {
        conn.execute(
            "UPDATE accounts SET enabled = 1 WHERE id = ?1",
            params![card],
        )
        .unwrap();
    }

    fn anchor_on(conn: &rusqlite::Connection, account_id: &str, balance: i64, local_date: &str) {
        conn.execute(
            "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
             VALUES (?1, ?2, NULL, ?3, ?4, ?5)",
            params![
                Uuid::new_v4().to_string(),
                account_id,
                balance,
                local_date,
                format!("{local_date}T10:00:00+07:00")
            ],
        )
        .unwrap();
    }

    /// A balance check's transfer adjustment between two wallets, as `reconcile_balance` writes it.
    fn transfer_check(
        conn: &rusqlite::Connection,
        id: &str,
        amount: i64,
        local_date: &str,
        since: &str,
        from: &str,
        created_at: &str,
    ) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, account_id, to_account_id,
                                  note, source, parse_status, is_reviewed, created_at, updated_at,
                                  adjusts_since)
             VALUES (?1, 'transfer', ?2, ?3, ?4, 'card_ktc', 'Balance adjustment', 'manual', 'ok', 1,
                     ?5, ?5, ?6)",
            params![id, amount, local_date, from, created_at, since],
        )
        .unwrap();
    }

    /// An unreviewed payment placeholder a statement wrote: a payment into KTC with no bank yet.
    fn placeholder(conn: &rusqlite::Connection, id: &str, amount: i64, local_date: &str) {
        statement_payment(conn, id, None, amount, local_date, true);
    }

    /// A payment line a statement wrote on KTC. With `bank` it is completed, otherwise it is
    /// unreviewed, and the check that finds it (ADR 0020 section 6) moves no bank.
    fn statement_payment(
        conn: &rusqlite::Connection,
        id: &str,
        bank: Option<&str>,
        amount: i64,
        local_date: &str,
        unreviewed: bool,
    ) {
        let reviewed = i64::from(!unreviewed);
        let parse = if unreviewed { "needs_review" } else { "ok" };
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, account_id, to_account_id,
                                  note, source, parse_status, is_reviewed, created_at, updated_at)
             VALUES (?1, 'transfer', ?2, ?3, ?4, 'card_ktc', ?5, 'pdf_statement', ?6, ?7,
                     ?8, ?8)",
            params![
                id,
                amount,
                local_date,
                bank,
                format!("stmt:{id}"),
                parse,
                reviewed,
                format!("{local_date}T10:00:00+07:00")
            ],
        )
        .unwrap();
    }

    fn debt_on(conn: &rusqlite::Connection, record_id: &str) {
        conn.execute(
            "INSERT INTO people (id, name, created_at) VALUES ('ann', 'Ann', '2026-10-01T10:00:00+07:00')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO debts (id, record_id, person_id, kind, amount_satang, created_at)
             VALUES ('debt', ?1, 'ann', 'lent', 1000, '2026-10-01T10:00:00+07:00')",
            params![record_id],
        )
        .unwrap();
    }

    fn slip_points_at(conn: &rusqlite::Connection, sha: &str) -> String {
        conn.query_row(
            "SELECT record_id FROM slips WHERE content_sha256 = ?1",
            params![sha],
            |r| r.get(0),
        )
        .unwrap()
    }

    /// Every `slip:` claim as (record, amount), in record order.
    fn slip_claim_rows(conn: &rusqlite::Connection) -> Vec<(String, i64)> {
        let mut stmt = conn
            .prepare(
                "SELECT record_id, amount_satang FROM record_claims
                 WHERE claim_key LIKE 'slip:%' ORDER BY record_id",
            )
            .unwrap();
        stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .map(Result::unwrap)
            .collect()
    }

    #[test]
    fn a_card_bill_slip_to_an_enabled_card_is_a_transfer() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(
            bill_records(&conn),
            vec![row("transfer", Some("kbank"), Some("card_ktc"), 500_000)]
        );
        assert_eq!(balance_of(&conn, "card_ktc"), Some(-500_000));
        assert_eq!(balance_of(&conn, "kbank"), Some(500_000));
        cleanup(&path);
    }

    #[test]
    fn a_card_bill_slip_to_a_disabled_card_stays_spending() {
        let (conn, path) = temp_db();
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(
            bill_records(&conn),
            vec![row("spending", Some("kbank"), None, 500_000)]
        );
        assert_eq!(balance_of(&conn, "kbank"), Some(500_000));
        cleanup(&path);
    }

    #[test]
    fn a_generic_credit_card_payee_stays_spending() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        assert!(import_ocr(
            &conn,
            &card_bill_slip("บัตรเครดิต", "5,000.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(
            bill_records(&conn),
            vec![row("spending", Some("kbank"), None, 500_000)]
        );
        cleanup(&path);
    }

    #[test]
    fn an_incoming_slip_is_never_a_card_bill() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        let slip = ImportedSlip {
            direction: SlipDirection::Incoming,
            payee_raw: Some("KTC PAYMENT"),
            amount_satang: 500_000,
            ..ocr_only_slip("media-in", "sha-in")
        };
        store_imported_slip(&conn, &slip).unwrap();
        assert_eq!(
            bill_records(&conn),
            vec![row("spending", Some("kbank"), None, 500_000)]
        );
        cleanup(&path);
    }

    #[test]
    fn a_card_bill_slip_replaces_an_unreviewed_placeholder() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        placeholder(&conn, "ph", 500_000, "2026-11-20");
        assert_eq!(balance_of(&conn, "card_ktc"), Some(-500_000));
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(
            bill_records(&conn),
            vec![row("transfer", Some("kbank"), Some("card_ktc"), 500_000)]
        );
        assert_eq!(balance_of(&conn, "card_ktc"), Some(-500_000));
        assert_eq!(balance_of(&conn, "kbank"), Some(500_000));
        cleanup(&path);
    }

    #[test]
    fn a_card_bill_slip_is_recorded_against_a_completed_placeholder_from_its_bank() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        statement_payment(&conn, "ph", Some("kbank"), 500_000, "2026-11-20", false);
        assert_eq!(balance_of(&conn, "kbank"), Some(500_000));
        assert_eq!(balance_of(&conn, "card_ktc"), Some(-500_000));
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(
            bill_records(&conn),
            vec![row("transfer", Some("kbank"), Some("card_ktc"), 500_000)]
        );
        assert_eq!(slip_points_at(&conn, "sha-1"), "ph");
        assert_eq!(balance_of(&conn, "kbank"), Some(500_000));
        assert_eq!(balance_of(&conn, "card_ktc"), Some(-500_000));
        cleanup(&path);
    }

    #[test]
    fn a_card_bill_slip_keeps_a_completed_placeholder_from_another_bank() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        statement_payment(&conn, "ph", Some("scb"), 500_000, "2026-11-20", false);
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(
            bill_records(&conn),
            vec![
                row("transfer", Some("scb"), Some("card_ktc"), 500_000),
                row("transfer", Some("kbank"), Some("card_ktc"), 500_000),
            ]
        );
        assert_ne!(slip_points_at(&conn, "sha-1"), "ph");
        assert_eq!(balance_of(&conn, "kbank"), Some(500_000));
        assert_eq!(balance_of(&conn, "card_ktc"), Some(0));
        cleanup(&path);
    }

    #[test]
    fn a_second_card_bill_slip_never_reuses_a_placeholder_a_slip_already_claimed() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        statement_payment(&conn, "ph", Some("kbank"), 500_000, "2026-11-20", false);
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(slip_points_at(&conn, "sha-1"), "ph");
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 22, "R2"),
            "sha-2"
        ));
        assert_eq!(
            bill_records(&conn),
            vec![
                row("transfer", Some("kbank"), Some("card_ktc"), 500_000),
                row("transfer", Some("kbank"), Some("card_ktc"), 500_000),
            ]
        );
        assert_ne!(slip_points_at(&conn, "sha-2"), "ph");
        assert_eq!(balance_of(&conn, "kbank"), Some(0));
        assert_eq!(balance_of(&conn, "card_ktc"), Some(0));
        cleanup(&path);
    }

    #[test]
    fn a_card_bill_slip_is_recorded_against_a_covering_transfer_check_adjustment() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        transfer_check(
            &conn,
            "adj",
            500_000,
            "2026-11-25",
            "2026-11-01",
            "kbank",
            "2026-11-25T10:00:00+07:00",
        );
        let kbank_before = balance_of(&conn, "kbank");
        let card_before = balance_of(&conn, "card_ktc");
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(
            bill_records(&conn),
            vec![row("transfer", Some("kbank"), Some("card_ktc"), 500_000)]
        );
        assert_eq!(slip_claim_rows(&conn), vec![("adj".to_string(), 500_000)]);
        assert_eq!(slip_points_at(&conn, "sha-1"), "adj");
        assert_eq!(balance_of(&conn, "kbank"), kbank_before);
        assert_eq!(balance_of(&conn, "card_ktc"), card_before);
        cleanup(&path);
    }

    #[test]
    fn a_card_bill_slip_and_its_statement_line_both_land_on_one_adjustment() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        transfer_check(
            &conn,
            "adj",
            500_000,
            "2026-11-25",
            "2026-11-01",
            "kbank",
            "2026-11-25T10:00:00+07:00",
        );
        let statement = format!("{KTC_HEADER}18/11/26 PAYMENT 5,000.00 CR\n");
        crate::statement::import_statement_text(&conn, &statement).unwrap();
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(
            bill_records(&conn),
            vec![row("transfer", Some("kbank"), Some("card_ktc"), 500_000)]
        );
        let claims: i64 = count(
            &conn,
            "SELECT COUNT(*) FROM record_claims WHERE record_id = 'adj'",
        );
        assert_eq!(claims, 2);
        assert_eq!(
            count(
                &conn,
                "SELECT SUM(amount_satang) FROM record_claims WHERE record_id = 'adj'"
            ),
            1_000_000
        );
        assert_eq!(balance_of(&conn, "kbank"), Some(500_000));
        assert_eq!(balance_of(&conn, "card_ktc"), Some(-500_000));
        cleanup(&path);
    }

    #[test]
    fn a_card_bill_slip_replaces_the_placeholder_left_for_the_rest_of_a_spread_line() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        transfer_check(
            &conn,
            "adj",
            500_000,
            "2026-11-25",
            "2026-11-01",
            "kbank",
            "2026-11-25T10:00:00+07:00",
        );
        let statement = format!("{KTC_HEADER}18/11/26 PAYMENT 6,000.00 CR\n");
        crate::statement::import_statement_text(&conn, &statement).unwrap();
        assert_eq!(
            bill_records(&conn).len(),
            2,
            "the adjustment and the 1,000 placeholder left by the payment line"
        );
        let card_before = balance_of(&conn, "card_ktc");
        assert_eq!(card_before, Some(-400_000));
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "6,000.00", 19, "R1"),
            "sha-1"
        ));
        assert_eq!(
            bill_records(&conn),
            vec![
                row("transfer", Some("kbank"), Some("card_ktc"), 500_000),
                row("transfer", Some("kbank"), Some("card_ktc"), 100_000),
            ]
        );
        assert_eq!(balance_of(&conn, "card_ktc"), card_before);
        assert_eq!(balance_of(&conn, "kbank"), Some(400_000));
        cleanup(&path);
    }

    #[test]
    fn a_card_bill_slip_is_spread_over_two_same_day_transfer_adjustments() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        transfer_check(
            &conn,
            "adj-1",
            500_000,
            "2026-11-25",
            "2026-11-01",
            "kbank",
            "2026-11-25T10:00:00+07:00",
        );
        transfer_check(
            &conn,
            "adj-2",
            100_000,
            "2026-11-25",
            "2026-11-01",
            "kbank",
            "2026-11-25T10:01:00+07:00",
        );
        let kbank_before = balance_of(&conn, "kbank");
        let card_before = balance_of(&conn, "card_ktc");
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "6,000.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(bill_records(&conn).len(), 2, "no record is written");
        assert_eq!(
            slip_claim_rows(&conn),
            vec![
                ("adj-1".to_string(), 500_000),
                ("adj-2".to_string(), 100_000)
            ]
        );
        assert_eq!(balance_of(&conn, "kbank"), kbank_before);
        assert_eq!(balance_of(&conn, "card_ktc"), card_before);
        cleanup(&path);
    }

    #[test]
    fn a_card_bill_slip_replacing_a_placeholder_the_card_already_counted_keeps_the_card_balance() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        placeholder(&conn, "ph", 500_000, "2026-11-10");
        // The card's check on the 12th found it owing 7,000: the placeholder is inside that check.
        anchor_on(&conn, "card_ktc", -700_000, "2026-11-12");
        assert_eq!(balance_of(&conn, "card_ktc"), Some(-700_000));
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 15, "R1"),
            "sha-1"
        ));
        assert_eq!(
            bill_records(&conn),
            vec![row("transfer", Some("kbank"), Some("card_ktc"), 500_000)]
        );
        assert_eq!(balance_of(&conn, "card_ktc"), Some(-700_000));
        assert_eq!(balance_of(&conn, "kbank"), Some(500_000));
        cleanup(&path);
    }

    #[test]
    fn a_card_bill_slip_never_deletes_a_placeholder_with_a_debt() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        placeholder(&conn, "ph", 500_000, "2026-11-20");
        debt_on(&conn, "ph");
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(
            bill_records(&conn),
            vec![
                row("transfer", None, Some("card_ktc"), 500_000),
                row("transfer", Some("kbank"), Some("card_ktc"), 500_000),
            ]
        );
        assert_eq!(
            count(&conn, "SELECT COUNT(*) FROM debts WHERE record_id = 'ph'"),
            1
        );
        assert_eq!(balance_of(&conn, "card_ktc"), Some(0));
        cleanup(&path);
    }

    #[test]
    fn the_reparse_keeps_a_card_bill_slip_transfer() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 21, "R1"),
            "sha-1"
        ));
        run_reparse_slips_inner(&conn, false).unwrap();
        run_reparse_slips_inner(&conn, true).unwrap();
        assert_eq!(
            bill_records(&conn),
            vec![row("transfer", Some("kbank"), Some("card_ktc"), 500_000)]
        );
        cleanup(&path);
    }

    #[test]
    fn a_card_bill_slip_is_written_as_a_transfer_with_no_category() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        let slip = ImportedSlip {
            amount_satang: 500_000,
            payee_raw: Some("KTC PAYMENT"),
            category_id: Some("cat_food"),
            ..ocr_only_slip("media-bill", "sha-bill")
        };
        store_imported_slip(&conn, &slip).unwrap();
        assert_eq!(
            bill_records(&conn),
            vec![row("transfer", Some("kbank"), Some("card_ktc"), 500_000)]
        );
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records WHERE to_account_id = 'card_ktc' AND category_id IS NULL"
            ),
            1
        );
        cleanup(&path);
    }

    #[test]
    fn a_transfer_check_gives_one_slip_claim_and_the_second_slip_is_its_own_transfer() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        transfer_check(
            &conn,
            "adj",
            500_000,
            "2026-11-25",
            "2026-11-01",
            "kbank",
            "2026-11-25T10:00:00+07:00",
        );
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 21, "R1"),
            "sha-1"
        ));
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 22, "R2"),
            "sha-2"
        ));
        assert_eq!(slip_claim_rows(&conn), vec![("adj".to_string(), 500_000)]);
        assert_eq!(
            bill_records(&conn),
            vec![
                row("transfer", Some("kbank"), Some("card_ktc"), 500_000),
                row("transfer", Some("kbank"), Some("card_ktc"), 500_000),
            ]
        );
        assert_eq!(slip_points_at(&conn, "sha-1"), "adj");
        assert_ne!(slip_points_at(&conn, "sha-2"), "adj");
        cleanup(&path);
    }

    #[test]
    fn a_deleted_transfer_frees_the_check_room_its_slip_claimed() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        transfer_check(
            &conn,
            "adj",
            500_000,
            "2026-11-25",
            "2026-11-01",
            "kbank",
            "2026-11-25T10:00:00+07:00",
        );
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "6,000.00", 21, "R1"),
            "sha-1"
        ));
        let kbank_after_first = balance_of(&conn, "kbank");
        let transfer_id: String = conn
            .query_row("SELECT id FROM records WHERE id <> 'adj'", [], |r| r.get(0))
            .unwrap();
        conn.execute("DELETE FROM records WHERE id = ?1", params![transfer_id])
            .unwrap();
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM slips"), 0);
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "6,000.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(
            bill_records(&conn),
            vec![
                row("transfer", Some("kbank"), Some("card_ktc"), 500_000),
                row("transfer", Some("kbank"), Some("card_ktc"), 100_000),
            ]
        );
        assert_eq!(balance_of(&conn, "kbank"), kbank_after_first);
        cleanup(&path);
    }

    #[test]
    fn a_partial_slip_over_two_same_day_adjustments_claims_the_oldest_created_first() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        transfer_check(
            &conn,
            "z-first",
            500_000,
            "2026-11-25",
            "2026-11-01",
            "kbank",
            "2026-11-25T10:00:00+07:00",
        );
        transfer_check(
            &conn,
            "a-second",
            100_000,
            "2026-11-25",
            "2026-11-01",
            "kbank",
            "2026-11-25T10:01:00+07:00",
        );
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,500.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(
            slip_claim_rows(&conn),
            vec![
                ("a-second".to_string(), 50_000),
                ("z-first".to_string(), 500_000)
            ]
        );
        assert_eq!(slip_points_at(&conn, "sha-1"), "z-first");
        assert_eq!(bill_records(&conn).len(), 2, "no record is written");
        cleanup(&path);
    }

    #[test]
    fn a_debt_linked_transfer_check_is_passed_over_and_the_slip_writes_its_own_transfer() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        transfer_check(
            &conn,
            "adj",
            500_000,
            "2026-11-25",
            "2026-11-01",
            "kbank",
            "2026-11-25T10:00:00+07:00",
        );
        debt_on(&conn, "adj");
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(slip_claim_rows(&conn), Vec::new());
        assert_eq!(
            bill_records(&conn),
            vec![
                row("transfer", Some("kbank"), Some("card_ktc"), 500_000),
                row("transfer", Some("kbank"), Some("card_ktc"), 500_000),
            ]
        );
        assert_ne!(slip_points_at(&conn, "sha-1"), "adj");
        cleanup(&path);
    }

    #[test]
    fn a_transfer_check_dated_six_days_before_the_slip_is_not_claimed() {
        let (conn, path) = temp_db();
        enable_card(&conn, "card_ktc");
        anchor_on(&conn, "kbank", 1_000_000, "2026-11-01");
        anchor_on(&conn, "card_ktc", -1_000_000, "2026-11-01");
        transfer_check(
            &conn,
            "adj",
            500_000,
            "2026-11-15",
            "2026-11-01",
            "kbank",
            "2026-11-15T10:00:00+07:00",
        );
        assert!(import_ocr(
            &conn,
            &card_bill_slip("KTC PAYMENT", "5,000.00", 21, "R1"),
            "sha-1"
        ));
        assert_eq!(slip_claim_rows(&conn), Vec::new());
        assert_eq!(
            bill_records(&conn),
            vec![
                row("transfer", Some("kbank"), Some("card_ktc"), 500_000),
                row("transfer", Some("kbank"), Some("card_ktc"), 500_000),
            ]
        );
        cleanup(&path);
    }

    #[test]
    fn an_expense_app_list_screenshot_is_skipped_by_the_gate() {
        // Rows and a total, no date, no QR. The total passes the amount and confidence checks,
        // so the missing date is what skips it.
        let list = "อาหาร 120\nเดินทาง 350\nค่าเช่า 15,000\nรวม 48,250.75";
        let parsed = parse_slip_text(list, None, &[], None);
        assert_eq!(parsed.amount_satang, Some(4_825_075));
        assert!(parsed.confidence >= 0.35);
        assert_eq!(parsed.occurred_date, None);
        assert!(is_skipped_non_slip(&parsed, None));
    }

    #[test]
    fn a_slip_with_a_date_and_an_amount_is_not_skipped_for_want_of_a_qr() {
        let slip = "SCB\nTransfer Successful\n21 Nov 2026 17:28\nAmount 523.00 THB\nFee 0.00";
        let parsed = parse_slip_text(slip, None, &[], None);
        assert!(parsed.occurred_date.is_some());
        assert!(parsed.amount_satang.is_some());
        assert!(!is_skipped_non_slip(&parsed, None));
    }

    #[test]
    fn a_slip_with_no_date_but_a_reference_and_accounts_is_not_skipped() {
        // The phone cannot read a Thai date, so a slip whose QR did not decode can lose its
        // date. Its reference and masked accounts still mark it as a slip.
        let slip = "SCB\nTransfer successful\nXXX-X-X1234-X\nXXX-X-X5678-X\nAmount 500.00 THB\nRef No: 2026ABC123456";
        let parsed = parse_slip_text(slip, None, &[], None);
        assert_eq!(parsed.occurred_date, None);
        assert!(parsed.trans_ref.is_some() || parsed.sender_acct_last4.is_some());
        assert!(!is_skipped_non_slip(&parsed, None));
    }

    #[test]
    fn a_dateless_slip_is_kept_by_a_reference_alone_or_by_accounts_alone() {
        let reference_only = parse_slip_text(
            "SCB\nTransfer successful\nAmount 500.00 THB\nRef No: 2026ABC123456",
            None,
            &[],
            None,
        );
        assert_eq!(reference_only.occurred_date, None);
        assert!(reference_only.trans_ref.is_some());
        assert!(reference_only.sender_acct_last4.is_none() && reference_only.receiver_acct_last4.is_none());
        assert!(!is_skipped_non_slip(&reference_only, None));

        let accounts_only = parse_slip_text(
            "SCB\nTransfer successful\nXXX-X-X1234-X\nXXX-X-X5678-X\nAmount 500.00 THB",
            None,
            &[],
            None,
        );
        assert_eq!(accounts_only.occurred_date, None);
        assert!(accounts_only.trans_ref.is_none());
        assert!(accounts_only.sender_acct_last4.is_some() || accounts_only.receiver_acct_last4.is_some());
        assert!(!is_skipped_non_slip(&accounts_only, None));
    }
}
