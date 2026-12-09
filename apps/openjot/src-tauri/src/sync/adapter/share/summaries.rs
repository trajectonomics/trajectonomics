//! The summary spaces of the sync adapter (ADR 0010, decisions 6 and 8; `docs/sync-adapter.md`, "Summary spaces"): the month
//! summaries this app writes (Duty 3 of a run, [`month_summary_duty`]), switching the summary types a space shares on and off
//! (`set_summaries`), and the summary spaces this account reads (`shared_spaces`, from local state only).
//!
//! A month summary is computed from the local ledger for the last twelve months, with the same totals the app shows: income
//! that counts as income, and spending less each record's non-budget part (`record_non_budget`, the view the budget reads).
//! The record's id is its month, so a month holds one currency: the one with the most records that month.

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::Mutex;

use chrono::Local;
use rusqlite::{Connection, params};
use serde::Serialize;

use super::*;
use crate::sync::adapter::commands::{run_inside, run_sync};
use crate::sync::adapter::driver::Stop;
use crate::sync::adapter::relay::RelayPort;
use crate::sync::adapter::{Session, SummaryWrite, now_ms};
use crate::sync::core::jcs::{JsonObject, JsonValue};
use crate::sync::core::ledger::{is_known_currency, minor_digits_of};
use crate::sync::core::log_rules::Role;
use crate::sync::core::log_state::member_of;
use crate::sync::core::merge::RecordState;
use crate::sync::core::order::compare_utf8;
use crate::sync::core::share_fields::is_month;
use crate::sync::core::share_name::{is_share_name, normalize_share_name};
use crate::sync::core::share_records::validate_share_record;
use crate::sync::core::share_summary::{MONTH_SUMMARY, PLAN_SUMMARY, SUMMARY_TYPES};
use crate::sync::engine::EngineState;
use crate::sync::engine::share::ShareRecord;

/// The months a month summary covers: the month of the run and the eleven before it (ADR 0010, decision 8).
const SUMMARY_MONTHS: u32 = 12;

/// A month holds at most this many categories, the largest first (ADR 0010, decision 6).
const MAX_CATEGORIES: usize = 50;

/// The record type and id of a summary space's kind and summaries (`sync.space`).
const SPACE_RECORD: &str = "sync.space";
const SPACE_ID: &str = "space";

const BAD_SUMMARY: &str = "bad-summary";
const NOT_SUMMARY_SPACE: &str = "not-summary-space";
const NOT_ALLOWED: &str = "not-allowed";

/// The warning a run raises when its month summaries cannot be computed or written. Nothing is deleted on that path.
const SUMMARY_INCOMPLETE: &str = "summary-incomplete";

fn stop(code: &str) -> Stop {
    Stop::Problem(code.to_string())
}

/// The month this phone's clock reads, as `YYYY-MM`: a record's `local_date` is the local date it was entered on.
pub fn current_month() -> String {
    Local::now().format("%Y-%m").to_string()
}

/// The month `back` months before `month` (`YYYY-MM`), or `None` when `month` is not a month.
fn month_back(month: &str, back: u32) -> Option<String> {
    if !is_month(month) {
        return None;
    }
    let year: i64 = month[0..4].parse().ok()?;
    let number: i64 = month[5..7].parse().ok()?;
    let index = year * 12 + (number - 1) - i64::from(back);
    Some(format!(
        "{:04}-{:02}",
        index.div_euclid(12),
        index.rem_euclid(12) + 1
    ))
}

/// An amount in minor units as a share record holds it: the whole part, a point and the currency's minor digits, so
/// `1234.56` in THB and `1234` in JPY. `None` for a currency with no minor-unit count.
fn amount_text(minor: i64, currency: &str) -> Option<String> {
    let digits = minor_digits_of(currency)?;
    let magnitude = minor.unsigned_abs();
    let scale = 10u64.pow(digits);
    let whole = magnitude / scale;
    let body = if digits == 0 {
        whole.to_string()
    } else {
        format!(
            "{whole}.{fraction:0width$}",
            fraction = magnitude % scale,
            width = digits as usize
        )
    };
    Some(if minor < 0 { format!("-{body}") } else { body })
}

/// A category's name as a share record holds it, or `None` when the name rule refuses it (after NFC and trimming).
fn share_name_of(text: &str) -> Option<String> {
    let name = normalize_share_name(text);
    is_share_name(&name).then_some(name)
}

/// One month's totals in one currency: the records they come from, and income and spending in minor units.
#[derive(Clone, Copy, Default)]
struct Totals {
    records: i64,
    income: i64,
    spending: i64,
}

