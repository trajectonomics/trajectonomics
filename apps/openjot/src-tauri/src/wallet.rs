//! Wallets, pockets and balances.
//!
//! A Wallet is one money app or bank the person uses (a row of `accounts` whose kind is
//! bank, wallet or cash). A Pocket is a named sub-group inside a Wallet; money in no pocket
//! is the Wallet's main part. Every balance belongs to a slot, (account, pocket), and is
//! carried forward from the slot's latest Balance check (an anchor): "on <date>, at
//! <set_at>, this slot held X". Without an anchor a slot's balance is unknown, never 0.
//!
//! See docs/adr/0009-wallet-balances-count-forward-from-a-balance-check.md.

use std::collections::HashSet;

use chrono::{DateTime, Duration, Local};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::db::{ensure_pocket_belongs, list_accounts, upsert_record, Account, RecordInput};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlotBalance {
    pub balance_satang: Option<i64>,
    /// The `set_at` of the slot's latest anchor.
    pub checked_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PocketItem {
    pub id: String,
    pub account_id: String,
    pub name: String,
    pub sort_order: i32,
    pub archived: bool,
    pub balance_satang: Option<i64>,
    pub checked_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WalletItem {
    pub account: Account,
    /// The sum of the wallet's known slots, or `None` when no slot is known.
    pub balance_satang: Option<i64>,
    /// True when every non-archived slot of the wallet has an anchor.
    pub is_complete: bool,
    pub main: SlotBalance,
    pub pockets: Vec<PocketItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WalletsPayload {
    pub total_assets_satang: i64,
    pub unset_count: u32,
    pub wallets: Vec<WalletItem>,
    pub available_accounts: Vec<Account>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BalanceAnchor {
    pub id: String,
    pub account_id: String,
    pub pocket_id: Option<String>,
    pub balance_satang: i64,
    pub local_date: String,
    pub set_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PocketExport {
    pub id: String,
    pub account_id: String,
    pub name: String,
    pub sort_order: i32,
    pub archived: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReconcileBalanceInput {
    pub account_id: String,
    pub pocket_id: Option<String>,
    pub actual_satang: i64,
    pub local_date: String,
    pub resolution: Option<BalanceResolution>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BalanceResolution {
    pub kind: String,
    pub category_id: Option<String>,
    #[serde(default)]
    pub counts_as_income: bool,
    pub counterpart_account_id: Option<String>,
    pub counterpart_pocket_id: Option<String>,
    pub note: Option<String>,
}

/// One record, reduced to what the balance rule needs.
#[derive(Debug, Clone)]
pub struct LedgerMovement {
    pub kind: String,
    pub amount_satang: i64,
    pub local_date: String,
    pub created_at: String,
    pub account_id: Option<String>,
    pub pocket_id: Option<String>,
    pub to_account_id: Option<String>,
    pub to_pocket_id: Option<String>,
}

fn is_wallet_kind(kind: &str) -> bool {
    matches!(kind, "bank" | "wallet" | "cash")
}

/// A record counts for an anchor when it is on a later local date, or on the anchor's
/// date but created after the check. Stamps are compared as parsed instants, not strings,
/// because records and anchors may carry different offsets.
fn counts_from(anchor: &BalanceAnchor, movement: &LedgerMovement) -> bool {
    if movement.local_date.as_str() > anchor.local_date.as_str() {
        return true;
    }
    if movement.local_date.as_str() < anchor.local_date.as_str() {
        return false;
    }
    match (
        DateTime::parse_from_rfc3339(&movement.created_at),
        DateTime::parse_from_rfc3339(&anchor.set_at),
    ) {
        (Ok(created), Ok(checked)) => created > checked,
        _ => movement.created_at > anchor.set_at,
    }
}

/// Carries one slot's balance forward from its latest anchor. A record only counts once
/// its local date has arrived (`today`), so a future-dated record does not move a wallet
/// before its day.
pub fn balance_forward(
    anchor: &BalanceAnchor,
    movements: &[LedgerMovement],
    account_id: &str,
    pocket_id: Option<&str>,
    today: &str,
) -> i64 {
    let slot = (Some(account_id), pocket_id);
    let mut balance = anchor.balance_satang;
    for movement in movements {
        if movement.local_date.as_str() > today {
            continue;
        }
        if !counts_from(anchor, movement) {
            continue;
        }
        let source = (
            movement.account_id.as_deref(),
            movement.pocket_id.as_deref(),
        );
        let target = (
            movement.to_account_id.as_deref(),
            movement.to_pocket_id.as_deref(),
        );
        match movement.kind.as_str() {
            "spending" => {
                if source == slot {
                    balance -= movement.amount_satang;
                }
            }
            "income" => {
                if source == slot {
                    balance += movement.amount_satang;
                }
            }
            "transfer" => {
                if source == slot {
                    balance -= movement.amount_satang;
                }
                if target == slot {
                    balance += movement.amount_satang;
                }
            }
            _ => {}
        }
    }
    balance
}

fn account_by_id(conn: &Connection, id: &str) -> Result<Option<Account>, String> {
    Ok(list_accounts(conn)?.into_iter().find(|a| a.id == id))
}

fn stamp_instant(stamp: &str) -> i64 {
    DateTime::parse_from_rfc3339(stamp)
        .map(|dt| dt.timestamp_micros())
        .unwrap_or(i64::MIN)
}

/// The anchor with the latest instant for one slot, or `None` when it was never checked.
pub fn latest_anchor(
    conn: &Connection,
    account_id: &str,
    pocket_id: Option<&str>,
) -> Result<Option<BalanceAnchor>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, account_id, pocket_id, balance_satang, local_date, set_at
             FROM balance_anchors WHERE account_id = ?1 AND pocket_id IS ?2",
        )
        .map_err(|e| format!("prepare anchors: {e}"))?;
    let rows = stmt
        .query_map(params![account_id, pocket_id], |r| {
            Ok(BalanceAnchor {
                id: r.get(0)?,
                account_id: r.get(1)?,
                pocket_id: r.get(2)?,
                balance_satang: r.get(3)?,
                local_date: r.get(4)?,
                set_at: r.get(5)?,
            })
        })
        .map_err(|e| format!("query anchors: {e}"))?;
    let mut latest: Option<BalanceAnchor> = None;
    for row in rows {
        let anchor = row.map_err(|e| e.to_string())?;
        if latest
            .as_ref()
            .is_none_or(|current| stamp_instant(&anchor.set_at) > stamp_instant(&current.set_at))
        {
            latest = Some(anchor);
        }
    }
    Ok(latest)
}

fn movements_for_account(
    conn: &Connection,
    account_id: &str,
) -> Result<Vec<LedgerMovement>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT kind, amount_satang, local_date, created_at, account_id, pocket_id,
                    to_account_id, to_pocket_id
             FROM records
             WHERE (account_id = ?1 OR to_account_id = ?1) AND source != 'pdf_statement'",
        )
        .map_err(|e| format!("prepare movements: {e}"))?;
    let rows = stmt
        .query_map(params![account_id], |r| {
            Ok(LedgerMovement {
                kind: r.get(0)?,
                amount_satang: r.get(1)?,
                local_date: r.get(2)?,
                created_at: r.get(3)?,
                account_id: r.get(4)?,
                pocket_id: r.get(5)?,
                to_account_id: r.get(6)?,
                to_pocket_id: r.get(7)?,
            })
        })
        .map_err(|e| format!("query movements: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

/// One slot's balance, carried forward from its latest anchor. `None` means never checked.
pub fn slot_balance(
    conn: &Connection,
    account_id: &str,
    pocket_id: Option<&str>,
) -> Result<SlotBalance, String> {
    let Some(anchor) = latest_anchor(conn, account_id, pocket_id)? else {
        return Ok(SlotBalance {
            balance_satang: None,
            checked_at: None,
        });
    };
    let movements = movements_for_account(conn, account_id)?;
    let today = Local::now().format("%Y-%m-%d").to_string();
    Ok(SlotBalance {
        balance_satang: Some(balance_forward(&anchor, &movements, account_id, pocket_id, &today)),
        checked_at: Some(anchor.set_at.clone()),
    })
}

fn distinct_accounts(conn: &Connection, sql: &str) -> Result<HashSet<String>, String> {
    let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<HashSet<_>, _>>()
        .map_err(|e| e.to_string())
}

fn active_pockets_for(conn: &Connection, account_id: &str) -> Result<Vec<PocketExport>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, account_id, name, sort_order, archived, created_at
             FROM pockets WHERE account_id = ?1 AND archived = 0
             ORDER BY sort_order, name COLLATE NOCASE",
        )
        .map_err(|e| format!("prepare pockets: {e}"))?;
    let rows = stmt
        .query_map(params![account_id], |r| {
            Ok(PocketExport {
                id: r.get(0)?,
                account_id: r.get(1)?,
                name: r.get(2)?,
                sort_order: r.get(3)?,
                archived: r.get::<_, i32>(4)? != 0,
                created_at: r.get(5)?,
            })
        })
        .map_err(|e| format!("query pockets: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

fn pocket_by_id(conn: &Connection, id: &str) -> Result<Option<PocketExport>, String> {
    conn.query_row(
        "SELECT id, account_id, name, sort_order, archived, created_at FROM pockets WHERE id = ?1",
        params![id],
        |r| {
            Ok(PocketExport {
                id: r.get(0)?,
                account_id: r.get(1)?,
                name: r.get(2)?,
                sort_order: r.get(3)?,
                archived: r.get::<_, i32>(4)? != 0,
                created_at: r.get(5)?,
            })
        },
    )
    .optional()
    .map_err(|e| format!("query pocket: {e}"))
}

/// The wallets the person has activity on, sorted by known balance, then name.
pub fn build_wallets(conn: &Connection) -> Result<WalletsPayload, String> {
    let accounts = list_accounts(conn)?;
    let record_accounts = distinct_accounts(
        conn,
        "SELECT DISTINCT account_id FROM records WHERE account_id IS NOT NULL AND source != 'pdf_statement'
         UNION SELECT DISTINCT to_account_id FROM records WHERE to_account_id IS NOT NULL AND source != 'pdf_statement'",
    )?;
    let anchor_accounts = distinct_accounts(conn, "SELECT DISTINCT account_id FROM balance_anchors")?;
    let pocket_accounts = distinct_accounts(conn, "SELECT DISTINCT account_id FROM pockets")?;

    let mut wallets = Vec::new();
    let mut shown: HashSet<String> = HashSet::new();
    for account in &accounts {
        if !is_wallet_kind(&account.kind) {
            continue;
        }
        let has_activity = record_accounts.contains(&account.id)
            || anchor_accounts.contains(&account.id)
            || pocket_accounts.contains(&account.id);
        if !account.enabled || !has_activity {
            continue;
        }

        let main = slot_balance(conn, &account.id, None)?;
        let mut known_total = 0i64;
        let mut known_any = false;
        let mut is_complete = true;
        if let Some(value) = main.balance_satang {
            known_total += value;
            known_any = true;
        } else {
            is_complete = false;
        }

        let mut pockets = Vec::new();
        for row in active_pockets_for(conn, &account.id)? {
            let slot = slot_balance(conn, &account.id, Some(&row.id))?;
            match slot.balance_satang {
                Some(value) => {
                    known_total += value;
                    known_any = true;
                }
                None => is_complete = false,
            }
            pockets.push(PocketItem {
                id: row.id,
                account_id: row.account_id,
                name: row.name,
                sort_order: row.sort_order,
                archived: row.archived,
                balance_satang: slot.balance_satang,
                checked_at: slot.checked_at,
            });
        }

        shown.insert(account.id.clone());
        wallets.push(WalletItem {
            account: account.clone(),
            balance_satang: known_any.then_some(known_total),
            is_complete,
            main,
            pockets,
        });
    }

    wallets.sort_by(|a, b| {
        let left = a.balance_satang.unwrap_or(i64::MIN);
        let right = b.balance_satang.unwrap_or(i64::MIN);
        right
            .cmp(&left)
            .then_with(|| a.account.name_en.cmp(&b.account.name_en))
    });

    let total_assets_satang = wallets
        .iter()
        .filter_map(|wallet| wallet.balance_satang)
        .sum();
    let unset_count = wallets.iter().filter(|wallet| !wallet.is_complete).count() as u32;
    let available_accounts = accounts
        .into_iter()
        .filter(|account| is_wallet_kind(&account.kind) && !shown.contains(&account.id))
        .collect();

    Ok(WalletsPayload {
        total_assets_satang,
        unset_count,
        wallets,
        available_accounts,
    })
}

pub fn list_all_pockets(conn: &Connection) -> Result<Vec<PocketExport>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, account_id, name, sort_order, archived, created_at
             FROM pockets ORDER BY account_id, sort_order, name COLLATE NOCASE",
        )
        .map_err(|e| format!("prepare pockets: {e}"))?;
    let rows = stmt
        .query_map([], |r| {
            Ok(PocketExport {
                id: r.get(0)?,
                account_id: r.get(1)?,
                name: r.get(2)?,
                sort_order: r.get(3)?,
                archived: r.get::<_, i32>(4)? != 0,
                created_at: r.get(5)?,
            })
        })
        .map_err(|e| format!("query pockets: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

pub fn list_all_anchors(conn: &Connection) -> Result<Vec<BalanceAnchor>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, account_id, pocket_id, balance_satang, local_date, set_at
             FROM balance_anchors ORDER BY set_at",
        )
        .map_err(|e| format!("prepare anchors: {e}"))?;
    let rows = stmt
        .query_map([], |r| {
            Ok(BalanceAnchor {
                id: r.get(0)?,
                account_id: r.get(1)?,
                pocket_id: r.get(2)?,
                balance_satang: r.get(3)?,
                local_date: r.get(4)?,
                set_at: r.get(5)?,
            })
        })
        .map_err(|e| format!("query anchors: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

fn clean_pocket_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.chars().count() > 40 {
        return Err("pocket_name_invalid".to_string());
    }
    Ok(trimmed.to_string())
}

fn ensure_pocket_name_free(
    conn: &Connection,
    account_id: &str,
    name: &str,
    exclude_id: Option<&str>,
) -> Result<(), String> {
    let taken: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pockets
             WHERE account_id = ?1 AND archived = 0 AND lower(name) = lower(?2) AND id != ?3",
            params![account_id, name, exclude_id.unwrap_or("")],
            |r| r.get(0),
        )
        .map_err(|e| format!("check pocket name: {e}"))?;
    if taken > 0 {
        return Err("pocket_name_taken".to_string());
    }
    Ok(())
}

fn wallet_account(conn: &Connection, account_id: &str) -> Result<Account, String> {
    let account = account_by_id(conn, account_id)?.ok_or_else(|| "unknown_account".to_string())?;
    if !is_wallet_kind(&account.kind) {
        return Err("unknown_account".to_string());
    }
    Ok(account)
}

/// Creates a pocket and checks it at 0, so its balance starts known.
pub fn create_pocket(
    conn: &Connection,
    account_id: &str,
    name: &str,
) -> Result<PocketItem, String> {
    let account = wallet_account(conn, account_id)?;
    let name = clean_pocket_name(name)?;
    ensure_pocket_name_free(conn, &account.id, &name, None)?;

    let id = Uuid::new_v4().to_string();
    let now = Local::now();
    let set_at = now.to_rfc3339();
    let local_date = now.format("%Y-%m-%d").to_string();
    let sort_order: i32 = conn
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM pockets WHERE account_id = ?1",
            params![account.id],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin pocket insert: {e}"))?;
    tx.execute(
        "INSERT INTO pockets (id, account_id, name, sort_order, archived, created_at)
         VALUES (?1, ?2, ?3, ?4, 0, ?5)",
        params![id, account.id, name, sort_order, set_at],
    )
    .map_err(|e| format!("insert pocket: {e}"))?;
    tx.execute(
        "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
         VALUES (?1, ?2, ?3, 0, ?4, ?5)",
        params![Uuid::new_v4().to_string(), account.id, id, local_date, set_at],
    )
    .map_err(|e| format!("insert pocket anchor: {e}"))?;
    tx.execute(
        "UPDATE accounts SET enabled = 1 WHERE id = ?1",
        params![account.id],
    )
    .map_err(|e| format!("enable wallet: {e}"))?;
    tx.commit()
        .map_err(|e| format!("commit pocket insert: {e}"))?;

    Ok(PocketItem {
        id,
        account_id: account.id,
        name,
        sort_order,
        archived: false,
        balance_satang: Some(0),
        checked_at: Some(set_at),
    })
}

pub fn rename_pocket(conn: &Connection, id: &str, name: &str) -> Result<PocketItem, String> {
    let pocket = pocket_by_id(conn, id)?.ok_or_else(|| "unknown_pocket".to_string())?;
    let name = clean_pocket_name(name)?;
    ensure_pocket_name_free(conn, &pocket.account_id, &name, Some(id))?;
    conn.execute(
        "UPDATE pockets SET name = ?2 WHERE id = ?1",
        params![id, name],
    )
    .map_err(|e| format!("rename pocket: {e}"))?;
    let slot = slot_balance(conn, &pocket.account_id, Some(id))?;
    Ok(PocketItem {
        id: pocket.id,
        account_id: pocket.account_id,
        name,
        sort_order: pocket.sort_order,
        archived: pocket.archived,
        balance_satang: slot.balance_satang,
        checked_at: slot.checked_at,
    })
}

/// Hides a pocket from wallets. Only an empty (or never checked) pocket may be archived.
pub fn archive_pocket(conn: &Connection, id: &str) -> Result<(), String> {
    let pocket = pocket_by_id(conn, id)?.ok_or_else(|| "unknown_pocket".to_string())?;
    if pocket.archived {
        return Ok(());
    }
    let slot = slot_balance(conn, &pocket.account_id, Some(id))?;
    if slot.balance_satang.is_some_and(|balance| balance != 0) {
        return Err("pocket_not_empty".to_string());
    }
    // Money still scheduled into or out of the pocket would land in a hidden slot and
    // drop out of Total assets, so a pocket with an active rule or a future record stays.
    let today = Local::now().format("%Y-%m-%d").to_string();
    let scheduled: i64 = conn
        .query_row(
            "SELECT
                (SELECT COUNT(*) FROM recurring_rules WHERE active = 1
                    AND (pocket_id = ?1 OR to_pocket_id = ?1))
              + (SELECT COUNT(*) FROM records WHERE local_date > ?2
                    AND (pocket_id = ?1 OR to_pocket_id = ?1))",
            params![id, today],
            |r| r.get(0),
        )
        .map_err(|e| format!("check pocket schedule: {e}"))?;
    if scheduled > 0 {
        return Err("pocket_has_scheduled".to_string());
    }
    conn.execute("UPDATE pockets SET archived = 1 WHERE id = ?1", params![id])
        .map_err(|e| format!("archive pocket: {e}"))?;
    Ok(())
}

/// Sets a slot's true balance and records the difference that explains it.
pub fn reconcile_balance(
    conn: &Connection,
    input: &ReconcileBalanceInput,
) -> Result<WalletsPayload, String> {
    if input.actual_satang < 0 {
        return Err("negative_balance".to_string());
    }
    let account = wallet_account(conn, &input.account_id)?;
    let pocket_id = input.pocket_id.as_deref().filter(|s| !s.is_empty());
    if let Some(pocket) = pocket_id {
        ensure_pocket_belongs(conn, pocket, Some(&account.id))?;
    }

    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin reconcile: {e}"))?;
    let previous = latest_anchor(&tx, &account.id, pocket_id)?;
    let computed = match &previous {
        Some(anchor) => {
            let movements = movements_for_account(&tx, &account.id)?;
            let today = Local::now().format("%Y-%m-%d").to_string();
            Some(balance_forward(anchor, &movements, &account.id, pocket_id, &today))
        }
        None => None,
    };

    let mut record_created_at: Option<String> = None;
    match computed {
        None => {
            // The first balance check only sets the starting point; there is no difference yet.
            tx.execute(
                "UPDATE accounts SET enabled = 1 WHERE id = ?1",
                params![account.id],
            )
            .map_err(|e| format!("enable wallet: {e}"))?;
        }
        Some(computed) => {
            let diff = input.actual_satang - computed;
            if diff != 0 {
                let resolution = input
                    .resolution
                    .as_ref()
                    .ok_or_else(|| "resolution_required".to_string())?;
                let kind = resolution.kind.as_str();
                let allowed = if diff < 0 {
                    matches!(kind, "spending" | "transfer")
                } else {
                    matches!(kind, "income" | "transfer")
                };
                if !allowed {
                    return Err("resolution_kind_invalid".to_string());
                }

                let counterpart_account = resolution
                    .counterpart_account_id
                    .as_deref()
                    .filter(|s| !s.is_empty());
                let counterpart_pocket = resolution
                    .counterpart_pocket_id
                    .as_deref()
                    .filter(|s| !s.is_empty());
                if let Some(other) = counterpart_account {
                    if account_by_id(&tx, other)?.is_none() {
                        return Err("unknown_account".to_string());
                    }
                } else if counterpart_pocket.is_some() {
                    return Err("unknown_pocket".to_string());
                }
                if let Some(pocket) = counterpart_pocket {
                    ensure_pocket_belongs(&tx, pocket, counterpart_account)?;
                }

                let now = Local::now();
                let note = resolution
                    .note
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(str::to_string)
                    .unwrap_or_else(|| "Balance adjustment".to_string());
                let (from_account, from_pocket, to_account, to_pocket, category_id, counts) =
                    match kind {
                        "spending" => (
                            Some(account.id.clone()),
                            pocket_id.map(str::to_string),
                            None,
                            None,
                            resolution.category_id.clone(),
                            true,
                        ),
                        "income" => (
                            Some(account.id.clone()),
                            pocket_id.map(str::to_string),
                            None,
                            None,
                            resolution.category_id.clone(),
                            resolution.counts_as_income,
                        ),
                        _ if diff < 0 => (
                            Some(account.id.clone()),
                            pocket_id.map(str::to_string),
                            counterpart_account.map(str::to_string),
                            counterpart_pocket.map(str::to_string),
                            None,
                            true,
                        ),
                        _ => (
                            counterpart_account.map(str::to_string),
                            counterpart_pocket.map(str::to_string),
                            Some(account.id.clone()),
                            pocket_id.map(str::to_string),
                            None,
                            true,
                        ),
                    };

                let record = upsert_record(
                    &tx,
                    &RecordInput {
                        id: None,
                        kind: kind.to_string(),
                        amount_satang: diff.abs(),
                        local_date: input.local_date.clone(),
                        local_time: Some(now.format("%H:%M").to_string()),
                        account_id: from_account,
                        category_id,
                        payee_raw: None,
                        note: Some(note),
                        tag_ids: Vec::new(),
                        recurring_frequency: None,
                        pocket_id: from_pocket,
                        to_account_id: to_account,
                        to_pocket_id: to_pocket,
                        counts_as_income: counts,
                    },
                )?;
                record_created_at = Some(record.created_at);
            }
        }
    }

    // The anchor must win over the adjustment record, or that record would be counted
    // again on top of the balance the person just confirmed. It must also win over every
    // earlier anchor of the slot, so the latest set_at is this one.
    let mut set_at = Local::now();
    if let Some(created) = record_created_at
        .as_deref()
        .and_then(|stamp| DateTime::parse_from_rfc3339(stamp).ok())
    {
        if set_at.to_utc() <= created.to_utc() {
            set_at = created.with_timezone(&Local) + Duration::milliseconds(1);
        }
    }
    if let Some(previous) = previous
        .as_ref()
        .and_then(|anchor| DateTime::parse_from_rfc3339(&anchor.set_at).ok())
    {
        if set_at.to_utc() <= previous.to_utc() {
            set_at = previous.with_timezone(&Local) + Duration::milliseconds(1);
        }
    }

    tx.execute(
        "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            Uuid::new_v4().to_string(),
            account.id,
            pocket_id,
            input.actual_satang,
            input.local_date,
            set_at.to_rfc3339()
        ],
    )
    .map_err(|e| format!("insert anchor: {e}"))?;
    tx.commit()
        .map_err(|e| format!("commit reconcile: {e}"))?;

    build_wallets(conn)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{get_record_by_id, init_db};
    use crate::analytics::build_summary_payload;
    use std::path::Path;

    fn temp_db() -> (Connection, std::path::PathBuf) {
        let path = std::env::temp_dir().join(format!("moojot-wallet-{}.sqlite3", Uuid::new_v4()));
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

    fn movement(
        kind: &str,
        amount: i64,
        local_date: &str,
        created_at: &str,
        account: &str,
        pocket: Option<&str>,
    ) -> LedgerMovement {
        LedgerMovement {
            kind: kind.to_string(),
            amount_satang: amount,
            local_date: local_date.to_string(),
            created_at: created_at.to_string(),
            account_id: Some(account.to_string()),
            pocket_id: pocket.map(str::to_string),
            to_account_id: None,
            to_pocket_id: None,
        }
    }

    fn anchor(balance: i64, local_date: &str, set_at: &str) -> BalanceAnchor {
        BalanceAnchor {
            id: "anchor".to_string(),
            account_id: "kbank".to_string(),
            pocket_id: None,
            balance_satang: balance,
            local_date: local_date.to_string(),
            set_at: set_at.to_string(),
        }
    }

    fn today() -> String {
        Local::now().format("%Y-%m-%d").to_string()
    }

    fn reconcile_input(account: &str, pocket: Option<&str>, actual: i64) -> ReconcileBalanceInput {
        ReconcileBalanceInput {
            account_id: account.to_string(),
            pocket_id: pocket.map(str::to_string),
            actual_satang: actual,
            local_date: today(),
            resolution: None,
        }
    }

    fn spending_resolution(amount: i64) -> BalanceResolution {
        BalanceResolution {
            kind: "spending".to_string(),
            category_id: Some("cat_other_spend".to_string()),
            counts_as_income: true,
            counterpart_account_id: None,
            counterpart_pocket_id: None,
            note: Some(format!("off by {amount}")),
        }
    }

    fn income_resolution(amount: i64, counts_as_income: bool) -> BalanceResolution {
        BalanceResolution {
            kind: "income".to_string(),
            category_id: Some("cat_other_in".to_string()),
            counts_as_income,
            counterpart_account_id: None,
            counterpart_pocket_id: None,
            note: Some(format!("off by {amount}")),
        }
    }

    fn insert_anchor(
        conn: &Connection,
        account: &str,
        pocket: Option<&str>,
        balance: i64,
        local_date: &str,
        set_at: &str,
    ) {
        conn.execute(
            "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                Uuid::new_v4().to_string(),
                account,
                pocket,
                balance,
                local_date,
                set_at
            ],
        )
        .expect("insert anchor");
    }

    fn insert_pocket(conn: &Connection, id: &str, account: &str, name: &str, sort: i32) {
        conn.execute(
            "INSERT INTO pockets (id, account_id, name, sort_order, archived, created_at)
             VALUES (?1, ?2, ?3, ?4, 0, '2026-01-01T00:00:00+07:00')",
            params![id, account, name, sort],
        )
        .expect("insert pocket");
    }

    #[test]
    fn an_unchecked_slot_is_unknown_not_zero() {
        let (conn, path) = temp_db();
        upsert_record(
            &conn,
            &RecordInput {
                id: None,
                kind: "spending".to_string(),
                amount_satang: 5_000,
                local_date: "2026-01-05".to_string(),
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
                counts_as_income: true,
            },
        )
        .unwrap();

        let slot = slot_balance(&conn, "kbank", None).unwrap();
        assert_eq!(slot.balance_satang, None);
        assert_eq!(slot.checked_at, None);

        let payload = build_wallets(&conn).unwrap();
        let kbank = payload
            .wallets
            .iter()
            .find(|wallet| wallet.account.id == "kbank")
            .unwrap();
        assert_eq!(kbank.balance_satang, None);
        assert!(!kbank.is_complete);
        assert_eq!(payload.unset_count, 1);
        assert_eq!(payload.total_assets_satang, 0);
        cleanup(&path);
    }

    #[test]
    fn same_day_records_only_count_when_created_after_the_check() {
        let checked = anchor(100_000, "2026-03-10", "2026-03-10T10:00:00+07:00");

        let before = movement(
            "spending",
            10_000,
            "2026-03-10",
            "2026-03-10T09:00:00+07:00",
            "kbank",
            None,
        );
        assert_eq!(
            balance_forward(&checked, &[before], "kbank", None, "2027-01-01"),
            100_000,
            "a slip from before the check is already inside it"
        );

        let after = movement(
            "spending",
            10_000,
            "2026-03-10",
            "2026-03-10T11:00:00+07:00",
            "kbank",
            None,
        );
        assert_eq!(
            balance_forward(&checked, &[after], "kbank", None, "2027-01-01"),
            90_000,
            "a slip imported after the check moves the balance"
        );

        // A different offset is still compared as an instant: 05:00Z is 12:00 in Bangkok.
        let utc = movement(
            "income",
            5_000,
            "2026-03-10",
            "2026-03-10T05:00:00+00:00",
            "kbank",
            None,
        );
        assert_eq!(
            balance_forward(&checked, &[utc], "kbank", None, "2027-01-01"),
            105_000
        );

        let next_day = movement(
            "income",
            5_000,
            "2026-03-11",
            "2026-03-11T00:00:00+07:00",
            "kbank",
            None,
        );
        assert_eq!(
            balance_forward(&checked, &[next_day], "kbank", None, "2027-01-01"),
            105_000
        );
    }

    #[test]
    fn a_record_dated_tomorrow_does_not_move_the_balance_yet() {
        let checked = anchor(100_000, "2026-03-10", "2026-03-10T10:00:00+07:00");
        let tomorrow = movement(
            "spending",
            10_000,
            "2026-03-11",
            "2026-03-10T12:00:00+07:00",
            "kbank",
            None,
        );
        assert_eq!(
            balance_forward(&checked, &[tomorrow.clone()], "kbank", None, "2026-03-10"),
            100_000
        );
        assert_eq!(
            balance_forward(&checked, &[tomorrow], "kbank", None, "2026-03-11"),
            90_000
        );
    }

    #[test]
    fn reconciling_ignores_a_record_dated_tomorrow() {
        let (conn, path) = temp_db();
        reconcile_balance(&conn, &reconcile_input("kbank", None, 100_000)).unwrap();
        let tomorrow = (Local::now() + Duration::days(1))
            .format("%Y-%m-%d")
            .to_string();
        upsert_record(
            &conn,
            &RecordInput {
                id: None,
                kind: "spending".to_string(),
                amount_satang: 10_000,
                local_date: tomorrow,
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
                counts_as_income: true,
            },
        )
        .unwrap();

        let before: i64 = conn
            .query_row("SELECT COUNT(*) FROM records", [], |r| r.get(0))
            .unwrap();
        let payload = reconcile_balance(&conn, &reconcile_input("kbank", None, 100_000)).unwrap();
        let after: i64 = conn
            .query_row("SELECT COUNT(*) FROM records", [], |r| r.get(0))
            .unwrap();
        assert_eq!(before, after, "reconciling to the same figure writes no record");
        assert_eq!(
            payload
                .wallets
                .iter()
                .find(|wallet| wallet.account.id == "kbank")
                .unwrap()
                .main
                .balance_satang,
            Some(100_000)
        );
        cleanup(&path);
    }

    #[test]
    fn card_statement_lines_do_not_move_a_bank_wallet() {
        let (conn, path) = temp_db();
        insert_anchor(
            &conn,
            "kbank",
            None,
            100_000,
            "2026-01-01",
            "2026-01-01T10:00:00+07:00",
        );
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, account_id, source, created_at, updated_at)
             VALUES ('stmt', 'spending', 25000, '2026-01-02', 'kbank', 'pdf_statement',
                     '2026-01-02T10:00:00+07:00', '2026-01-02T10:00:00+07:00')",
            [],
        )
        .unwrap();

        assert_eq!(
            slot_balance(&conn, "kbank", None).unwrap().balance_satang,
            Some(100_000)
        );
        cleanup(&path);
    }

    #[test]
    fn a_transfer_between_pockets_keeps_the_wallet_total() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 0, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_pocket(&conn, "p_save", "kbank", "Savings", 1);
        insert_pocket(&conn, "p_rent", "kbank", "Rent", 2);
        insert_anchor(&conn, "kbank", Some("p_save"), 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_anchor(&conn, "kbank", Some("p_rent"), 0, "2026-01-01", "2026-01-01T10:00:00+07:00");

        upsert_record(
            &conn,
            &RecordInput {
                id: None,
                kind: "transfer".to_string(),
                amount_satang: 40_000,
                local_date: "2026-01-02".to_string(),
                local_time: None,
                account_id: Some("kbank".to_string()),
                category_id: None,
                payee_raw: None,
                note: None,
                tag_ids: Vec::new(),
                recurring_frequency: None,
                pocket_id: Some("p_save".to_string()),
                to_account_id: Some("kbank".to_string()),
                to_pocket_id: Some("p_rent".to_string()),
                counts_as_income: true,
            },
        )
        .unwrap();

        let payload = build_wallets(&conn).unwrap();
        let kbank = payload
            .wallets
            .iter()
            .find(|wallet| wallet.account.id == "kbank")
            .unwrap();
        assert!(kbank.is_complete);
        assert_eq!(kbank.balance_satang, Some(100_000));
        assert_eq!(
            kbank
                .pockets
                .iter()
                .find(|pocket| pocket.id == "p_save")
                .unwrap()
                .balance_satang,
            Some(60_000)
        );
        assert_eq!(
            kbank
                .pockets
                .iter()
                .find(|pocket| pocket.id == "p_rent")
                .unwrap()
                .balance_satang,
            Some(40_000)
        );
        cleanup(&path);
    }

    #[test]
    fn a_transfer_to_outside_lowers_the_wallet() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        upsert_record(
            &conn,
            &RecordInput {
                id: None,
                kind: "transfer".to_string(),
                amount_satang: 30_000,
                local_date: "2026-01-02".to_string(),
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
                counts_as_income: true,
            },
        )
        .unwrap();

        assert_eq!(
            slot_balance(&conn, "kbank", None).unwrap().balance_satang,
            Some(70_000)
        );
        let payload = build_wallets(&conn).unwrap();
        assert_eq!(payload.total_assets_satang, 70_000);
        cleanup(&path);
    }

    #[test]
    fn reconcile_with_no_previous_anchor_writes_no_record() {
        let (conn, path) = temp_db();
        let before: i64 = conn
            .query_row("SELECT COUNT(*) FROM records", [], |r| r.get(0))
            .unwrap();
        let payload = reconcile_balance(&conn, &reconcile_input("kbank", None, 250_000)).unwrap();
        let after: i64 = conn
            .query_row("SELECT COUNT(*) FROM records", [], |r| r.get(0))
            .unwrap();
        assert_eq!(before, after);
        assert_eq!(payload.total_assets_satang, 250_000);
        let kbank = payload
            .wallets
            .iter()
            .find(|wallet| wallet.account.id == "kbank")
            .unwrap();
        assert_eq!(kbank.main.balance_satang, Some(250_000));
        assert!(kbank.main.checked_at.is_some());
        cleanup(&path);
    }

    #[test]
    fn reconcile_spending_records_the_shortfall_and_lands_on_the_actual_balance() {
        let (conn, path) = temp_db();
        reconcile_balance(&conn, &reconcile_input("kbank", None, 100_000)).unwrap();

        let mut input = reconcile_input("kbank", None, 70_000);
        input.resolution = Some(spending_resolution(30_000));
        let payload = reconcile_balance(&conn, &input).unwrap();

        let kbank = payload
            .wallets
            .iter()
            .find(|wallet| wallet.account.id == "kbank")
            .unwrap();
        assert_eq!(kbank.main.balance_satang, Some(70_000));
        assert!(kbank.is_complete);

        let mut stmt = conn
            .prepare("SELECT id FROM records WHERE source = 'manual' AND kind = 'spending'")
            .unwrap();
        let ids: Vec<String> = stmt
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(ids.len(), 1);
        let record = get_record_by_id(&conn, &ids[0]).unwrap().unwrap();
        assert_eq!(record.amount_satang, 30_000);
        assert_eq!(record.note.as_deref(), Some("off by 30000"));
        assert_eq!(record.category_id.as_deref(), Some("cat_other_spend"));

        // A second reconcile with the same figure has nothing to explain.
        let count_before: i64 = conn
            .query_row("SELECT COUNT(*) FROM records", [], |r| r.get(0))
            .unwrap();
        let again = reconcile_balance(&conn, &reconcile_input("kbank", None, 70_000)).unwrap();
        let count_after: i64 = conn
            .query_row("SELECT COUNT(*) FROM records", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count_before, count_after);
        assert_eq!(
            again
                .wallets
                .iter()
                .find(|wallet| wallet.account.id == "kbank")
                .unwrap()
                .main
                .balance_satang,
            Some(70_000)
        );
        cleanup(&path);
    }

    #[test]
    fn reconcile_income_that_is_not_income_raises_the_wallet_but_not_income_totals() {
        let (conn, path) = temp_db();
        reconcile_balance(&conn, &reconcile_input("kbank", None, 100_000)).unwrap();

        let mut input = reconcile_input("kbank", None, 150_000);
        input.resolution = Some(income_resolution(50_000, false));
        let payload = reconcile_balance(&conn, &input).unwrap();

        let kbank = payload
            .wallets
            .iter()
            .find(|wallet| wallet.account.id == "kbank")
            .unwrap();
        assert_eq!(kbank.main.balance_satang, Some(150_000));

        let record: (String, i32) = conn
            .query_row(
                "SELECT kind, counts_as_income FROM records WHERE source = 'manual'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(record, ("income".to_string(), 0));

        let summary = build_summary_payload(&conn, 0, "income", None).unwrap();
        assert_eq!(summary.income_satang, 0);
        assert!(summary.by_category.is_empty());
        cleanup(&path);
    }

    #[test]
    fn a_non_empty_pocket_cannot_be_archived() {
        let (conn, path) = temp_db();
        let pocket = create_pocket(&conn, "kbank", "Savings").unwrap();
        let mut input = reconcile_input("kbank", Some(&pocket.id), 50_000);
        input.resolution = Some(income_resolution(50_000, true));
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(
            archive_pocket(&conn, &pocket.id).unwrap_err(),
            "pocket_not_empty"
        );

        let mut empty = reconcile_input("kbank", Some(&pocket.id), 0);
        empty.resolution = Some(spending_resolution(50_000));
        reconcile_balance(&conn, &empty).unwrap();
        archive_pocket(&conn, &pocket.id).unwrap();

        let payload = build_wallets(&conn).unwrap();
        let kbank = payload
            .wallets
            .iter()
            .find(|wallet| wallet.account.id == "kbank")
            .unwrap();
        assert!(kbank.pockets.is_empty());
        // The main part was never checked, so once its only pocket is hidden the wallet is unknown.
        assert_eq!(kbank.balance_satang, None);
        assert!(!kbank.is_complete);
        cleanup(&path);
    }

    #[test]
    fn a_pocket_with_money_still_scheduled_cannot_be_archived() {
        let (conn, path) = temp_db();
        let transfer_in = |pocket: &str, date: String, frequency: Option<&str>| RecordInput {
            id: None,
            kind: "transfer".into(),
            amount_satang: 10_000,
            local_date: date,
            local_time: None,
            account_id: Some("kbank".into()),
            category_id: None,
            payee_raw: None,
            note: None,
            tag_ids: Vec::new(),
            recurring_frequency: frequency.map(str::to_string),
            pocket_id: None,
            to_account_id: Some("kbank".into()),
            to_pocket_id: Some(pocket.to_string()),
            counts_as_income: true,
        };
        let tomorrow = (Local::now() + Duration::days(1)).format("%Y-%m-%d").to_string();

        // A transfer dated tomorrow would land in the hidden pocket on its day.
        let future = create_pocket(&conn, "kbank", "Trip").unwrap();
        upsert_record(&conn, &transfer_in(&future.id, tomorrow, None)).unwrap();
        assert_eq!(
            archive_pocket(&conn, &future.id).unwrap_err(),
            "pocket_has_scheduled"
        );

        // A monthly rule into the pocket keeps posting after today.
        let monthly = create_pocket(&conn, "kbank", "Rent").unwrap();
        let posted = upsert_record(&conn, &transfer_in(&monthly.id, today(), Some("monthly"))).unwrap();
        upsert_record(
            &conn,
            &RecordInput {
                kind: "transfer".into(),
                pocket_id: Some(monthly.id.clone()),
                to_pocket_id: None,
                ..transfer_in(&monthly.id, today(), None)
            },
        )
        .unwrap();
        assert!(posted.recurring_rule_id.is_some());
        assert_eq!(
            archive_pocket(&conn, &monthly.id).unwrap_err(),
            "pocket_has_scheduled"
        );
        cleanup(&path);
    }

    #[test]
    fn reconcile_needs_a_resolution_that_matches_the_direction() {
        let (conn, path) = temp_db();
        reconcile_balance(&conn, &reconcile_input("kbank", None, 100_000)).unwrap();

        assert_eq!(
            reconcile_balance(&conn, &reconcile_input("kbank", None, 90_000)).unwrap_err(),
            "resolution_required"
        );

        let mut wrong = reconcile_input("kbank", None, 90_000);
        wrong.resolution = Some(income_resolution(10_000, true));
        assert_eq!(
            reconcile_balance(&conn, &wrong).unwrap_err(),
            "resolution_kind_invalid"
        );

        let mut negative = reconcile_input("kbank", None, -1);
        negative.resolution = None;
        assert_eq!(
            reconcile_balance(&conn, &negative).unwrap_err(),
            "negative_balance"
        );
        cleanup(&path);
    }

    #[test]
    fn a_transfer_between_the_same_slot_is_rejected() {
        let (conn, path) = temp_db();
        let input = RecordInput {
            id: None,
            kind: "transfer".to_string(),
            amount_satang: 1_000,
            local_date: "2026-01-02".to_string(),
            local_time: None,
            account_id: Some("kbank".to_string()),
            category_id: None,
            payee_raw: None,
            note: None,
            tag_ids: Vec::new(),
            recurring_frequency: None,
            pocket_id: None,
            to_account_id: Some("kbank".to_string()),
            to_pocket_id: None,
            counts_as_income: true,
        };
        assert_eq!(
            upsert_record(&conn, &input).unwrap_err(),
            "transfer_same_slot"
        );
        cleanup(&path);
    }

    #[test]
    fn pocket_names_are_trimmed_limited_and_unique_per_wallet() {
        let (conn, path) = temp_db();
        let pocket = create_pocket(&conn, "kbank", "  Savings  ").unwrap();
        assert_eq!(pocket.name, "Savings");
        assert_eq!(pocket.balance_satang, Some(0));

        assert_eq!(
            create_pocket(&conn, "kbank", " ").unwrap_err(),
            "pocket_name_invalid"
        );
        assert_eq!(
            create_pocket(&conn, "kbank", &"x".repeat(41)).unwrap_err(),
            "pocket_name_invalid"
        );
        assert_eq!(
            create_pocket(&conn, "kbank", "sAvInGs").unwrap_err(),
            "pocket_name_taken"
        );
        // Another wallet may reuse the name.
        assert!(create_pocket(&conn, "scb", "Savings").is_ok());

        let renamed = rename_pocket(&conn, &pocket.id, "Trip").unwrap();
        assert_eq!(renamed.name, "Trip");
        assert_eq!(rename_pocket(&conn, "nope", "Trip").unwrap_err(), "unknown_pocket");
        cleanup(&path);
    }

    #[test]
    fn wallets_sort_by_known_balance_then_name_and_list_the_rest() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_anchor(&conn, "scb", None, 300_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        // TrueMoney has activity, but no check yet, so it comes last with no balance.
        upsert_record(
            &conn,
            &RecordInput {
                id: None,
                kind: "spending".to_string(),
                amount_satang: 900,
                local_date: "2026-01-02".to_string(),
                local_time: None,
                account_id: Some("truemoney".to_string()),
                category_id: None,
                payee_raw: None,
                note: None,
                tag_ids: Vec::new(),
                recurring_frequency: None,
                pocket_id: None,
                to_account_id: None,
                to_pocket_id: None,
                counts_as_income: true,
            },
        )
        .unwrap();

        let payload = build_wallets(&conn).unwrap();
        let ids: Vec<&str> = payload
            .wallets
            .iter()
            .map(|wallet| wallet.account.id.as_str())
            .collect();
        assert_eq!(ids, ["scb", "kbank", "truemoney"]);
        assert_eq!(payload.total_assets_satang, 400_000);
        assert_eq!(payload.unset_count, 1);
        assert!(payload
            .available_accounts
            .iter()
            .any(|account| account.id == "cash"));
        assert!(!payload
            .available_accounts
            .iter()
            .any(|account| account.kind == "card"));
        cleanup(&path);
    }

    #[test]
    fn the_wallet_migration_is_idempotent_and_stamps_old_records_as_income() {
        let (conn, path) = temp_db();
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, created_at, updated_at)
             VALUES ('old', 'income', 5000, '2026-01-01', '2026-01-01T10:00:00+07:00', '2026-01-01T10:00:00+07:00')",
            [],
        )
        .unwrap();
        // Make the database look like one saved before wallets existed.
        conn.execute_batch(
            "ALTER TABLE records DROP COLUMN pocket_id;
             ALTER TABLE records DROP COLUMN to_account_id;
             ALTER TABLE records DROP COLUMN to_pocket_id;
             ALTER TABLE records DROP COLUMN counts_as_income;
             DROP TABLE pockets;
             DROP TABLE balance_anchors;",
        )
        .unwrap();
        drop(conn);

        let _conn = init_db(&path).expect("migrate old database");
        let conn = init_db(&path).expect("migrate again");
        let counts: i64 = conn
            .query_row("SELECT counts_as_income FROM records WHERE id = 'old'", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(counts, 1);
        cleanup(&path);
    }
}