/// The totals of each month and currency from `first` to `last` (both `YYYY-MM`). Income is what counts as income
/// (`counts_as_income`), and each record gives its amount less its non-budget part, as the app's budget totals do.
fn month_totals(
    conn: &Connection,
    first: &str,
    last: &str,
) -> Result<BTreeMap<(String, String), Totals>, &'static str> {
    let mut statement = conn
        .prepare(
            "SELECT substr(r.local_date, 1, 7), r.currency, r.kind, COUNT(*),
                    COALESCE(SUM(r.amount_satang - COALESCE(nb.non_budget_satang, 0)), 0)
             FROM records r
             LEFT JOIN record_non_budget nb ON nb.record_id = r.id
             WHERE (r.kind = 'spending' OR (r.kind = 'income' AND r.counts_as_income = 1))
               AND substr(r.local_date, 1, 7) BETWEEN ?1 AND ?2
             GROUP BY 1, 2, 3",
        )
        .map_err(|_| STORE_FAILED)?;
    let rows = statement
        .query_map(params![first, last], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, i64>(4)?,
            ))
        })
        .map_err(|_| STORE_FAILED)?;
    let mut totals: BTreeMap<(String, String), Totals> = BTreeMap::new();
    for row in rows {
        let (month, currency, kind, records, minor) = row.map_err(|_| STORE_FAILED)?;
        let total = totals.entry((month, currency)).or_default();
        total.records += records;
        match kind.as_str() {
            "income" => total.income += minor,
            "spending" => total.spending += minor,
            _ => {}
        }
    }
    Ok(totals)
}

/// Each spending category's total per month and currency from `first` to `last`, by the category's share name: the
/// English name, else the Thai one. A spending split across categories counts each part, as the app's category totals do
/// (`record_category_parts`). A category whose name no share record can hold is left out of the list, never of the totals.
fn month_categories(
    conn: &Connection,
    first: &str,
    last: &str,
) -> Result<BTreeMap<(String, String), BTreeMap<String, i64>>, &'static str> {
    let mut statement = conn
        .prepare(
            "SELECT substr(r.local_date, 1, 7), r.currency, c.name_en, c.name_th,
                    COALESCE(SUM(CASE WHEN p.is_split = 0 THEN r.amount_satang - COALESCE(nb.non_budget_satang, 0)
                                      WHEN COALESCE(nb.non_budget_satang, 0) = 0 THEN p.amount_satang
                                      ELSE 0 END), 0)
             FROM record_category_parts p
             JOIN records r ON r.id = p.record_id
             LEFT JOIN record_non_budget nb ON nb.record_id = r.id
             JOIN categories c ON c.id = p.category_id
             WHERE r.kind = 'spending' AND substr(r.local_date, 1, 7) BETWEEN ?1 AND ?2
             GROUP BY 1, 2, p.category_id",
        )
        .map_err(|_| STORE_FAILED)?;
    let rows = statement
        .query_map(params![first, last], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, i64>(4)?,
            ))
        })
        .map_err(|_| STORE_FAILED)?;
    let mut categories: BTreeMap<(String, String), BTreeMap<String, i64>> = BTreeMap::new();
    for row in rows {
        let (month, currency, name_en, name_th, minor) = row.map_err(|_| STORE_FAILED)?;
        let Some(name) = share_name_of(&name_en).or_else(|| share_name_of(&name_th)) else {
            continue;
        };
        *categories
            .entry((month, currency))
            .or_default()
            .entry(name)
            .or_insert(0) += minor;
    }
    Ok(categories)
}

/// The currency each month is summarised in: the one with the most records that month, ties going to the code that sorts
/// first. A currency this build does not know is never chosen.
fn chosen_currencies(totals: &BTreeMap<(String, String), Totals>) -> Vec<(String, String)> {
    let mut chosen: BTreeMap<String, (i64, String)> = BTreeMap::new();
    for ((month, currency), total) in totals {
        if !is_known_currency(currency) {
            continue;
        }
        let kept = chosen
            .get(month)
            .is_some_and(|(records, _)| *records >= total.records);
        if !kept {
            chosen.insert(month.clone(), (total.records, currency.clone()));
        }
    }
    chosen
        .into_iter()
        .map(|(month, (_, currency))| (month, currency))
        .collect()
}

/// One month summary's values: the month, its currency, income, spending and the categories with a non-zero total, the
/// largest first and then by name in UTF-8 order, at most [`MAX_CATEGORIES`] (ADR 0010, decision 6).
fn month_values(
    month: &str,
    currency: &str,
    total: Totals,
    categories: Option<&BTreeMap<String, i64>>,
) -> Result<JsonObject, &'static str> {
    let amount = |minor: i64| amount_text(minor, currency).ok_or(BAD_RECORD);
    let mut ranked: Vec<(&String, i64)> = categories
        .into_iter()
        .flatten()
        .map(|(name, minor)| (name, *minor))
        .filter(|(_, minor)| *minor != 0)
        .collect();
    ranked.sort_by(|left, right| {
        right
            .1
            .cmp(&left.1)
            .then_with(|| compare_utf8(left.0, right.0))
    });
    ranked.truncate(MAX_CATEGORIES);
    let mut pairs = Vec::with_capacity(ranked.len());
    for (name, minor) in ranked {
        pairs.push(JsonValue::Array(vec![
            JsonValue::Str(name.clone()),
            JsonValue::Str(amount(minor)?),
        ]));
    }
    Ok(vec![
        ("month".to_string(), JsonValue::Str(month.to_string())),
        ("currency".to_string(), JsonValue::Str(currency.to_string())),
        ("income".to_string(), JsonValue::Str(amount(total.income)?)),
        (
            "spending".to_string(),
            JsonValue::Str(amount(total.spending)?),
        ),
        ("categories".to_string(), JsonValue::Array(pairs)),
    ])
}

/// The `openjot.month-summary` records of the local ledger for the twelve months that end with `as_of` (`YYYY-MM`): each
/// month's id and its values, every one of which passes `validate_share_record` (ADR 0010, decisions 6 and 8). A month with no
/// income or spending gives no record. A failed query or an invalid summary is the error, and no summary is returned.
pub fn build_month_summaries(
    conn: &Connection,
    as_of: &str,
) -> Result<Vec<(String, JsonObject)>, &'static str> {
    let first = month_back(as_of, SUMMARY_MONTHS - 1).ok_or(BAD_RECORD)?;
    let totals = month_totals(conn, &first, as_of)?;
    let categories = month_categories(conn, &first, as_of)?;
    let mut summaries = Vec::new();
    for (month, currency) in chosen_currencies(&totals) {
        let total = totals[&(month.clone(), currency.clone())];
        let values = month_values(
            &month,
            &currency,
            total,
            categories.get(&(month.clone(), currency.clone())),
        )?;
        validate_share_record(MONTH_SUMMARY, &month, &JsonValue::Object(values.clone()))
            .map_err(|_| BAD_RECORD)?;
        summaries.push((month, values));
    }
    Ok(summaries)
}

/// The summary types a space's `sync.space` names as switched on, in the record's order (none when it names none).
fn enabled_summaries(state: &EngineState) -> Vec<String> {
    let Some(record) = state.record(SPACE_RECORD, SPACE_ID) else {
        return Vec::new();
    };
    if is_deleted_record(record) {
        return Vec::new();
    }
    match record.fields.get("summaries") {
        Some((JsonValue::Array(items), _)) => items
            .iter()
            .filter_map(|item| match item {
                JsonValue::Str(text) => Some(text.clone()),
                _ => None,
            })
            .collect(),
        _ => Vec::new(),
    }
}

/// True when the space's live `sync.space` record says it is a summary space.
fn is_summary_space(state: &EngineState) -> bool {
    state
        .record(SPACE_RECORD, SPACE_ID)
        .and_then(|record| record_text(record, "kind"))
        == Some("summary")
}

/// True when the space's owner is `account_id`.
fn is_owner(state: &EngineState, account_id: &str) -> bool {
    member_of(&state.log_state, account_id).is_some_and(|member| member.role == Role::Owner)
}

/// The live record's values, without its `deleted` field: what a share record's validation reads.
fn values_of(record: &RecordState) -> JsonObject {
    record
        .fields
        .iter()
        .filter(|(name, _)| name.as_str() != "deleted")
        .map(|(name, (value, _))| (name.clone(), value.clone()))
        .collect()
}

/// True when a live record already holds exactly these values, so Duty 3 leaves it alone.
fn holds(record: &RecordState, values: &JsonObject) -> bool {
    let stored = record
        .fields
        .keys()
        .filter(|name| name.as_str() != "deleted")
        .count();
    stored == values.len()
        && values.iter().all(|(name, value)| {
            record
                .fields
                .get(name)
                .is_some_and(|(held, _)| held == value)
        })
}

/// What Duty 3 writes and tombstones in one space: the month records that differ from the ledger's summaries, and the ids of
/// the live month records the ledger no longer has. An error when a summary is not a valid share record.
fn duty_plan(
    state: &EngineState,
    built: &[(String, JsonObject)],
) -> Result<(Vec<ShareRecord>, Vec<String>), &'static str> {
    let mut write = Vec::new();
    for (month, values) in built {
        let current = state
            .record(MONTH_SUMMARY, month)
            .filter(|record| !is_deleted_record(record));
        if current.is_some_and(|record| holds(record, values)) {
            continue;
        }
        write.push(
            ShareRecord::new(MONTH_SUMMARY, month, values.clone()).map_err(|error| error.code)?,
        );
    }
    let stale = state
        .records
        .iter()
        .filter(|record| record.record_type == MONTH_SUMMARY && !is_deleted_record(record))
        .filter(|record| !built.iter().any(|(month, _)| *month == record.id))
        .map(|record| record.id.clone())
        .collect();
    Ok((write, stale))
}

/// A duty's write failure: the store failing stops the run, and anything else is the warning, with nothing more written.
fn duty_failure(session: &mut Session, code: &str) -> Result<(), Stop> {
    if code == STORE_FAILED {
        return Err(stop(code));
    }
    session.warn(SUMMARY_INCOMPLETE);
    Ok(())
}

/// Duty 3, the month summaries (E2c-5; ADR 0010, decision 8), after the re-signs in a run. In a summary space this account
/// owns, with `openjot.month-summary` switched on, the records for the last twelve months are brought up to date with the
/// local ledger: a month whose record is missing or different is written, and a live month record the ledger no longer has
/// (no records that month, or a month older than the twelve) is tombstoned. The records are dirty, so the pass's push phase
/// sends them. When the summaries cannot be computed the run warns `summary-incomplete` and deletes nothing. The writes are
/// reported as the run's `summaries`, one entry per space that changed.
pub fn month_summary_duty(
    db: &Mutex<Connection>,
    session: &mut Session,
    space_id: &str,
) -> Result<(), Stop> {
    let due = session.space(space_id).is_some_and(|synced| {
        !synced.state.deleted
            && is_summary_space(&synced.state)
            && enabled_summaries(&synced.state)
                .iter()
                .any(|kind| kind == MONTH_SUMMARY)
            && is_owner(&synced.state, &session.account_id)
    });
    if !due {
        return Ok(());
    }
    let built = {
        let conn = db.lock().map_err(|_| stop(STORE_FAILED))?;
        build_month_summaries(&conn, &current_month())
    };
    let Ok(built) = built else {
        session.warn(SUMMARY_INCOMPLETE);
        return Ok(());
    };
    let planned = match session.space(space_id) {
        Some(synced) => duty_plan(&synced.state, &built),
        None => return Ok(()),
    };
    let Ok((write, stale)) = planned else {
        session.warn(SUMMARY_INCOMPLETE);
        return Ok(());
    };
    let written = write.len();
    if !write.is_empty()
        && let Err(code) = write_share_records(db, session, space_id, &write, now_ms())
    {
        return duty_failure(session, code);
    }
    let mut deleted = 0;
    for id in &stale {
        match delete_share_record(db, session, space_id, MONTH_SUMMARY, id, now_ms()) {
            Ok(()) => deleted += 1,
            Err(code) => {
                duty_failure(session, code)?;
                break;
            }
        }
    }
    if written + deleted > 0 {
        session.report.summaries.push(SummaryWrite {
            space_id: space_id.to_string(),
            written,
            deleted,
        });
    }
    Ok(())
}

/// What setting the switched-on summary types answers (`sync_summaries`): the space, the types it now shares in their
/// canonical order, and how many live records of a switched-off type were tombstoned.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SummariesReply {
    pub space_id: String,
    pub summaries: Vec<String>,
    pub deleted: usize,
}

/// The summary types a request names, in their canonical order and each once (`BAD_SUMMARY` for any other name).
fn canonical_summaries(named: &[String]) -> Result<Vec<&'static str>, &'static str> {
    if named
        .iter()
        .any(|name| !SUMMARY_TYPES.contains(&name.as_str()))
    {
        return Err(BAD_SUMMARY);
    }
    let mut wanted = Vec::new();
    for kind in SUMMARY_TYPES {
        if named.iter().any(|name| name == kind) {
            wanted.push(kind);
        }
    }
    Ok(wanted)
}

/// The preflight of a change to a space's summary types, from the stored state: the space is held and live, it is a summary
/// space, and this account owns it (ADR 0010, decision 8: the owner's apps write the summaries).
fn summary_preflight(session: &Session, space_id: &str) -> Result<(), &'static str> {
    let space = session.space(space_id).ok_or(SPACE_UNKNOWN)?;
    if space.state.deleted {
        return Err(SPACE_UNKNOWN);
    }
    if !is_summary_space(&space.state) {
        return Err(NOT_SUMMARY_SPACE);
    }
    if !is_owner(&space.state, &session.account_id) {
        return Err(NOT_ALLOWED);
    }
    Ok(())
}

/// Switches the summary types a summary space shares on and off (`sync_summaries`, ADR 0010, decision 6): the types must be
/// known (`bad-summary`), and the preflight runs from the stored state, then one sync. The space's `sync.space` record takes
/// the new list when it differs, and every live record of a type that is switched off is tombstoned. One more sync then pushes
/// the change and runs Duty 3, which writes the month summaries of a type that is switched on; only a lost state fails it.
pub async fn set_summaries<R: RelayPort>(
    db: &Mutex<Connection>,
    copies: Option<&Path>,
    session: &mut Session,
    relay: &R,
    space_id: &str,
    summaries: Vec<String>,
) -> Result<SummariesReply, &'static str> {
    let wanted = canonical_summaries(&summaries)?;
    summary_preflight(session, space_id)?;
    run_inside(db, copies, session, relay).await?;
    summary_preflight(session, space_id)?;
    let (name, current) = {
        let state = &session.space(space_id).ok_or(SPACE_UNKNOWN)?.state;
        let name = state
            .record(SPACE_RECORD, SPACE_ID)
            .and_then(|record| record_text(record, "name"))
            .map(str::to_string)
            .ok_or(BAD_RECORD)?;
        (name, enabled_summaries(state))
    };
    let requested: Vec<String> = wanted.iter().map(|kind| kind.to_string()).collect();
    if current != requested {
        let record = ShareRecord::new(
            SPACE_RECORD,
            SPACE_ID,
            vec![
                ("kind".to_string(), JsonValue::Str("summary".to_string())),
                ("name".to_string(), JsonValue::Str(name)),
                (
                    "summaries".to_string(),
                    JsonValue::Array(
                        requested
                            .iter()
                            .map(|kind| JsonValue::Str(kind.clone()))
                            .collect(),
                    ),
                ),
            ],
        )
        .map_err(|error| error.code)?;
        write_share_records(db, session, space_id, &[record], now_ms())?;
    }
    let mut deleted = 0;
    for kind in SUMMARY_TYPES {
        if wanted.contains(&kind) {
            continue;
        }
        let ids: Vec<String> = session
            .space(space_id)
            .map(|synced| {
                synced
                    .state
                    .records
                    .iter()
                    .filter(|record| record.record_type == kind && !is_deleted_record(record))
                    .map(|record| record.id.clone())
                    .collect()
            })
            .unwrap_or_default();
        for id in ids {
            delete_share_record(db, session, space_id, kind, &id, now_ms())?;
            deleted += 1;
        }
    }
    // The second run's problem does not fail the command (the change stands); a lost run does.
    let outcome = run_sync(db, copies, session, relay).await;
    if outcome.lost {
        return Err(STORE_FAILED);
    }
    Ok(SummariesReply {
        space_id: space_id.to_string(),
        summaries: requested,
        deleted,
    })
}

/// The owner of a shared summary space, as the shared view shows it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SharedOwner {
    pub account_id: String,
    pub name: Option<String>,
}

/// One category of a shared month: its name and its total, as text in the month's currency.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct SharedCategory {
    pub name: String,
    pub amount: String,
}

/// One shared month: its totals in its currency and its categories, largest first.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SharedMonth {
    pub month: String,
    pub currency: String,
    pub income: String,
    pub spending: String,
    pub categories: Vec<SharedCategory>,
}

/// A shared plan: the net worth an OpenRetire plan summary gives as of a day.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SharedPlan {
    pub as_of: String,
    pub currency: String,
    pub net_worth: String,
    pub stop_work: Option<String>,
    pub safety_net_months: Option<String>,
}

/// One summary space this account reads (`sync_shared`): its name, owner and this account's role, the plan and the months
/// the space shares, and how many of its live summary records are not valid. Its months are newest first.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SharedSpaceView {
    pub space_id: String,
    pub name: String,
    pub owner: SharedOwner,
    pub role: String,
    pub plan: Option<SharedPlan>,
    pub months: Vec<SharedMonth>,
    pub invalid: usize,
}

/// The text of a field of a validated record's values.
fn text_of_field(values: &JsonObject, key: &str) -> Option<String> {
    values
        .iter()
        .find(|(name, _)| name == key)
        .and_then(|(_, value)| match value {
            JsonValue::Str(text) => Some(text.clone()),
            _ => None,
        })
}

/// The `[name, amount]` pairs of a validated month's categories.
fn categories_of(values: &JsonObject) -> Vec<SharedCategory> {
    let Some(JsonValue::Array(items)) = values
        .iter()
        .find(|(name, _)| name == "categories")
        .map(|(_, value)| value)
    else {
        return Vec::new();
    };
    items
        .iter()
        .filter_map(|item| match item {
            JsonValue::Array(pair) => match pair.as_slice() {
                [JsonValue::Str(name), JsonValue::Str(amount)] => Some(SharedCategory {
                    name: name.clone(),
                    amount: amount.clone(),
                }),
                _ => None,
            },
            _ => None,
        })
        .collect()
}

/// The owner's card name and this account's role, for a space this account reads (`None` for a space it owns or is not in).
fn shared_view(session: &Session, space_id: &str) -> Option<SharedSpaceView> {
    let state = &session.space(space_id)?.state;
    if !is_summary_space(state) {
        return None;
    }
    let me = member_of(&state.log_state, &session.account_id)?;
    if me.role == Role::Owner {
        return None;
    }
    let owner = state
        .log_state
        .members
        .iter()
        .find(|member| member.role == Role::Owner)?;
    let owner_name = state
        .record("sync.card", &owner.account_id)
        .and_then(|record| record_text(record, "name"))
        .map(str::to_string);
    let name = state
        .record(SPACE_RECORD, SPACE_ID)
        .and_then(|record| record_text(record, "name"))?
        .to_string();
    let enabled = enabled_summaries(state);
    let mut invalid = 0;
    let mut plan = None;
    let mut months = Vec::new();
    for record in &state.records {
        if is_deleted_record(record)
            || (record.record_type != MONTH_SUMMARY && record.record_type != PLAN_SUMMARY)
        {
            continue;
        }
        let values = values_of(record);
        if validate_share_record(
            &record.record_type,
            &record.id,
            &JsonValue::Object(values.clone()),
        )
        .is_err()
        {
            invalid += 1;
            continue;
        }
        if record.record_type == MONTH_SUMMARY && enabled.iter().any(|kind| kind == MONTH_SUMMARY) {
            months.push(SharedMonth {
                month: record.id.clone(),
                currency: text_of_field(&values, "currency").unwrap_or_default(),
                income: text_of_field(&values, "income").unwrap_or_default(),
                spending: text_of_field(&values, "spending").unwrap_or_default(),
                categories: categories_of(&values),
            });
        }
        if record.record_type == PLAN_SUMMARY && enabled.iter().any(|kind| kind == PLAN_SUMMARY) {
            plan = Some(SharedPlan {
                as_of: text_of_field(&values, "as_of").unwrap_or_default(),
                currency: text_of_field(&values, "currency").unwrap_or_default(),
                net_worth: text_of_field(&values, "net_worth").unwrap_or_default(),
                stop_work: text_of_field(&values, "stop_work"),
                safety_net_months: text_of_field(&values, "safety_net_months"),
            });
        }
    }
    months.sort_by(|left, right| right.month.cmp(&left.month));
    Some(SharedSpaceView {
        space_id: space_id.to_string(),
        name,
        owner: SharedOwner {
            account_id: owner.account_id.clone(),
            name: owner_name,
        },
        role: me.role.as_str().to_string(),
        plan,
        months,
        invalid,
    })
}

/// The summary spaces this account reads: each space it syncs whose `sync.space` says it is a summary space and whose
/// account is a member that is not the owner. It reads local state only, with no relay call (`sync_shared`).
pub fn shared_spaces(session: &Session) -> Vec<SharedSpaceView> {
    session
        .spaces_to_sync()
        .iter()
        .filter_map(|space_id| shared_view(session, space_id))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A scratch folder for one test's database, removed when the test ends.
    struct Scratch(std::path::PathBuf);

    impl Scratch {
        fn new() -> Self {
            Scratch(std::env::temp_dir().join(format!(
                "openjot-summaries-{}",
                uuid::Uuid::new_v4().simple()
            )))
        }
    }

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    /// The app's database with its schema, and the test's own accounts and categories (the app's ids are never these).
    fn ledger(scratch: &Scratch) -> Connection {
        let conn =
            crate::db::init_db(&scratch.0.join("moojot.sqlite3")).expect("the database opens");
        conn.execute_batch(
            "INSERT INTO accounts (id, name_en, name_th, kind, bank_code, color, uses_shared_album, enabled)
               VALUES ('acct_sum', 'Summary bank', 'ธนาคาร', 'bank', '999', '#111111', 0, 1);
             INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
               VALUES ('cat_sum_food', 'Food', 'อาหาร', 'spending', 'x', '#222222', 0, 1, 0),
                      ('cat_sum_bus', 'Bus', 'รถเมล์', 'spending', 'x', '#333333', 0, 2, 0);",
        )
        .expect("the test rows insert");
        conn
    }

    /// One record of the test's ledger: its id, kind, amount in minor units, currency, date and category.
    fn add(
        conn: &Connection,
        id: &str,
        kind: &str,
        minor: i64,
        currency: &str,
        date: &str,
        category: Option<&str>,
    ) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, account_id, category_id,
                                  source, parse_status, is_reviewed, category_confirmed, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 'acct_sum', ?6, 'manual', 'ok', 1, 1, ?5, ?5)",
            params![id, kind, minor, currency, date, category],
        )
        .expect("the record inserts");
    }

    fn month_of<'a>(built: &'a [(String, JsonObject)], month: &str) -> Option<&'a JsonObject> {
        built
            .iter()
            .find(|(id, _)| id == month)
            .map(|(_, values)| values)
    }

    fn text(values: &JsonObject, key: &str) -> String {
        text_of_field(values, key).expect("the field is text")
    }

    #[test]
    fn a_month_totals_its_income_spending_and_categories_and_validates() {
        let scratch = Scratch::new();
        let conn = ledger(&scratch);
        add(&conn, "in-1", "income", 10_000, "THB", "2026-11-03", None);
        add(&conn, "in-2", "income", 5_050, "THB", "2026-11-20", None);
        add(
            &conn,
            "sp-1",
            "spending",
            98_765,
            "THB",
            "2026-11-05",
            Some("cat_sum_food"),
        );
        add(&conn, "sp-2", "spending", 1_000, "THB", "2026-11-06", None);
        // A transfer is neither income nor spending.
        add(&conn, "tr-1", "transfer", 7_777, "THB", "2026-11-07", None);
        let built = build_month_summaries(&conn, "2026-12").expect("the summaries build");
        let november = month_of(&built, "2026-11").expect("November has a summary");
        assert_eq!(text(november, "month"), "2026-11");
        assert_eq!(text(november, "currency"), "THB");
        assert_eq!(text(november, "income"), "150.50");
        assert_eq!(text(november, "spending"), "997.65");
        assert_eq!(
            categories_of(november)
                .into_iter()
                .map(|category| (category.name, category.amount))
                .collect::<Vec<_>>(),
            vec![("Food".to_string(), "987.65".to_string())]
        );
        for (month, values) in &built {
            assert_eq!(
                validate_share_record(MONTH_SUMMARY, month, &JsonValue::Object(values.clone())),
                Ok(()),
                "{month} validates"
            );
        }
        assert_eq!(built.len(), 1, "only November has records");
    }

    #[test]
    fn the_window_is_twelve_months_that_end_with_the_month_given() {
        let scratch = Scratch::new();
        let conn = ledger(&scratch);
        add(&conn, "old", "spending", 100, "THB", "2025-12-31", None);
        add(&conn, "first", "spending", 200, "THB", "2026-01-01", None);
        add(&conn, "last", "spending", 300, "THB", "2026-12-31", None);
        add(&conn, "future", "spending", 400, "THB", "2027-01-01", None);
        assert_eq!(month_back("2026-12", 11), Some("2026-01".to_string()));
        assert_eq!(month_back("2026-01", 11), Some("2025-02".to_string()));
        assert_eq!(month_back("2026-1", 11), None, "not a month");
        let built = build_month_summaries(&conn, "2026-12").expect("the summaries build");
        let months: Vec<&str> = built.iter().map(|(month, _)| month.as_str()).collect();
        assert_eq!(months, vec!["2026-01", "2026-12"]);
    }

    #[test]
    fn income_that_does_not_count_and_non_budget_spending_are_left_out_as_the_budget_leaves_them() {
        let scratch = Scratch::new();
        let conn = ledger(&scratch);
        add(&conn, "in-ok", "income", 20_000, "THB", "2026-10-02", None);
        add(
            &conn,
            "in-repaid",
            "income",
            9_000,
            "THB",
            "2026-10-03",
            None,
        );
        add(
            &conn,
            "sp-ok",
            "spending",
            4_000,
            "THB",
            "2026-10-04",
            Some("cat_sum_bus"),
        );
        add(
            &conn,
            "sp-out",
            "spending",
            50_000,
            "THB",
            "2026-10-05",
            Some("cat_sum_food"),
        );
        conn.execute(
            "UPDATE records SET counts_as_income = 0 WHERE id = 'in-repaid'",
            [],
        )
        .expect("the flag updates");
        conn.execute(
            "UPDATE records SET out_of_budget = 1 WHERE id = 'sp-out'",
            [],
        )
        .expect("the flag updates");
        let built = build_month_summaries(&conn, "2026-10").expect("the summaries build");
        let october = month_of(&built, "2026-10").expect("October has a summary");
        assert_eq!(text(october, "income"), "200.00");
        assert_eq!(text(october, "spending"), "40.00");
        assert_eq!(
            categories_of(october)
                .into_iter()
                .map(|category| category.name)
                .collect::<Vec<_>>(),
            vec!["Bus".to_string()],
            "the out-of-budget spending is in no category"
        );
    }

    #[test]
    fn categories_are_largest_first_split_aware_and_at_most_fifty() {
        let scratch = Scratch::new();
        let conn = ledger(&scratch);
        // A 500.00 spending with 200.00 in Food and 50.00 in Bus: the rest has no category.
        add(
            &conn,
            "split",
            "spending",
            50_000,
            "THB",
            "2026-09-10",
            None,
        );
        conn.execute_batch(
            "INSERT INTO record_legs (record_id, position, kind, category_id, label, amount_satang)
               VALUES ('split', 0, 'category', 'cat_sum_food', NULL, 20000),
                      ('split', 1, 'category', 'cat_sum_bus', NULL, 5000);",
        )
        .expect("the legs insert");
        let built = build_month_summaries(&conn, "2026-09").expect("the summaries build");
        let september = month_of(&built, "2026-09").expect("September has a summary");
        assert_eq!(text(september, "spending"), "500.00");
        assert_eq!(
            categories_of(september)
                .into_iter()
                .map(|category| (category.name, category.amount))
                .collect::<Vec<_>>(),
            vec![
                ("Food".to_string(), "200.00".to_string()),
                ("Bus".to_string(), "50.00".to_string())
            ]
        );
        // Fifty-five categories, each with one more satang than the last: the fifty largest are kept, largest first.
        for index in 0..55 {
            let category = format!("cat_many_{index:02}");
            conn.execute(
                &format!(
                    "INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
                     VALUES ('{category}', 'Many {index:02}', 'หลาย {index:02}', 'spending', 'x', '#444444', 0, 9, 0)"
                ),
                [],
            )
            .expect("the category inserts");
            add(
                &conn,
                &format!("many-{index:02}"),
                "spending",
                1_000 + index,
                "THB",
                "2026-08-01",
                Some(category.as_str()),
            );
        }
        let built = build_month_summaries(&conn, "2026-08").expect("the summaries build");
        let august = month_of(&built, "2026-08").expect("August has a summary");
        let names: Vec<String> = categories_of(august)
            .into_iter()
            .map(|category| category.name)
            .collect();
        assert_eq!(names.len(), MAX_CATEGORIES);
        assert_eq!(names.first().map(String::as_str), Some("Many 54"));
        assert_eq!(names.last().map(String::as_str), Some("Many 05"));
    }

    #[test]
    fn a_month_with_two_currencies_takes_the_one_with_more_records() {
        let scratch = Scratch::new();
        let conn = ledger(&scratch);
        add(&conn, "thb-1", "spending", 1_000, "THB", "2026-07-01", None);
        add(&conn, "thb-2", "spending", 2_000, "THB", "2026-07-02", None);
        add(&conn, "usd-1", "spending", 900, "USD", "2026-07-03", None);
        add(
            &conn,
            "usd-only",
            "spending",
            500,
            "USD",
            "2026-06-03",
            None,
        );
        let built = build_month_summaries(&conn, "2026-07").expect("the summaries build");
        assert_eq!(built.len(), 2);
        let july = month_of(&built, "2026-07").expect("July has a summary");
        assert_eq!(text(july, "currency"), "THB");
        assert_eq!(text(july, "spending"), "30.00");
        let june = month_of(&built, "2026-06").expect("June has a summary in its only currency");
        assert_eq!(text(june, "currency"), "USD");
        assert_eq!(text(june, "spending"), "5.00");
    }

    #[test]
    fn a_category_with_no_share_name_is_left_out_of_the_list_and_not_the_total() {
        let scratch = Scratch::new();
        let conn = ledger(&scratch);
        conn.execute_batch(
            "INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
               VALUES ('cat_sum_bad', 'Bad' || char(8203) || 'name', '', 'spending', 'x', '#555555', 0, 3, 0);",
        )
        .expect("the category inserts");
        add(
            &conn,
            "bad-1",
            "spending",
            1_500,
            "THB",
            "2026-05-01",
            Some("cat_sum_bad"),
        );
        let built = build_month_summaries(&conn, "2026-05").expect("the summaries build");
        let may = month_of(&built, "2026-05").expect("May has a summary");
        assert_eq!(text(may, "spending"), "15.00");
        assert!(categories_of(may).is_empty());
    }

    #[test]
    fn amounts_are_fixed_point_text_in_the_currency_minor_digits() {
        assert_eq!(amount_text(123_456, "THB"), Some("1234.56".to_string()));
        assert_eq!(amount_text(5, "THB"), Some("0.05".to_string()));
        assert_eq!(amount_text(0, "THB"), Some("0.00".to_string()));
        assert_eq!(amount_text(-5, "THB"), Some("-0.05".to_string()));
        assert_eq!(amount_text(1_234, "JPY"), Some("1234".to_string()));
        assert_eq!(amount_text(1_234_567, "BHD"), Some("1234.567".to_string()));
        assert_eq!(amount_text(1, "XXX"), None);
        assert!(share_name_of("Food").is_some());
        assert!(
            share_name_of("Food\u{200B}").is_none(),
            "a zero-width space is refused"
        );
        assert!(share_name_of(" ").is_none());
    }
}
