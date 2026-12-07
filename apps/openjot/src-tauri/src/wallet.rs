//! Wallets, pockets and balances.
//!
//! A Wallet is one money app, bank or investment app the person uses (a row of `accounts`
//! whose kind is bank, wallet, cash or invest). A Pocket is a named sub-group inside a Wallet;
//! money in no pocket is the Wallet's main part. Every balance belongs to a slot, (account,
//! pocket), and is carried forward from the slot's latest Balance check (an anchor): "on
//! <date>, at <set_at>, this slot held X". Without an anchor a slot's balance is unknown,
//! never 0. An investment app's main slot is its cash, and it counts only once it is in use;
//! its holdings are valued from their newest price (holdings.rs, ADR 0014).
//!
//! See docs/adr/0009-wallet-balances-count-forward-from-a-balance-check.md.

use std::collections::HashSet;

use chrono::{DateTime, Duration, Local};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::cards::is_card_kind;
use crate::db::{
    ensure_pocket_belongs, list_accounts, upsert_record, Account, RecordInput, RecordItem,
};
use crate::holdings::{holdings_for_account, HoldingItem};

/// ADR 0020 section 3: a statement line moves a slot only when a card is one of its two sides.
const COUNTED_RECORD: &str = "(records.source != 'pdf_statement' OR EXISTS (
    SELECT 1 FROM accounts card WHERE card.kind = 'card'
    AND card.id IN (records.account_id, records.to_account_id)))";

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
    /// One of the category icon keys, or `None` to follow the wallet's default.
    pub icon: Option<String>,
    /// `#RRGGBB`, or `None` to follow the wallet account's colour.
    pub color: Option<String>,
    /// The last four digits of the account numbers learned for this pocket (ADR 0018).
    #[serde(default)]
    pub account_last4s: Vec<String>,
    pub balance_satang: Option<i64>,
    pub checked_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WalletItem {
    pub account: Account,
    /// The sum of the wallet's known slots and known holding values, or `None` when none is
    /// known.
    pub balance_satang: Option<i64>,
    /// True when every counted slot and every holding is known.
    pub is_complete: bool,
    pub main: SlotBalance,
    /// True when the main slot counts. On an investment app it is the cash slot, which
    /// counts only once it is in use; on every other kind it always counts.
    pub main_in_use: bool,
    /// The last four digits of the account numbers learned for the main slot (ADR 0018).
    #[serde(default)]
    pub account_last4s: Vec<String>,
    pub pockets: Vec<PocketItem>,
    /// The wallet's holdings, valued from their newest price.
    pub holdings: Vec<HoldingItem>,
}

/// One of the person's own account numbers, learned from a slip's masked account (ADR 0018).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnBankAccount {
    pub account_id: String,
    pub last4: String,
    /// The pocket this account's money belongs to; `None` for the wallet's main slot.
    pub pocket_id: Option<String>,
    pub seen_count: i64,
    pub first_seen_at: String,
    /// True when the person picked this account's wallet by hand. Learning never overwrites
    /// a hand-taught row's slot.
    #[serde(default)]
    pub taught_by_hand: bool,
}

/// The own account a slip's receiver digits name, when exactly one slot matches.
#[derive(Debug, Clone)]
pub struct OwnDestination {
    pub account_id: String,
    pub pocket_id: Option<String>,
    /// The person's own choice on this row, which is strong enough to recognise a transfer
    /// on its own (ADR 0018).
    pub taught_by_hand: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WalletsPayload {
    pub total_assets_satang: i64,
    /// The known holding values of the listed wallets.
    pub invested_satang: i64,
    /// What is owed on the listed card wallets: their known balances with the sign flipped,
    /// so it is negative when the cards are in credit overall (ADR 0020 section 4).
    pub owed_satang: i64,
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
    /// True for an anchor the engine wrote to keep a balance it already showed (ADR 0020
    /// section 5). It never moves "last checked" or a check's window.
    #[serde(default)]
    pub kept: bool,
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
    pub icon: Option<String>,
    pub color: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReconcileBalanceInput {
    pub account_id: String,
    pub pocket_id: Option<String>,
    pub actual_satang: i64,
    pub local_date: String,
    pub resolution: Option<BalanceResolution>,
    /// Debts the difference pays back, when it is money coming in (ADR 0013).
    #[serde(default)]
    pub paybacks: Vec<ReconcilePayback>,
    /// The computed balance the person was shown (ADR 0021). `None` skips the check.
    #[serde(default)]
    pub expected_satang: Option<i64>,
    /// The transfer's counterpart slot was already confirmed in this session (ADR 0021).
    #[serde(default)]
    pub counterpart_already_checked: bool,
    /// The id the adjustment record takes (ADR 0021). Refused with `adjustment_id_taken` when a
    /// record already has it.
    #[serde(default)]
    pub adjustment_id: Option<String>,
    /// Adjustments this session's steps wrote on the transfer's counterpart (ADR 0021): shrunk by
    /// the transfer when the counterpart was already confirmed.
    #[serde(default)]
    pub counterpart_adjustment_ids: Vec<String>,
}

/// One debt a balance check settles: at most its outstanding amount.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReconcilePayback {
    pub debt_id: String,
    pub amount_satang: i64,
}

/// The selections ReconcileSheet starts from, learned from the last 90 days of records.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReconcileGuess {
    pub spending_category_id: Option<String>,
    pub income_category_id: Option<String>,
    pub counterpart_account_id: Option<String>,
    pub counterpart_pocket_id: Option<String>,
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
    /// Set on a buy: the money left the source slot and became units of this holding, so the
    /// target side moves no slot at all (ADR 0017).
    pub to_holding_id: Option<String>,
}

pub(crate) fn is_wallet_kind(kind: &str) -> bool {
    matches!(kind, "bank" | "wallet" | "cash" | "invest") || is_card_kind(kind)
}

/// A record counts for an anchor when it is on a later local date, or on the anchor's
/// date but created after the check. Stamps are compared as parsed instants, not strings,
/// because records and anchors may carry different offsets.
pub(crate) fn counts_from(anchor: &BalanceAnchor, movement: &LedgerMovement) -> bool {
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
                // A buy's target side is the holding, not a slot of the wallet (ADR 0017).
                if movement.to_holding_id.is_none() && target == slot {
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

/// `set_at` moved to one millisecond after `stamp` when it does not come after it already.
fn set_after(set_at: DateTime<Local>, stamp: Option<&str>) -> DateTime<Local> {
    match stamp.and_then(|s| DateTime::parse_from_rfc3339(s).ok()) {
        Some(parsed) if set_at.to_utc() <= parsed.to_utc() => {
            parsed.with_timezone(&Local) + Duration::milliseconds(1)
        }
        _ => set_at,
    }
}

/// The anchor with the latest instant for one slot, of either kind, or `None` when it was
/// never checked. A slot's balance counts forward from it (ADR 0020 section 5).
pub fn latest_anchor(
    conn: &Connection,
    account_id: &str,
    pocket_id: Option<&str>,
) -> Result<Option<BalanceAnchor>, String> {
    latest_anchor_of(conn, account_id, pocket_id, false)
}

/// The latest anchor the person checked, skipping the kept anchors. "Last checked" and a later
/// check's window read this one (ADR 0020 section 5).
pub fn latest_checked_anchor(
    conn: &Connection,
    account_id: &str,
    pocket_id: Option<&str>,
) -> Result<Option<BalanceAnchor>, String> {
    latest_anchor_of(conn, account_id, pocket_id, true)
}

fn latest_anchor_of(
    conn: &Connection,
    account_id: &str,
    pocket_id: Option<&str>,
    checked_only: bool,
) -> Result<Option<BalanceAnchor>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, account_id, pocket_id, balance_satang, local_date, set_at, kept
             FROM balance_anchors
             WHERE account_id = ?1 AND pocket_id IS ?2 AND (?3 = 0 OR kept = 0)",
        )
        .map_err(|e| format!("prepare anchors: {e}"))?;
    let rows = stmt
        .query_map(params![account_id, pocket_id, checked_only], |r| {
            Ok(BalanceAnchor {
                id: r.get(0)?,
                account_id: r.get(1)?,
                pocket_id: r.get(2)?,
                balance_satang: r.get(3)?,
                local_date: r.get(4)?,
                set_at: r.get(5)?,
                kept: r.get::<_, i64>(6)? != 0,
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
        .prepare(&format!(
            "SELECT kind, amount_satang, local_date, created_at, account_id, pocket_id,
                    to_account_id, to_pocket_id, to_holding_id
             FROM records
             WHERE (account_id = ?1 OR to_account_id = ?1) AND {COUNTED_RECORD}"
        ))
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
                to_holding_id: r.get(8)?,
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
    let checked_at =
        latest_checked_anchor(conn, account_id, pocket_id)?.map(|checked| checked.set_at);
    Ok(SlotBalance {
        balance_satang: Some(balance_forward(&anchor, &movements, account_id, pocket_id, &today)),
        checked_at,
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
            "SELECT id, account_id, name, sort_order, archived, created_at, icon, color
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
                icon: r.get(6)?,
                color: r.get(7)?,
            })
        })
        .map_err(|e| format!("query pockets: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

fn pocket_by_id(conn: &Connection, id: &str) -> Result<Option<PocketExport>, String> {
    conn.query_row(
        "SELECT id, account_id, name, sort_order, archived, created_at, icon, color
         FROM pockets WHERE id = ?1",
        params![id],
        |r| {
            Ok(PocketExport {
                id: r.get(0)?,
                account_id: r.get(1)?,
                name: r.get(2)?,
                sort_order: r.get(3)?,
                archived: r.get::<_, i32>(4)? != 0,
                created_at: r.get(5)?,
                icon: r.get(6)?,
                color: r.get(7)?,
            })
        },
    )
    .optional()
    .map_err(|e| format!("query pocket: {e}"))
}

/// How many times one own account has been seen, as a live import or a re-parse counts it.
#[derive(Debug, Clone, Copy)]
pub enum SeenMode {
    /// A new slip was imported: one more sighting.
    Increment(i64),
    /// A re-parse read every stored slip, so the largest total wins and a second pass does
    /// not inflate the count.
    AtLeast(i64),
}

/// The three bullets the Wallet sheet draws before an account's last four digits.
pub fn masked_account(last4: &str) -> String {
    format!("•••{last4}")
}

fn own_accounts(conn: &Connection, where_sql: &str, param: &str) -> Result<Vec<OwnBankAccount>, String> {
    let mut stmt = conn
        .prepare(&format!(
            "SELECT account_id, last4, pocket_id, seen_count, first_seen_at, taught_by_hand
             FROM own_bank_accounts WHERE {where_sql}
             ORDER BY first_seen_at, last4"
        ))
        .map_err(|e| format!("prepare own accounts: {e}"))?;
    let rows = stmt
        .query_map(params![param], |r| {
            Ok(OwnBankAccount {
                account_id: r.get(0)?,
                last4: r.get(1)?,
                pocket_id: r.get(2)?,
                seen_count: r.get(3)?,
                first_seen_at: r.get(4)?,
                taught_by_hand: r.get::<_, i32>(5)? != 0,
            })
        })
        .map_err(|e| format!("query own accounts: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

/// Every own account the app has learned, for the backup.
pub fn list_own_bank_accounts(conn: &Connection) -> Result<Vec<OwnBankAccount>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT account_id, last4, pocket_id, seen_count, first_seen_at, taught_by_hand
             FROM own_bank_accounts
             ORDER BY account_id, first_seen_at, last4",
        )
        .map_err(|e| format!("prepare own accounts: {e}"))?;
    let rows = stmt
        .query_map([], |r| {
            Ok(OwnBankAccount {
                account_id: r.get(0)?,
                last4: r.get(1)?,
                pocket_id: r.get(2)?,
                seen_count: r.get(3)?,
                first_seen_at: r.get(4)?,
                taught_by_hand: r.get::<_, i32>(5)? != 0,
            })
        })
        .map_err(|e| format!("query own accounts: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

fn account_last4s_for_slot(
    conn: &Connection,
    account_id: &str,
    pocket_id: Option<&str>,
) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT last4 FROM own_bank_accounts
             WHERE account_id = ?1 AND pocket_id IS ?2
             ORDER BY first_seen_at, last4",
        )
        .map_err(|e| format!("prepare slot accounts: {e}"))?;
    let rows = stmt
        .query_map(params![account_id, pocket_id], |r| r.get::<_, String>(0))
        .map_err(|e| format!("query slot accounts: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

/// The pocket a known own account's money belongs to, or `None` when the account is unknown.
pub fn own_pocket_for(
    conn: &Connection,
    account_id: &str,
    last4: &str,
) -> Result<Option<Option<String>>, String> {
    conn.query_row(
        "SELECT pocket_id FROM own_bank_accounts WHERE account_id = ?1 AND last4 = ?2",
        params![account_id, last4],
        |r| r.get(0),
    )
    .optional()
    .map_err(|e| format!("read own account: {e}"))
}

/// The one own account a transfer's receiver can be, when the last four digits name exactly
/// one slot other than the source. Two matches (the same digits at two wallets) are
/// ambiguous and give no guess (ADR 0018).
pub fn destination_for_last4(
    conn: &Connection,
    last4: &str,
    source_account: Option<&str>,
    source_pocket: Option<&str>,
) -> Result<Option<OwnDestination>, String> {
    let matches = own_accounts(conn, "last4 = ?1", last4)?;
    let candidates: Vec<OwnDestination> = matches
        .into_iter()
        .filter(|row| {
            !(source_account == Some(row.account_id.as_str())
                && source_pocket == row.pocket_id.as_deref())
        })
        .map(|row| OwnDestination {
            account_id: row.account_id,
            pocket_id: row.pocket_id,
            taught_by_hand: row.taught_by_hand,
        })
        .collect();
    if candidates.len() == 1 {
        Ok(candidates.into_iter().next())
    } else {
        Ok(None)
    }
}

/// True when this account is the wallet's first learned one, which always stays on the main
/// slot. Ties on the stamp use the digits, so an import of two accounts at once is stable.
fn is_first_account(
    conn: &Connection,
    account_id: &str,
    last4: &str,
    first_seen_at: &str,
) -> Result<bool, String> {
    let earlier: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM own_bank_accounts
             WHERE account_id = ?1
               AND (first_seen_at < ?2 OR (first_seen_at = ?2 AND last4 < ?3))",
            params![account_id, first_seen_at, last4],
            |r| r.get(0),
        )
        .map_err(|e| format!("check first account: {e}"))?;
    Ok(earlier == 0)
}

/// Moves a wallet's slip records that belong to a newly created pocket. Only records the
/// person never saved by hand move: `is_reviewed` is the app's marker for a hand edit.
fn move_records_into_pocket(
    conn: &Connection,
    account_id: &str,
    last4: &str,
    pocket_id: &str,
    now: &str,
) -> Result<(), String> {
    conn.execute(
        "UPDATE records SET pocket_id = ?3, updated_at = ?4
         WHERE account_id = ?1 AND pocket_id IS NULL
           AND source LIKE 'slip%' AND is_reviewed = 0
           AND (sender_acct_last4 = ?2 OR (kind = 'income' AND receiver_acct_last4 = ?2))",
        params![account_id, last4, pocket_id, now],
    )
    .map_err(|e| format!("move records to pocket: {e}"))?;
    conn.execute(
        "UPDATE records SET to_pocket_id = ?3, updated_at = ?4
         WHERE kind = 'transfer' AND to_account_id = ?1 AND to_pocket_id IS NULL
           AND to_holding_id IS NULL AND source LIKE 'slip%' AND is_reviewed = 0
           AND receiver_acct_last4 = ?2",
        params![account_id, last4, pocket_id, now],
    )
    .map_err(|e| format!("move transfers to pocket: {e}"))?;
    Ok(())
}

/// Fills in the destination of a transfer whose receiver digits now name an own account.
/// Only a record already stored as a transfer and never saved by hand is touched, never a
/// spending record and never a destination the person filed themselves (ADR 0018).
fn backfill_transfers(
    conn: &Connection,
    account_id: &str,
    last4: &str,
    pocket_id: Option<&str>,
    now: &str,
) -> Result<(), String> {
    conn.execute(
        "UPDATE records SET to_account_id = ?1, to_pocket_id = ?2, updated_at = ?5
         WHERE kind = 'transfer' AND to_account_id IS NULL AND to_holding_id IS NULL
           AND source LIKE 'slip%' AND is_reviewed = 0 AND receiver_acct_last4 = ?3
           AND NOT (COALESCE(account_id, '') = ?1 AND COALESCE(pocket_id, '') = ?4)",
        params![account_id, pocket_id, last4, pocket_id.unwrap_or(""), now],
    )
    .map_err(|e| format!("backfill transfer destination: {e}"))?;
    Ok(())
}

/// The pocket the learner should attach an account to: an existing pocket with the masked
/// name is reused, so a name clash never fails an import. A disabled wallet records the
/// digits but gets no new pocket, and an auto-made pocket starts with no balance check so
/// the app never claims the account holds 0 (ADR 0018).
fn pocket_for_account_number(
    conn: &Connection,
    account_id: &str,
    last4: &str,
) -> Result<Option<String>, String> {
    let name = masked_account(last4);
    let existing: Option<String> = conn
        .query_row(
            "SELECT id FROM pockets
             WHERE account_id = ?1 AND archived = 0 AND lower(name) = lower(?2)
             ORDER BY sort_order LIMIT 1",
            params![account_id, name],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("find pocket for account: {e}"))?;
    if let Some(id) = existing {
        return Ok(Some(id));
    }
    let enabled: bool = conn
        .query_row(
            "SELECT enabled FROM accounts WHERE id = ?1",
            params![account_id],
            |r| r.get::<_, i32>(0).map(|enabled| enabled != 0),
        )
        .map_err(|e| format!("read wallet enabled: {e}"))?;
    if !enabled {
        return Ok(None);
    }
    Ok(Some(insert_auto_pocket(conn, account_id, &name)?.id))
}

/// Learns one own account from an imported or re-parsed slip and returns the pocket its
/// money belongs to. The wallet's first account stays on the main slot; every other account
/// gets a pocket named after its digits once it has been seen twice (ADR 0018). Pocket
/// creation, record moving and backfill are hints: a failure is logged and the digits still
/// land on the row, so an import never fails because of a learned account.
pub fn learn_own_account(
    conn: &Connection,
    account_id: &str,
    last4: &str,
    sights: SeenMode,
    now: &str,
) -> Result<Option<String>, String> {
    if account_id.is_empty() || last4.len() != 4 {
        return Ok(None);
    }
    let existing: Option<(Option<String>, i64, String, bool)> = conn
        .query_row(
            "SELECT pocket_id, seen_count, first_seen_at, taught_by_hand
             FROM own_bank_accounts WHERE account_id = ?1 AND last4 = ?2",
            params![account_id, last4],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get::<_, i32>(3)? != 0)),
        )
        .optional()
        .map_err(|e| format!("read own account: {e}"))?;

    match existing {
        Some((pocket_id, seen_count, first_seen_at, taught_by_hand)) => {
            let was_main = pocket_id.is_none();
            let next_seen = match sights {
                SeenMode::Increment(by) => seen_count + by,
                SeenMode::AtLeast(count) => seen_count.max(count),
            };
            // The person's own choice is never overwritten by a slip.
            let mut pocket = pocket_id;
            if !taught_by_hand
                && pocket.is_none()
                && next_seen >= 2
                && !is_first_account(conn, account_id, last4, &first_seen_at)?
            {
                pocket = match pocket_for_account_number(conn, account_id, last4) {
                    Ok(pocket) => pocket,
                    Err(error) => {
                        eprintln!("own-account pocket skipped: {error}");
                        None
                    }
                };
            }
            conn.execute(
                "UPDATE own_bank_accounts SET pocket_id = ?3, seen_count = ?4
                 WHERE account_id = ?1 AND last4 = ?2",
                params![account_id, last4, pocket, next_seen],
            )
            .map_err(|e| format!("update own account: {e}"))?;
            if !taught_by_hand
                && let Some(ref created) = pocket
                && was_main
            {
                if let Err(error) = move_records_into_pocket(conn, account_id, last4, created, now) {
                    eprintln!("own-account record move skipped: {error}");
                }
                if let Err(error) = backfill_transfers(conn, account_id, last4, Some(created), now) {
                    eprintln!("own-account backfill skipped: {error}");
                }
            }
            Ok(pocket)
        }
        None => {
            let first_account: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM own_bank_accounts WHERE account_id = ?1",
                    params![account_id],
                    |r| r.get(0),
                )
                .map_err(|e| format!("count own accounts: {e}"))?;
            let sightings = match sights {
                SeenMode::Increment(by) => by,
                SeenMode::AtLeast(count) => count,
            };
            let pocket = if first_account > 0 && sightings >= 2 {
                match pocket_for_account_number(conn, account_id, last4) {
                    Ok(pocket) => pocket,
                    Err(error) => {
                        eprintln!("own-account pocket skipped: {error}");
                        None
                    }
                }
            } else {
                None
            };
            conn.execute(
                "INSERT INTO own_bank_accounts (account_id, last4, pocket_id, seen_count, first_seen_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![account_id, last4, pocket, sightings, now],
            )
            .map_err(|e| format!("insert own account: {e}"))?;
            if let Some(ref created) = pocket
                && let Err(error) = move_records_into_pocket(conn, account_id, last4, created, now) {
                    eprintln!("own-account record move skipped: {error}");
                }
            if let Err(error) = backfill_transfers(conn, account_id, last4, pocket.as_deref(), now) {
                eprintln!("own-account backfill skipped: {error}");
            }
            Ok(pocket)
        }
    }
}

/// A hand edit sets the destination, so its choice wins over an earlier guess: the row is
/// marked as the person's own, every other wallet row with the same digits is dropped so no
/// stale ambiguity remains, and the count is left alone. Only the record being saved is
/// moved: earlier records keep the slot the person already filed them in.
pub fn teach_own_account(
    conn: &Connection,
    account_id: &str,
    last4: &str,
    pocket_id: Option<&str>,
    now: &str,
) -> Result<(), String> {
    if account_id.is_empty() || last4.len() != 4 {
        return Ok(());
    }
    // A card never learns an account number (ADR 0020 section 2).
    if crate::cards::is_card_account(conn, account_id)? {
        return Ok(());
    }
    let existed: bool = conn
        .query_row(
            "SELECT 1 FROM own_bank_accounts WHERE account_id = ?1 AND last4 = ?2",
            params![account_id, last4],
            |_| Ok(true),
        )
        .optional()
        .map_err(|e| format!("read own account: {e}"))?
        .unwrap_or(false);
    // The person's explicit choice wins over every learned guess for these digits.
    conn.execute(
        "DELETE FROM own_bank_accounts WHERE last4 = ?1 AND account_id <> ?2",
        params![last4, account_id],
    )
    .map_err(|e| format!("replace own account: {e}"))?;
    conn.execute(
        "INSERT INTO own_bank_accounts
             (account_id, last4, pocket_id, seen_count, first_seen_at, taught_by_hand)
         VALUES (?1, ?2, ?3, 1, ?4, 1)
         ON CONFLICT(account_id, last4) DO UPDATE SET
             pocket_id = excluded.pocket_id, taught_by_hand = 1",
        params![account_id, last4, pocket_id, now],
    )
    .map_err(|e| format!("teach own account: {e}"))?;
    if !existed {
        backfill_transfers(conn, account_id, last4, pocket_id, now)?;
    }
    Ok(())
}

/// True when a record moves money on the wallet's main slot: a spending or income record
/// from the account with no pocket, or a transfer from or to it with no pocket on that side.
/// Card-statement lines are already left out by `movements_for_account`.
fn main_slot_used(conn: &Connection, account_id: &str) -> Result<bool, String> {
    Ok(movements_for_account(conn, account_id)?
        .iter()
        .any(|movement| match movement.kind.as_str() {
            "spending" | "income" => {
                movement.account_id.as_deref() == Some(account_id) && movement.pocket_id.is_none()
            }
            "transfer" => {
                (movement.account_id.as_deref() == Some(account_id) && movement.pocket_id.is_none())
                    // A buy's target side is the holding, so only its source slot uses money.
                    || (movement.to_holding_id.is_none()
                        && movement.to_account_id.as_deref() == Some(account_id)
                        && movement.to_pocket_id.is_none())
            }
            _ => false,
        }))
}

/// The wallets the person has activity on, sorted by known balance, then name.
pub fn build_wallets(conn: &Connection) -> Result<WalletsPayload, String> {
    let accounts = list_accounts(conn)?;
    let record_accounts = distinct_accounts(
        conn,
        &format!(
            "SELECT DISTINCT account_id FROM records WHERE account_id IS NOT NULL AND {COUNTED_RECORD}
             UNION SELECT DISTINCT to_account_id FROM records WHERE to_account_id IS NOT NULL AND {COUNTED_RECORD}"
        ),
    )?;
    let anchor_accounts = distinct_accounts(conn, "SELECT DISTINCT account_id FROM balance_anchors")?;
    let pocket_accounts = distinct_accounts(conn, "SELECT DISTINCT account_id FROM pockets")?;
    let holding_accounts = distinct_accounts(conn, "SELECT DISTINCT account_id FROM holdings")?;

    let mut wallets = Vec::new();
    let mut shown: HashSet<String> = HashSet::new();
    for account in &accounts {
        if !is_wallet_kind(&account.kind) {
            continue;
        }
        let has_activity = record_accounts.contains(&account.id)
            || anchor_accounts.contains(&account.id)
            || pocket_accounts.contains(&account.id)
            || holding_accounts.contains(&account.id);
        if !account.enabled || !has_activity {
            continue;
        }

        let holdings = holdings_for_account(conn, &account.id)?;
        let main = slot_balance(conn, &account.id, None)?;
        // An investment app's main slot is its cash, which many apps never have. It counts
        // only once it is in use, so an untouched cash slot never asks for a balance.
        let main_in_use = account.kind != "invest"
            || main.checked_at.is_some()
            || main_slot_used(conn, &account.id)?;

        let mut known_total = 0i64;
        let mut known_any = false;
        let mut is_complete = true;
        if main_in_use {
            match main.balance_satang {
                Some(value) => {
                    known_total += value;
                    known_any = true;
                }
                None => is_complete = false,
            }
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
            let pocket_last4s =
                account_last4s_for_slot(conn, &account.id, Some(&row.id))?;
            pockets.push(PocketItem {
                id: row.id,
                account_id: row.account_id,
                name: row.name,
                sort_order: row.sort_order,
                archived: row.archived,
                icon: row.icon,
                color: row.color,
                account_last4s: pocket_last4s,
                balance_satang: slot.balance_satang,
                checked_at: slot.checked_at,
            });
        }

        // A holding with an unknown value leaves the wallet incomplete but keeps the value
        // the wallet does know; every counted slot must be known too.
        for holding in &holdings {
            match holding.value_satang {
                Some(value) => {
                    known_total += value;
                    known_any = true;
                }
                None => is_complete = false,
            }
        }

        shown.insert(account.id.clone());
        wallets.push(WalletItem {
            account: account.clone(),
            balance_satang: known_any.then_some(known_total),
            is_complete,
            main,
            main_in_use,
            account_last4s: account_last4s_for_slot(conn, &account.id, None)?,
            pockets,
            holdings,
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
    let invested_satang = wallets
        .iter()
        .flat_map(|wallet| &wallet.holdings)
        .filter_map(|holding| holding.value_satang)
        .sum();
    let owed_satang = -wallets
        .iter()
        .filter(|wallet| is_card_kind(&wallet.account.kind))
        .filter_map(|wallet| wallet.balance_satang)
        .sum::<i64>();
    let unset_count = wallets.iter().filter(|wallet| !wallet.is_complete).count() as u32;
    let available_accounts = accounts
        .into_iter()
        .filter(|account| is_wallet_kind(&account.kind) && !shown.contains(&account.id))
        .collect();

    Ok(WalletsPayload {
        total_assets_satang,
        invested_satang,
        owed_satang,
        unset_count,
        wallets,
        available_accounts,
    })
}

pub fn list_all_pockets(conn: &Connection) -> Result<Vec<PocketExport>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, account_id, name, sort_order, archived, created_at, icon, color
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
                icon: r.get(6)?,
                color: r.get(7)?,
            })
        })
        .map_err(|e| format!("query pockets: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

pub fn list_all_anchors(conn: &Connection) -> Result<Vec<BalanceAnchor>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, account_id, pocket_id, balance_satang, local_date, set_at, kept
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
                kept: r.get::<_, i64>(6)? != 0,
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

/// A pocket's icon is one of the category icon keys: 1–32 characters of `[a-z0-9-]`,
/// or `None` to follow the wallet's default.
fn clean_pocket_icon(icon: Option<&str>) -> Result<Option<String>, String> {
    let Some(raw) = icon else {
        return Ok(None);
    };
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.chars().count() > 32
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
    {
        return Err("invalid_icon".to_string());
    }
    Ok(Some(trimmed.to_string()))
}

/// A pocket's colour is `#RRGGBB`, or `None` to follow the wallet account's colour.
fn clean_pocket_color(color: Option<&str>) -> Result<Option<String>, String> {
    let Some(raw) = color else {
        return Ok(None);
    };
    let trimmed = raw.trim();
    let valid = trimmed.len() == 7
        && trimmed.starts_with('#')
        && trimmed[1..].chars().all(|c| c.is_ascii_hexdigit());
    if !valid {
        return Err("invalid_color".to_string());
    }
    Ok(Some(trimmed.to_string()))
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
    icon: Option<&str>,
    color: Option<&str>,
) -> Result<PocketItem, String> {
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin pocket insert: {e}"))?;
    let pocket = insert_pocket(&tx, account_id, name, icon, color)?;
    tx.commit()
        .map_err(|e| format!("commit pocket insert: {e}"))?;
    Ok(pocket)
}

/// The insert itself, so the own-account learner can create a pocket inside a slip's
/// transaction without opening a second one.
fn insert_pocket(
    conn: &Connection,
    account_id: &str,
    name: &str,
    icon: Option<&str>,
    color: Option<&str>,
) -> Result<PocketItem, String> {
    let (id, set_at) = insert_pocket_row(conn, account_id, name, icon, color)?;
    let local_date = set_at
        .get(..10)
        .map(str::to_string)
        .unwrap_or_else(|| Local::now().format("%Y-%m-%d").to_string());
    conn.execute(
        "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
         VALUES (?1, ?2, ?3, 0, ?4, ?5)",
        params![Uuid::now_v7().to_string(), account_id, id, local_date, set_at],
    )
    .map_err(|e| format!("insert pocket anchor: {e}"))?;
    conn.execute(
        "UPDATE accounts SET enabled = 1 WHERE id = ?1",
        params![account_id],
    )
    .map_err(|e| format!("enable wallet: {e}"))?;

    pocket_item(conn, &id)
}

/// A pocket the app made for an account number, not the person. It starts with no balance
/// check (the sheet shows Set balance), and it never enables a wallet: a disabled wallet
/// records its digits but gets no pocket (ADR 0018).
fn insert_auto_pocket(
    conn: &Connection,
    account_id: &str,
    name: &str,
) -> Result<PocketItem, String> {
    let (id, _) = insert_pocket_row(conn, account_id, name, None, None)?;
    pocket_item(conn, &id)
}

/// Writes the pocket row and returns `(id, created_at)`. The caller decides whether the
/// pocket gets a balance check.
fn insert_pocket_row(
    conn: &Connection,
    account_id: &str,
    name: &str,
    icon: Option<&str>,
    color: Option<&str>,
) -> Result<(String, String), String> {
    let account = wallet_account(conn, account_id)?;
    if is_card_kind(&account.kind) {
        return Err("card_no_pockets".to_string());
    }
    let name = clean_pocket_name(name)?;
    let icon = clean_pocket_icon(icon)?;
    let color = clean_pocket_color(color)?;
    ensure_pocket_name_free(conn, &account.id, &name, None)?;

    let id = Uuid::now_v7().to_string();
    let set_at = Local::now().to_rfc3339();
    let sort_order: i32 = conn
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM pockets WHERE account_id = ?1",
            params![account.id],
            |r| r.get(0),
        )
        .unwrap_or(0);

    conn.execute(
        "INSERT INTO pockets (id, account_id, name, sort_order, archived, created_at, icon, color)
         VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, ?7)",
        params![id, account.id, name, sort_order, set_at, icon, color],
    )
    .map_err(|e| format!("insert pocket: {e}"))?;
    Ok((id, set_at))
}

/// Reads a just-written pocket back, so a new pocket reports the same shape as every other.
fn pocket_item(conn: &Connection, id: &str) -> Result<PocketItem, String> {
    let pocket = pocket_by_id(conn, id)?.ok_or_else(|| "unknown_pocket".to_string())?;
    let slot = slot_balance(conn, &pocket.account_id, Some(id))?;
    let last4s = account_last4s_for_slot(conn, &pocket.account_id, Some(&pocket.id))?;
    Ok(PocketItem {
        id: pocket.id,
        account_id: pocket.account_id,
        name: pocket.name,
        sort_order: pocket.sort_order,
        archived: pocket.archived,
        icon: pocket.icon,
        color: pocket.color,
        account_last4s: last4s,
        balance_satang: slot.balance_satang,
        checked_at: slot.checked_at,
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
    let last4s = account_last4s_for_slot(conn, &pocket.account_id, Some(&pocket.id))?;
    Ok(PocketItem {
        id: pocket.id,
        account_id: pocket.account_id,
        name,
        sort_order: pocket.sort_order,
        archived: pocket.archived,
        icon: pocket.icon,
        color: pocket.color,
        account_last4s: last4s,
        balance_satang: slot.balance_satang,
        checked_at: slot.checked_at,
    })
}

/// Edits a pocket's name, icon and colour together.
pub fn update_pocket(
    conn: &Connection,
    id: &str,
    name: &str,
    icon: Option<&str>,
    color: Option<&str>,
) -> Result<PocketItem, String> {
    let pocket = pocket_by_id(conn, id)?.ok_or_else(|| "unknown_pocket".to_string())?;
    let name = clean_pocket_name(name)?;
    let icon = clean_pocket_icon(icon)?;
    let color = clean_pocket_color(color)?;
    ensure_pocket_name_free(conn, &pocket.account_id, &name, Some(id))?;
    conn.execute(
        "UPDATE pockets SET name = ?2, icon = ?3, color = ?4 WHERE id = ?1",
        params![id, name, icon, color],
    )
    .map_err(|e| format!("update pocket: {e}"))?;
    let slot = slot_balance(conn, &pocket.account_id, Some(id))?;
    let last4s = account_last4s_for_slot(conn, &pocket.account_id, Some(&pocket.id))?;
    Ok(PocketItem {
        id: pocket.id,
        account_id: pocket.account_id,
        name,
        sort_order: pocket.sort_order,
        archived: pocket.archived,
        icon,
        color,
        account_last4s: last4s,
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

/// Hides a wallet from the list. Its records and balance checks stay, so adding it back
/// brings the same balance with it. A wallet with money still scheduled keeps it.
pub fn remove_wallet(conn: &Connection, account_id: &str) -> Result<(), String> {
    let account = wallet_account(conn, account_id)?;
    // A card that owes money stays listed, so the debt cannot leave the total (ADR 0020 edge
    // cases). At 0, or unknown, it is removed like any wallet.
    if is_card_kind(&account.kind)
        && slot_balance(conn, &account.id, None)?
            .balance_satang
            .is_some_and(|balance| balance != 0)
    {
        return Err("card_has_balance".to_string());
    }
    let today = Local::now().format("%Y-%m-%d").to_string();
    let scheduled: i64 = conn
        .query_row(
            "SELECT
                (SELECT COUNT(*) FROM recurring_rules WHERE active = 1
                    AND (account_id = ?1 OR to_account_id = ?1))
              + (SELECT COUNT(*) FROM records WHERE local_date > ?2
                    AND (account_id = ?1 OR to_account_id = ?1))",
            params![account.id, today],
            |r| r.get(0),
        )
        .map_err(|e| format!("check wallet schedule: {e}"))?;
    if scheduled > 0 {
        return Err("wallet_has_scheduled".to_string());
    }
    conn.execute(
        "UPDATE accounts SET enabled = 0 WHERE id = ?1",
        params![account.id],
    )
    .map_err(|e| format!("remove wallet: {e}"))?;
    Ok(())
}

/// The note on the transfer that empties a removed pocket, in the app's language: it stays
/// in the ledger, so it is written the way the person reads it.
fn moved_out_note(conn: &Connection, pocket_name: &str) -> Result<String, String> {
    let language = crate::db::load_settings(conn)?.language;
    Ok(if language == "th" {
        format!("ย้ายเงินออกตอนลบ {pocket_name}")
    } else {
        format!("Moved out when {pocket_name} was removed")
    })
}

/// Hides a pocket from its wallet. An empty (or never checked) pocket is archived as before;
/// a pocket with money is first emptied into its wallet's main slot with a transfer record,
/// in the same transaction, so the money never leaves the wallet.
pub fn remove_pocket(conn: &Connection, id: &str, move_to_main: bool) -> Result<(), String> {
    let pocket = pocket_by_id(conn, id)?.ok_or_else(|| "unknown_pocket".to_string())?;
    if pocket.archived {
        return Ok(());
    }
    let slot = slot_balance(conn, &pocket.account_id, Some(id))?;
    let balance = slot.balance_satang.unwrap_or(0);
    if balance != 0 && !move_to_main {
        return Err("pocket_not_empty".to_string());
    }
    // An unchecked main slot has no balance, so the wallet total leaves it out: money moved
    // into it would drop out of Total assets until the person checks it. Ask for that first.
    if balance != 0 && slot_balance(conn, &pocket.account_id, None)?.balance_satang.is_none() {
        return Err("main_unchecked".to_string());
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

    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin pocket removal: {e}"))?;
    if balance != 0 {
        let now = Local::now();
        // A positive pocket pays its main slot; a negative one borrows from it, so the
        // pocket lands on zero and the wallet total does not move.
        let (from_pocket, to_pocket) = if balance > 0 {
            (Some(pocket.id.clone()), None)
        } else {
            (None, Some(pocket.id.clone()))
        };
        upsert_record(
            &tx,
            &RecordInput {
                out_of_budget: false,
                id: None,
                kind: "transfer".to_string(),
                amount_satang: balance.abs(),
                local_date: today,
                local_time: Some(now.format("%H:%M").to_string()),
                account_id: Some(pocket.account_id.clone()),
                category_id: None,
                payee_raw: None,
                note: Some(moved_out_note(conn, &pocket.name)?),
                tag_ids: Vec::new(),
                recurring_frequency: None,
                pocket_id: from_pocket,
                to_account_id: Some(pocket.account_id.clone()),
                to_pocket_id: to_pocket,
                to_holding_id: None,
                units: None,
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
            },
        )?;
    }
    tx.execute("UPDATE pockets SET archived = 1 WHERE id = ?1", params![id])
        .map_err(|e| format!("archive pocket: {e}"))?;
    tx.commit()
        .map_err(|e| format!("commit pocket removal: {e}"))?;
    Ok(())
}

/// The most-used active category of one kind on an account, or across every account when
/// the account has none. Ties go to the lower category id.
fn most_used_category(
    conn: &Connection,
    kind: &str,
    since: &str,
    account_id: Option<&str>,
) -> Result<Option<String>, String> {
    let lookup = |sql: &str, account: Option<&str>| -> Result<Option<String>, String> {
        let mut stmt = conn.prepare(sql).map_err(|e| format!("prepare category guess: {e}"))?;
        let row = match account {
            Some(id) => stmt
                .query_row(params![kind, since, id], |r| r.get::<_, String>(0))
                .optional(),
            None => stmt
                .query_row(params![kind, since], |r| r.get::<_, String>(0))
                .optional(),
        };
        row.map_err(|e| format!("query category guess: {e}"))
    };
    if let Some(id) = account_id {
        let on_account = lookup(
            "SELECT r.category_id
             FROM records r JOIN categories c ON c.id = r.category_id
             WHERE r.kind = ?1 AND r.local_date >= ?2 AND r.account_id = ?3 AND c.archived = 0
             GROUP BY r.category_id
             ORDER BY COUNT(*) DESC, r.category_id ASC
             LIMIT 1",
            Some(id),
        )?;
        if on_account.is_some() {
            return Ok(on_account);
        }
    }
    lookup(
        "SELECT r.category_id
         FROM records r JOIN categories c ON c.id = r.category_id
         WHERE r.kind = ?1 AND r.local_date >= ?2 AND c.archived = 0
         GROUP BY r.category_id
         ORDER BY COUNT(*) DESC, r.category_id ASC
         LIMIT 1",
        None,
    )
}

/// The account most often on the other side of this account's transfers. Moves between the
/// account's own slots and removed wallets do not count: the guess must be another wallet
/// the person can still pick.
fn most_used_transfer_counterpart(
    conn: &Connection,
    account_id: &str,
    since: &str,
) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT other FROM (
            SELECT to_account_id AS other FROM records
            WHERE kind = 'transfer' AND account_id = ?1 AND to_account_id IS NOT NULL
              AND to_account_id <> ?1 AND local_date >= ?2
            UNION ALL
            SELECT account_id AS other FROM records
            WHERE kind = 'transfer' AND to_account_id = ?1 AND account_id IS NOT NULL
              AND account_id <> ?1 AND local_date >= ?2
         ) moves
         JOIN accounts a ON a.id = moves.other
         WHERE a.enabled = 1 AND a.kind IN ('bank', 'wallet', 'cash', 'invest')
         GROUP BY other
         ORDER BY COUNT(*) DESC, other ASC
         LIMIT 1",
        params![account_id, since],
        |r| r.get::<_, String>(0),
    )
    .optional()
    .map_err(|e| format!("query transfer counterpart: {e}"))
}

/// The enabled wallet with the most records, when no transfer names a counterpart.
fn busiest_wallet(
    conn: &Connection,
    exclude_account_id: &str,
    since: &str,
) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT a.id
         FROM accounts a
         LEFT JOIN records r
           ON (r.account_id = a.id OR r.to_account_id = a.id) AND r.local_date >= ?2
         WHERE a.enabled = 1 AND a.kind IN ('bank', 'wallet', 'cash', 'invest') AND a.id != ?1
         GROUP BY a.id
         HAVING COUNT(r.id) > 0
         ORDER BY COUNT(r.id) DESC, a.id ASC
         LIMIT 1",
        params![exclude_account_id, since],
        |r| r.get::<_, String>(0),
    )
    .optional()
    .map_err(|e| format!("query busiest wallet: {e}"))
}

/// What ReconcileSheet should start from: the usual categories for this account, and the
/// usual counterpart of a transfer. Computed from the last 90 days of records.
pub fn reconcile_guess(
    conn: &Connection,
    account_id: &str,
    pocket_id: Option<&str>,
) -> Result<ReconcileGuess, String> {
    let account = wallet_account(conn, account_id)?;
    let pocket_id = pocket_id.filter(|s| !s.is_empty());
    if let Some(pocket) = pocket_id {
        ensure_pocket_belongs(conn, pocket, Some(&account.id))?;
    }
    let since = (Local::now() - Duration::days(90))
        .format("%Y-%m-%d")
        .to_string();

    let spending_category_id = most_used_category(conn, "spending", &since, Some(&account.id))?;
    let income_category_id = most_used_category(conn, "income", &since, Some(&account.id))?;
    let counterpart_account_id = match pocket_id {
        Some(_) => Some(account.id.clone()),
        None => {
            let by_transfer = most_used_transfer_counterpart(conn, &account.id, &since)?;
            match by_transfer {
                Some(id) => Some(id),
                None => busiest_wallet(conn, &account.id, &since)?,
            }
        }
    };
    Ok(ReconcileGuess {
        spending_category_id,
        income_category_id,
        counterpart_account_id,
        counterpart_pocket_id: None,
    })
}

/// The day a check adjustment's window starts from (ADR 0020 section 5): the latest checked
/// anchor dated before the check's day, so a second check on the same day carries the first
/// check's window forward. With no such anchor, the check's own day, an empty window.
fn adjustment_window_start(
    conn: &Connection,
    account_id: &str,
    pocket_id: Option<&str>,
    local_date: &str,
) -> Result<String, String> {
    let earlier: Option<String> = conn
        .query_row(
            "SELECT local_date FROM balance_anchors
             WHERE account_id = ?1 AND pocket_id IS ?2 AND kept = 0 AND local_date < ?3
             ORDER BY local_date DESC, set_at DESC LIMIT 1",
            params![account_id, pocket_id, local_date],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("read adjustment window: {e}"))?;
    Ok(earlier.unwrap_or_else(|| local_date.to_string()))
}

/// Writes a check's adjustment and the window it explains (ADR 0020 section 5).
fn write_adjustment(
    conn: &Connection,
    adjustment: &RecordInput,
    adjusts_since: &str,
) -> Result<RecordItem, String> {
    let record = upsert_record(conn, adjustment)?;
    conn.execute(
        "UPDATE records SET adjusts_since = ?2 WHERE id = ?1",
        params![record.id, adjusts_since],
    )
    .map_err(|e| format!("record adjustment window: {e}"))?;
    Ok(record)
}

/// Shrinks the adjustments a session's steps wrote on a transfer's counterpart (ADR 0021),
/// oldest first, each by at most its own amount and all together by at most the transfer. A
/// record that is gone, is on another slot or day, is not a check adjustment of the transfer's
/// kind, or carries debt links is passed over. Only the listed ids are touched.
fn shrink_counterpart_adjustments(
    conn: &Connection,
    ids: &[String],
    counterpart: &str,
    counterpart_pocket: Option<&str>,
    kind: &str,
    local_date: &str,
    transfer: i64,
) -> Result<(), String> {
    let mut found: Vec<(String, i64, String)> = Vec::new();
    for id in ids {
        let row: Option<(String, i64, String)> = conn
            .query_row(
                "SELECT id, amount_satang, created_at FROM records
                 WHERE id = ?1 AND kind = ?2 AND account_id = ?3 AND pocket_id IS ?4
                   AND local_date = ?5 AND adjusts_since IS NOT NULL",
                params![id, kind, counterpart, counterpart_pocket, local_date],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()
            .map_err(|e| format!("read counterpart adjustment: {e}"))?;
        if let Some(row) = row
            && !crate::debts::has_debt_links(conn, &row.0)
        {
            found.push(row);
        }
    }
    found.sort_by(|a, b| a.2.cmp(&b.2));
    let now = Local::now().to_rfc3339();
    let mut left = transfer;
    for (id, amount, _) in found {
        if left <= 0 {
            break;
        }
        let shrink = amount.min(left);
        left -= shrink;
        if shrink == amount {
            conn.execute("DELETE FROM records WHERE id = ?1", params![id])
                .map_err(|e| format!("delete counterpart adjustment: {e}"))?;
        } else {
            conn.execute(
                "UPDATE records SET amount_satang = amount_satang - ?2, updated_at = ?3 WHERE id = ?1",
                params![id, shrink, now],
            )
            .map_err(|e| format!("shrink counterpart adjustment: {e}"))?;
        }
    }
    Ok(())
}

/// Sets a slot's true balance and records the difference that explains it.
pub fn reconcile_balance(
    conn: &Connection,
    input: &ReconcileBalanceInput,
) -> Result<WalletsPayload, String> {
    let account = wallet_account(conn, &input.account_id)?;
    // A card's balance is negative when it owes money, and it may be in credit (ADR 0020
    // section 5). Any other wallet's balance is never negative.
    let card = is_card_kind(&account.kind);
    if input.actual_satang < 0 && !card {
        return Err("negative_balance".to_string());
    }
    if card && !input.paybacks.is_empty() {
        return Err("invalid_payback".to_string());
    }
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
    if let Some(expected) = input.expected_satang
        && computed != Some(expected)
    {
        // The slot moved since the person was shown it (ADR 0021): nothing is written.
        return Err("balance_changed".to_string());
    }
    if let Some(id) = input.adjustment_id.as_deref().filter(|s| !s.is_empty()) {
        let taken: Option<i64> = tx
            .query_row("SELECT 1 FROM records WHERE id = ?1", params![id], |r| r.get(0))
            .optional()
            .map_err(|e| format!("read adjustment id: {e}"))?;
        if taken.is_some() {
            return Err("adjustment_id_taken".to_string());
        }
    }

    let mut record_created_at: Option<String> = None;
    match computed {
        None => {
            if !input.paybacks.is_empty() {
                // A payback settles money against a balance that was already known.
                return Err("invalid_payback".to_string());
            }
            // The first balance check only sets the starting point; there is no difference yet.
            tx.execute(
                "UPDATE accounts SET enabled = 1 WHERE id = ?1",
                params![account.id],
            )
            .map_err(|e| format!("enable wallet: {e}"))?;
        }
        Some(computed) => {
            let diff = input.actual_satang - computed;
            let mut remainder = diff;
            if !input.paybacks.is_empty() {
                // A positive difference settles what is owed to the person; a negative one
                // settles what the person owes (ADR 0015).
                if diff == 0 {
                    return Err("invalid_payback".to_string());
                }
                let direction = if diff > 0 { "owedToYou" } else { "youOwe" };
                let mut paid = 0i64;
                let mut groups: Vec<(String, Vec<(String, i64)>)> = Vec::new();
                for payback in &input.paybacks {
                    // Each amount is checked against the debt's outstanding before anything is
                    // written, so a debt listed twice could be paid past what it owes.
                    if input
                        .paybacks
                        .iter()
                        .filter(|other| other.debt_id == payback.debt_id)
                        .count()
                        > 1
                    {
                        return Err("invalid_payback".to_string());
                    }
                    let debt = crate::debts::debt_by_id(&tx, &payback.debt_id)?
                        .ok_or_else(|| "unknown_debt".to_string())?;
                    if crate::debts::debt_direction(&debt.kind) != direction {
                        return Err("invalid_payback".to_string());
                    }
                    if payback.amount_satang <= 0 || payback.amount_satang > debt.outstanding() {
                        return Err("invalid_payback".to_string());
                    }
                    paid += payback.amount_satang;
                    match groups.iter_mut().find(|(person, _)| *person == debt.person_id) {
                        Some((_, list)) => list.push((debt.id.clone(), payback.amount_satang)),
                        None => groups.push((
                            debt.person_id.clone(),
                            vec![(debt.id.clone(), payback.amount_satang)],
                        )),
                    }
                }
                if paid > diff.abs() {
                    return Err("paybacks_exceed_difference".to_string());
                }
                for (person, payments) in groups {
                    let record = if diff < 0 {
                        crate::debts::write_repayment_record(
                            &tx,
                            &person,
                            &payments,
                            Some(&account.id),
                            pocket_id,
                            &input.local_date,
                            None,
                        )?
                    } else {
                        crate::debts::write_payback_record(
                            &tx,
                            &person,
                            &payments,
                            Some(&account.id),
                            pocket_id,
                            &input.local_date,
                            None,
                        )?
                    };
                    record_created_at = Some(match record_created_at.take() {
                        Some(previous) if previous > record.created_at => previous,
                        _ => record.created_at,
                    });
                }
                // `paid` is a magnitude: it moves a positive remainder down and a negative
                // one further down.
                remainder = if diff < 0 { diff + paid } else { diff - paid };
            }
            if remainder != 0 {
                let resolution = input
                    .resolution
                    .as_ref()
                    .ok_or_else(|| "resolution_required".to_string())?;
                let kind = resolution.kind.as_str();
                let allowed = if remainder < 0 {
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

                // A counterpart the session already confirmed keeps the balance it had before
                // this transfer (ADR 0021), read before the transfer record is written.
                let counterpart_hold = match (counterpart_account, kind, input.counterpart_already_checked) {
                    (Some(other), "transfer", true) => match latest_anchor(&tx, other, counterpart_pocket)? {
                        Some(anchor) => {
                            let movements = movements_for_account(&tx, other)?;
                            let today = Local::now().format("%Y-%m-%d").to_string();
                            let held = balance_forward(&anchor, &movements, other, counterpart_pocket, &today);
                            Some((anchor, held))
                        }
                        None => None,
                    },
                    _ => None,
                };

                let adjusts_since =
                    adjustment_window_start(&tx, &account.id, pocket_id, &input.local_date)?;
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
                        _ if remainder < 0 => (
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

                let adjustment = RecordInput {
                    out_of_budget: false,
                    id: input.adjustment_id.clone().filter(|s| !s.is_empty()),
                    kind: kind.to_string(),
                    amount_satang: remainder.abs(),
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
                    to_holding_id: None,
                    units: None,
                    counts_as_income: counts,
                    debts: None,
                    payback: None,
                    legs: None,
                };
                // A bank check explained as a transfer into a card replaces the card's unreviewed
                // placeholder for it (ADR 0020 section 6). A card's own check never does.
                let into_card = match counterpart_account {
                    Some(other) if remainder < 0 && kind == "transfer" && !card => {
                        crate::cards::is_card_account(&tx, other)?
                    }
                    _ => false,
                };
                let (record, replaced) = match counterpart_account.filter(|_| into_card) {
                    Some(card_id) => crate::cards::replace_placeholder(
                        &tx,
                        card_id,
                        remainder.abs(),
                        &adjusts_since,
                        &input.local_date,
                        |record: &RecordItem| record.id.clone(),
                        || write_adjustment(&tx, &adjustment, &adjusts_since),
                    )?,
                    None => (write_adjustment(&tx, &adjustment, &adjusts_since)?, false),
                };
                let counterpart_confirmed = counterpart_hold.is_some();
                // The placeholder rule already kept the card at its balance before the transfer.
                if let Some((anchor, held)) = counterpart_hold.filter(|_| !replaced) {
                    let set_at = set_after(
                        set_after(Local::now(), Some(record.created_at.as_str())),
                        Some(anchor.set_at.as_str()),
                    );
                    tx.execute(
                        "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at, kept)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1)",
                        params![
                            Uuid::now_v7().to_string(),
                            anchor.account_id,
                            anchor.pocket_id,
                            held,
                            input.local_date,
                            set_at.to_rfc3339()
                        ],
                    )
                    .map_err(|e| format!("insert counterpart anchor: {e}"))?;
                }
                if let Some(other) = counterpart_account.filter(|_| counterpart_confirmed) {
                    shrink_counterpart_adjustments(
                        &tx,
                        &input.counterpart_adjustment_ids,
                        other,
                        counterpart_pocket,
                        if remainder > 0 { "spending" } else { "income" },
                        &input.local_date,
                        remainder.abs(),
                    )?;
                }
                record_created_at = Some(match record_created_at.take() {
                    Some(previous) if previous > record.created_at => previous,
                    _ => record.created_at,
                });
            }
        }
    }

    // The anchor must win over the adjustment record, or that record would be counted
    // again on top of the balance the person just confirmed. It must also win over every
    // earlier anchor of the slot, so the latest set_at is this one.
    let set_at = set_after(
        set_after(Local::now(), record_created_at.as_deref()),
        previous.as_ref().map(|anchor| anchor.set_at.as_str()),
    );

    tx.execute(
        "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            Uuid::now_v7().to_string(),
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
    use crate::analytics::build_summary_payload;
    use crate::db::{get_record_by_id, init_db};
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
            to_holding_id: None,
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
            kept: false,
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
            paybacks: Vec::new(),
            expected_satang: None,
            counterpart_already_checked: false,
            adjustment_id: None,
            counterpart_adjustment_ids: Vec::new(),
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

    fn days_ago(days: i64) -> String {
        (Local::now() - Duration::days(days))
            .format("%Y-%m-%d")
            .to_string()
    }

    #[allow(clippy::too_many_arguments)]
    fn insert_record(
        conn: &Connection,
        kind: &str,
        amount: i64,
        local_date: &str,
        account: Option<&str>,
        category: Option<&str>,
        to_account: Option<&str>,
        pocket: Option<&str>,
        to_pocket: Option<&str>,
    ) {
        upsert_record(
            conn,
            &RecordInput {
                out_of_budget: false,
                id: None,
                kind: kind.to_string(),
                amount_satang: amount,
                local_date: local_date.to_string(),
                local_time: None,
                account_id: account.map(str::to_string),
                category_id: category.map(str::to_string),
                payee_raw: None,
                note: None,
                tag_ids: Vec::new(),
                recurring_frequency: None,
                pocket_id: pocket.map(str::to_string),
                to_account_id: to_account.map(str::to_string),
                to_pocket_id: to_pocket.map(str::to_string),
                to_holding_id: None,
                units: None,
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
            },
        )
        .expect("insert record");
    }

    #[test]
    fn an_unchecked_slot_is_unknown_not_zero() {
        let (conn, path) = temp_db();
        upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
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
                to_holding_id: None,
                units: None,
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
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
                out_of_budget: false,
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
                to_holding_id: None,
                units: None,
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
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
        assert_eq!(
            before, after,
            "reconciling to the same figure writes no record"
        );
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
        insert_anchor(
            &conn,
            "kbank",
            None,
            0,
            "2026-01-01",
            "2026-01-01T10:00:00+07:00",
        );
        insert_pocket(&conn, "p_save", "kbank", "Savings", 1);
        insert_pocket(&conn, "p_rent", "kbank", "Rent", 2);
        insert_anchor(
            &conn,
            "kbank",
            Some("p_save"),
            100_000,
            "2026-01-01",
            "2026-01-01T10:00:00+07:00",
        );
        insert_anchor(
            &conn,
            "kbank",
            Some("p_rent"),
            0,
            "2026-01-01",
            "2026-01-01T10:00:00+07:00",
        );

        upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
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
                to_holding_id: None,
                units: None,
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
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
        insert_anchor(
            &conn,
            "kbank",
            None,
            100_000,
            "2026-01-01",
            "2026-01-01T10:00:00+07:00",
        );
        upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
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
                to_holding_id: None,
                units: None,
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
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

        let summary = build_summary_payload(&conn, 0, "income", None, false).unwrap();
        assert_eq!(summary.income_satang, 0);
        assert!(summary.by_category.is_empty());
        cleanup(&path);
    }

    #[test]
    fn a_non_empty_pocket_cannot_be_archived() {
        let (conn, path) = temp_db();
        let pocket = create_pocket(&conn, "kbank", "Savings", None, None).unwrap();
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
            out_of_budget: false,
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
            to_holding_id: None,
            units: None,
            counts_as_income: true,
            debts: None,
            payback: None,
            legs: None,
        };
        let tomorrow = (Local::now() + Duration::days(1))
            .format("%Y-%m-%d")
            .to_string();

        // A transfer dated tomorrow would land in the hidden pocket on its day.
        let future = create_pocket(&conn, "kbank", "Trip", None, None).unwrap();
        upsert_record(&conn, &transfer_in(&future.id, tomorrow, None)).unwrap();
        assert_eq!(
            archive_pocket(&conn, &future.id).unwrap_err(),
            "pocket_has_scheduled"
        );

        // A monthly rule into the pocket keeps posting after today.
        let monthly = create_pocket(&conn, "kbank", "Rent", None, None).unwrap();
        let posted =
            upsert_record(&conn, &transfer_in(&monthly.id, today(), Some("monthly"))).unwrap();
        upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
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
            out_of_budget: false,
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
            to_holding_id: None,
            units: None,
            counts_as_income: true,
            debts: None,
            payback: None,
            legs: None,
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
        let pocket = create_pocket(&conn, "kbank", "  Savings  ", None, None).unwrap();
        assert_eq!(pocket.name, "Savings");
        assert_eq!(pocket.balance_satang, Some(0));

        assert_eq!(
            create_pocket(&conn, "kbank", " ", None, None).unwrap_err(),
            "pocket_name_invalid"
        );
        assert_eq!(
            create_pocket(&conn, "kbank", &"x".repeat(41), None, None).unwrap_err(),
            "pocket_name_invalid"
        );
        assert_eq!(
            create_pocket(&conn, "kbank", "sAvInGs", None, None).unwrap_err(),
            "pocket_name_taken"
        );
        // Another wallet may reuse the name.
        assert!(create_pocket(&conn, "scb", "Savings", None, None).is_ok());

        let renamed = rename_pocket(&conn, &pocket.id, "Trip").unwrap();
        assert_eq!(renamed.name, "Trip");
        assert_eq!(
            rename_pocket(&conn, "nope", "Trip").unwrap_err(),
            "unknown_pocket"
        );
        cleanup(&path);
    }

    #[test]
    fn a_pocket_keeps_its_own_icon_and_colour() {
        let (conn, path) = temp_db();
        let pocket = create_pocket(
            &conn,
            "kbank",
            "Savings",
            Some("trending-up"),
            Some("#22c55e"),
        )
        .unwrap();
        assert_eq!(pocket.icon.as_deref(), Some("trending-up"));
        assert_eq!(pocket.color.as_deref(), Some("#22c55e"));

        let payload = build_wallets(&conn).unwrap();
        let row = payload
            .wallets
            .iter()
            .find(|wallet| wallet.account.id == "kbank")
            .unwrap()
            .pockets
            .iter()
            .find(|row| row.id == pocket.id)
            .unwrap();
        assert_eq!(row.icon.as_deref(), Some("trending-up"));
        assert_eq!(row.color.as_deref(), Some("#22c55e"));

        // Renaming keeps the style; the backup export lists it too.
        let renamed = rename_pocket(&conn, &pocket.id, "Trip").unwrap();
        assert_eq!(renamed.icon.as_deref(), Some("trending-up"));
        assert_eq!(renamed.color.as_deref(), Some("#22c55e"));
        let exported = list_all_pockets(&conn).unwrap();
        let exported = exported.iter().find(|row| row.id == pocket.id).unwrap();
        assert_eq!(exported.icon.as_deref(), Some("trending-up"));
        assert_eq!(exported.color.as_deref(), Some("#22c55e"));
        cleanup(&path);
    }

    #[test]
    fn pocket_icons_and_colours_are_validated() {
        let (conn, path) = temp_db();
        let too_long = "x".repeat(33);
        for bad in ["", "Coffee", "coffee!", "cof fee", too_long.as_str()] {
            assert_eq!(
                create_pocket(&conn, "kbank", "Savings", Some(bad), None).unwrap_err(),
                "invalid_icon",
                "{bad:?} is not an icon key"
            );
        }
        for bad in ["", "#fff", "#FF4D9", "FF4D94", "#GGGGGG", "#22c55"] {
            assert_eq!(
                create_pocket(&conn, "kbank", "Savings", None, Some(bad)).unwrap_err(),
                "invalid_color",
                "{bad:?} is not #RRGGBB"
            );
        }
        // Both are optional: an old caller keeps working and stores no style.
        let plain = create_pocket(&conn, "kbank", "Savings", None, None).unwrap();
        assert_eq!(plain.icon, None);
        assert_eq!(plain.color, None);
        cleanup(&path);
    }

    #[test]
    fn update_pocket_changes_name_icon_and_colour_together() {
        let (conn, path) = temp_db();
        let pocket = create_pocket(&conn, "kbank", "Savings", None, None).unwrap();
        let updated =
            update_pocket(&conn, &pocket.id, "Trip", Some("plane"), Some("#3b82f6")).unwrap();
        assert_eq!(updated.name, "Trip");
        assert_eq!(updated.icon.as_deref(), Some("plane"));
        assert_eq!(updated.color.as_deref(), Some("#3b82f6"));

        // Clearing both follows the wallet again.
        let cleared = update_pocket(&conn, &pocket.id, "Trip", None, None).unwrap();
        assert_eq!(cleared.icon, None);
        assert_eq!(cleared.color, None);

        create_pocket(&conn, "kbank", "Rent", None, None).unwrap();
        assert_eq!(
            update_pocket(&conn, &pocket.id, "rent", None, None).unwrap_err(),
            "pocket_name_taken"
        );
        assert_eq!(
            update_pocket(&conn, "nope", "Trip", None, None).unwrap_err(),
            "unknown_pocket"
        );
        cleanup(&path);
    }

    #[test]
    fn the_pocket_migration_adds_icon_and_colour_to_an_old_database() {
        let (conn, path) = temp_db();
        conn.execute(
            "INSERT INTO pockets (id, account_id, name, sort_order, archived, created_at)
             VALUES ('old', 'kbank', 'Old pocket', 1, 0, '2026-01-01T00:00:00+07:00')",
            [],
        )
        .unwrap();
        // Make the table look like one saved before pockets had a style.
        crate::sync::store::drop_triggers(&conn).unwrap();
        conn.execute_batch(
            "ALTER TABLE pockets DROP COLUMN icon;
             ALTER TABLE pockets DROP COLUMN color;",
        )
        .unwrap();
        let before: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM pragma_table_info('pockets') WHERE name IN ('icon', 'color')",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(before, 0);
        drop(conn);

        let conn = init_db(&path).expect("migrate old database");
        let after: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM pragma_table_info('pockets') WHERE name IN ('icon', 'color')",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(after, 2);
        let (icon, color): (Option<String>, Option<String>) = conn
            .query_row(
                "SELECT icon, color FROM pockets WHERE id = 'old'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(icon, None);
        assert_eq!(color, None);
        cleanup(&path);
    }

    #[test]
    fn wallets_sort_by_known_balance_then_name_and_list_the_rest() {
        let (conn, path) = temp_db();
        insert_anchor(
            &conn,
            "kbank",
            None,
            100_000,
            "2026-01-01",
            "2026-01-01T10:00:00+07:00",
        );
        insert_anchor(
            &conn,
            "scb",
            None,
            300_000,
            "2026-01-01",
            "2026-01-01T10:00:00+07:00",
        );
        // TrueMoney has activity, but no check yet, so it comes last with no balance.
        upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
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
                to_holding_id: None,
                units: None,
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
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
        assert!(
            payload
                .available_accounts
                .iter()
                .any(|account| account.id == "cash")
        );
        cleanup(&path);
    }

    #[test]
    fn reconcile_guess_learns_the_usual_categories_on_the_account() {
        let (conn, path) = temp_db();
        insert_record(
            &conn,
            "spending",
            1_000,
            &days_ago(1),
            Some("kbank"),
            Some("cat_food"),
            None,
            None,
            None,
        );
        insert_record(
            &conn,
            "spending",
            2_000,
            &days_ago(2),
            Some("kbank"),
            Some("cat_food"),
            None,
            None,
            None,
        );
        insert_record(
            &conn,
            "spending",
            3_000,
            &days_ago(3),
            Some("kbank"),
            Some("cat_health"),
            None,
            None,
            None,
        );
        insert_record(
            &conn,
            "income",
            50_000,
            &days_ago(4),
            Some("kbank"),
            Some("cat_salary"),
            None,
            None,
            None,
        );

        let guess = reconcile_guess(&conn, "kbank", None).unwrap();
        assert_eq!(guess.spending_category_id.as_deref(), Some("cat_food"));
        assert_eq!(guess.income_category_id.as_deref(), Some("cat_salary"));
        assert_eq!(guess.counterpart_account_id, None);
        assert_eq!(guess.counterpart_pocket_id, None);
        cleanup(&path);
    }

    #[test]
    fn reconcile_guess_skips_archived_categories_and_breaks_ties_by_id() {
        let (conn, path) = temp_db();
        insert_record(
            &conn,
            "spending",
            1_000,
            &days_ago(1),
            Some("kbank"),
            Some("cat_health"),
            None,
            None,
            None,
        );
        insert_record(
            &conn,
            "spending",
            1_000,
            &days_ago(2),
            Some("kbank"),
            Some("cat_food"),
            None,
            None,
            None,
        );

        // A tie goes to the lower id, and the old record outside 90 days never counts.
        insert_record(
            &conn,
            "spending",
            9_000,
            &days_ago(120),
            Some("kbank"),
            Some("cat_travel"),
            None,
            None,
            None,
        );
        let tied = reconcile_guess(&conn, "kbank", None).unwrap();
        assert_eq!(tied.spending_category_id.as_deref(), Some("cat_food"));

        conn.execute(
            "UPDATE categories SET archived = 1 WHERE id = 'cat_food'",
            [],
        )
        .unwrap();
        let archived = reconcile_guess(&conn, "kbank", None).unwrap();
        assert_eq!(archived.spending_category_id.as_deref(), Some("cat_health"));
        cleanup(&path);
    }

    #[test]
    fn reconcile_guess_falls_back_to_every_accounts_categories() {
        let (conn, path) = temp_db();
        insert_record(
            &conn,
            "spending",
            1_000,
            &days_ago(1),
            Some("scb"),
            Some("cat_travel"),
            None,
            None,
            None,
        );
        insert_record(
            &conn,
            "spending",
            1_000,
            &days_ago(2),
            Some("scb"),
            Some("cat_travel"),
            None,
            None,
            None,
        );
        insert_record(
            &conn,
            "spending",
            1_000,
            &days_ago(3),
            Some("scb"),
            Some("cat_health"),
            None,
            None,
            None,
        );

        let guess = reconcile_guess(&conn, "kbank", None).unwrap();
        assert_eq!(guess.spending_category_id.as_deref(), Some("cat_travel"));
        cleanup(&path);
    }

    #[test]
    fn reconcile_guess_points_a_sub_wallet_transfer_at_its_main_slot() {
        let (conn, path) = temp_db();
        let pocket = create_pocket(&conn, "kbank", "Savings", None, None).unwrap();
        let guess = reconcile_guess(&conn, "kbank", Some(&pocket.id)).unwrap();
        assert_eq!(guess.counterpart_account_id.as_deref(), Some("kbank"));
        assert_eq!(guess.counterpart_pocket_id, None);
        assert_eq!(
            reconcile_guess(&conn, "kbank", Some("nope")).unwrap_err(),
            "unknown_pocket"
        );
        cleanup(&path);
    }

    #[test]
    fn reconcile_guess_prefers_the_account_most_transferred_with() {
        let (conn, path) = temp_db();
        insert_record(
            &conn,
            "transfer",
            1_000,
            &days_ago(1),
            Some("kbank"),
            None,
            Some("scb"),
            None,
            None,
        );
        insert_record(
            &conn,
            "transfer",
            1_000,
            &days_ago(2),
            Some("kbank"),
            None,
            Some("scb"),
            None,
            None,
        );
        insert_record(
            &conn,
            "transfer",
            1_000,
            &days_ago(3),
            Some("cash"),
            None,
            Some("kbank"),
            None,
            None,
        );

        let guess = reconcile_guess(&conn, "kbank", None).unwrap();
        assert_eq!(guess.counterpart_account_id.as_deref(), Some("scb"));
        cleanup(&path);
    }

    #[test]
    fn reconcile_guess_skips_moves_inside_the_wallet_and_removed_wallets() {
        let (conn, path) = temp_db();
        let pocket = create_pocket(&conn, "kbank", "Savings", None, None).unwrap();
        for day in 1..=3 {
            insert_record(
                &conn,
                "transfer",
                1_000,
                &days_ago(day),
                Some("kbank"),
                None,
                Some("kbank"),
                None,
                Some(&pocket.id),
            );
        }
        insert_record(
            &conn,
            "transfer",
            1_000,
            &days_ago(4),
            Some("kbank"),
            None,
            Some("cash"),
            None,
            None,
        );
        insert_record(
            &conn,
            "transfer",
            1_000,
            &days_ago(5),
            Some("cash"),
            None,
            Some("kbank"),
            None,
            None,
        );
        insert_record(
            &conn,
            "transfer",
            1_000,
            &days_ago(6),
            Some("kbank"),
            None,
            Some("scb"),
            None,
            None,
        );
        conn.execute("UPDATE accounts SET enabled = 0 WHERE id = 'cash'", [])
            .unwrap();

        let guess = reconcile_guess(&conn, "kbank", None).unwrap();
        assert_eq!(guess.counterpart_account_id.as_deref(), Some("scb"));
        cleanup(&path);
    }

    #[test]
    fn reconcile_guess_falls_back_to_the_busiest_enabled_wallet() {
        let (conn, path) = temp_db();
        insert_record(
            &conn,
            "spending",
            1_000,
            &days_ago(1),
            Some("cash"),
            Some("cat_food"),
            None,
            None,
            None,
        );
        insert_record(
            &conn,
            "spending",
            1_000,
            &days_ago(2),
            Some("cash"),
            Some("cat_food"),
            None,
            None,
            None,
        );
        insert_record(
            &conn,
            "spending",
            1_000,
            &days_ago(3),
            Some("scb"),
            Some("cat_food"),
            None,
            None,
            None,
        );

        assert_eq!(
            reconcile_guess(&conn, "kbank", None)
                .unwrap()
                .counterpart_account_id
                .as_deref(),
            Some("cash")
        );

        // A disabled wallet is not offered, however many records it has.
        conn.execute("UPDATE accounts SET enabled = 0 WHERE id = 'cash'", [])
            .unwrap();
        assert_eq!(
            reconcile_guess(&conn, "kbank", None)
                .unwrap()
                .counterpart_account_id
                .as_deref(),
            Some("scb")
        );
        cleanup(&path);

        let (empty, empty_path) = temp_db();
        let none = reconcile_guess(&empty, "kbank", None).unwrap();
        assert_eq!(none.counterpart_account_id, None);
        cleanup(&empty_path);
    }

    #[test]
    fn removing_a_wallet_hides_it_and_adding_it_back_keeps_its_balance() {
        let (conn, path) = temp_db();
        insert_anchor(
            &conn,
            "kbank",
            None,
            100_000,
            "2026-01-01",
            "2026-01-01T10:00:00+07:00",
        );
        remove_wallet(&conn, "kbank").unwrap();

        let hidden = build_wallets(&conn).unwrap();
        assert!(
            !hidden
                .wallets
                .iter()
                .any(|wallet| wallet.account.id == "kbank")
        );
        assert!(
            hidden
                .available_accounts
                .iter()
                .any(|account| account.id == "kbank")
        );

        conn.execute("UPDATE accounts SET enabled = 1 WHERE id = 'kbank'", [])
            .unwrap();
        let back = build_wallets(&conn).unwrap();
        assert_eq!(
            back.wallets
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
    fn removing_a_wallet_refuses_scheduled_money() {
        let (conn, path) = temp_db();
        let tomorrow = (Local::now() + Duration::days(1))
            .format("%Y-%m-%d")
            .to_string();
        insert_record(
            &conn,
            "spending",
            1_000,
            &tomorrow,
            Some("kbank"),
            Some("cat_food"),
            None,
            None,
            None,
        );
        assert_eq!(
            remove_wallet(&conn, "kbank").unwrap_err(),
            "wallet_has_scheduled"
        );

        let today = today();
        upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
                id: None,
                kind: "income".to_string(),
                amount_satang: 5_000,
                local_date: today,
                local_time: None,
                account_id: Some("scb".to_string()),
                category_id: Some("cat_salary".to_string()),
                payee_raw: None,
                note: None,
                tag_ids: Vec::new(),
                recurring_frequency: Some("monthly".to_string()),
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
        assert_eq!(
            remove_wallet(&conn, "scb").unwrap_err(),
            "wallet_has_scheduled"
        );
        cleanup(&path);
    }

    #[test]
    fn removing_a_pocket_moves_its_money_into_main() {
        let (conn, path) = temp_db();
        reconcile_balance(&conn, &reconcile_input("kbank", None, 100_000)).unwrap();
        let pocket = create_pocket(&conn, "kbank", "Savings", None, None).unwrap();
        let mut input = reconcile_input("kbank", Some(&pocket.id), 50_000);
        input.resolution = Some(income_resolution(50_000, true));
        reconcile_balance(&conn, &input).unwrap();

        remove_pocket(&conn, &pocket.id, true).unwrap();

        let payload = build_wallets(&conn).unwrap();
        let kbank = payload
            .wallets
            .iter()
            .find(|wallet| wallet.account.id == "kbank")
            .unwrap();
        assert!(kbank.pockets.is_empty());
        assert_eq!(kbank.main.balance_satang, Some(150_000));
        assert_eq!(kbank.balance_satang, Some(150_000));

        let moved: (String, Option<String>, Option<String>, i64) = conn
            .query_row(
                "SELECT note, pocket_id, to_pocket_id, amount_satang FROM records
                 WHERE note LIKE 'Moved out when%'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .unwrap();
        assert_eq!(moved.0, "Moved out when Savings was removed");
        assert_eq!(moved.1.as_deref(), Some(pocket.id.as_str()));
        assert_eq!(moved.2, None);
        assert_eq!(moved.3, 50_000);
        cleanup(&path);
    }

    #[test]
    fn removing_a_negative_pocket_takes_the_shortfall_from_main() {
        let (conn, path) = temp_db();
        insert_anchor(
            &conn,
            "kbank",
            None,
            100_000,
            "2026-01-01",
            "2026-01-01T10:00:00+07:00",
        );
        let pocket = create_pocket(&conn, "kbank", "Overdrawn", None, None).unwrap();
        let later = (Local::now() + Duration::seconds(1)).to_rfc3339();
        insert_anchor(&conn, "kbank", Some(&pocket.id), -10_000, &today(), &later);

        remove_pocket(&conn, &pocket.id, true).unwrap();

        let payload = build_wallets(&conn).unwrap();
        let kbank = payload
            .wallets
            .iter()
            .find(|wallet| wallet.account.id == "kbank")
            .unwrap();
        assert!(kbank.pockets.is_empty());
        assert_eq!(kbank.main.balance_satang, Some(90_000));

        let moved: (Option<String>, Option<String>, i64) = conn
            .query_row(
                "SELECT pocket_id, to_pocket_id, amount_satang FROM records
                 WHERE note LIKE 'Moved out when%'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .unwrap();
        assert_eq!(moved.0, None);
        assert_eq!(moved.1.as_deref(), Some(pocket.id.as_str()));
        assert_eq!(moved.2, 10_000);
        cleanup(&path);
    }

    #[test]
    fn removing_a_pocket_with_money_needs_the_move_a_checked_main_and_no_schedule() {
        let (conn, path) = temp_db();
        let pocket = create_pocket(&conn, "kbank", "Savings", None, None).unwrap();
        let mut input = reconcile_input("kbank", Some(&pocket.id), 50_000);
        input.resolution = Some(income_resolution(50_000, true));
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(
            remove_pocket(&conn, &pocket.id, false).unwrap_err(),
            "pocket_not_empty"
        );
        // Main was never checked, so it has no balance and the wallet total leaves it out:
        // moving the money there would drop it from Total assets.
        assert_eq!(
            remove_pocket(&conn, &pocket.id, true).unwrap_err(),
            "main_unchecked"
        );
        let kbank_total = |conn: &Connection| {
            build_wallets(conn)
                .unwrap()
                .wallets
                .into_iter()
                .find(|wallet| wallet.account.id == "kbank")
                .unwrap()
                .balance_satang
        };
        assert_eq!(kbank_total(&conn), Some(50_000));
        reconcile_balance(&conn, &reconcile_input("kbank", None, 0)).unwrap();
        assert!(
            build_wallets(&conn)
                .unwrap()
                .wallets
                .iter()
                .find(|wallet| wallet.account.id == "kbank")
                .unwrap()
                .pockets
                .iter()
                .any(|row| row.id == pocket.id)
        );

        let tomorrow = (Local::now() + Duration::days(1))
            .format("%Y-%m-%d")
            .to_string();
        insert_record(
            &conn,
            "transfer",
            1_000,
            &tomorrow,
            Some("kbank"),
            None,
            Some("kbank"),
            None,
            Some(&pocket.id),
        );
        assert_eq!(
            remove_pocket(&conn, &pocket.id, true).unwrap_err(),
            "pocket_has_scheduled"
        );

        let empty = create_pocket(&conn, "scb", "Trip", None, None).unwrap();
        remove_pocket(&conn, &empty.id, false).unwrap();
        assert!(
            !build_wallets(&conn)
                .unwrap()
                .wallets
                .iter()
                .find(|wallet| wallet.account.id == "scb")
                .unwrap()
                .pockets
                .iter()
                .any(|row| row.id == empty.id)
        );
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
        crate::sync::store::drop_triggers(&conn).unwrap();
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
            .query_row(
                "SELECT counts_as_income FROM records WHERE id = 'old'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(counts, 1);
        cleanup(&path);
    }

    fn wallet_of<'a>(payload: &'a WalletsPayload, id: &str) -> &'a WalletItem {
        payload
            .wallets
            .iter()
            .find(|wallet| wallet.account.id == id)
            .unwrap_or_else(|| panic!("{id} is listed"))
    }

    fn add_holding_value(
        conn: &Connection,
        account: &str,
        name: &str,
        units: &str,
        value_satang: Option<i64>,
    ) -> String {
        crate::holdings::add_holding(
            conn,
            &crate::holdings::AddHoldingInput {
                account_id: account.to_string(),
                asset_class: "crypto".to_string(),
                market: None,
                name: name.to_string(),
                units: units.to_string(),
                value_satang,
                cost_satang: None,
            },
        )
        .expect("add holding")
    }

    #[test]
    fn investment_apps_are_seeded_disabled_and_listed_once_they_hold_something() {
        let (conn, path) = temp_db();
        let payload = build_wallets(&conn).unwrap();
        assert!(
            !payload
                .wallets
                .iter()
                .any(|wallet| wallet.account.kind == "invest"),
            "58 seeded apps must not crowd the wallet list"
        );
        let invest_accounts: Vec<&Account> = payload
            .available_accounts
            .iter()
            .filter(|account| account.kind == "invest")
            .collect();
        assert_eq!(invest_accounts.len(), 58);
        let bitkub = invest_accounts
            .iter()
            .find(|account| account.id == "bitkub")
            .expect("bitkub is seeded");
        assert!(!bitkub.enabled);

        add_holding_value(&conn, "bitkub", "BTC", "0.5", Some(100_000));
        let payload = build_wallets(&conn).unwrap();
        assert!(
            !payload
                .available_accounts
                .iter()
                .any(|account| account.id == "bitkub")
        );
        let wallet = wallet_of(&payload, "bitkub");
        assert!(wallet.account.enabled, "adding a holding enables the app");
        assert_eq!(wallet.holdings.len(), 1);
        assert_eq!(wallet.balance_satang, Some(100_000));
        assert_eq!(payload.invested_satang, 100_000);
        assert_eq!(payload.total_assets_satang, 100_000);
        assert!(wallet.is_complete);
        cleanup(&path);
    }

    #[test]
    fn an_investment_apps_cash_slot_counts_only_once_it_is_in_use() {
        let (conn, path) = temp_db();
        add_holding_value(&conn, "bitkub", "BTC", "1", Some(50_000));

        let payload = build_wallets(&conn).unwrap();
        let wallet = wallet_of(&payload, "bitkub");
        assert!(!wallet.main_in_use);
        assert_eq!(wallet.main.balance_satang, None);
        assert!(
            wallet.is_complete,
            "an untouched cash slot is not a missing balance"
        );
        assert_eq!(wallet.balance_satang, Some(50_000));

        insert_anchor(
            &conn,
            "bitkub",
            None,
            20_000,
            &today(),
            &Local::now().to_rfc3339(),
        );
        let payload = build_wallets(&conn).unwrap();
        let wallet = wallet_of(&payload, "bitkub");
        assert!(wallet.main_in_use);
        assert_eq!(wallet.balance_satang, Some(70_000));
        assert_eq!(payload.total_assets_satang, 70_000);
        assert_eq!(payload.invested_satang, 50_000);
        assert!(wallet.is_complete);

        // A record from the cash slot puts it in use too, and until that slot is checked the
        // wallet is incomplete but still carries the holding's value.
        add_holding_value(&conn, "innovestx", "K-USA-A(A)", "2", Some(30_000));
        insert_record(
            &conn,
            "spending",
            5_000,
            &days_ago(1),
            Some("innovestx"),
            Some("cat_food"),
            None,
            None,
            None,
        );
        let payload = build_wallets(&conn).unwrap();
        let wallet = wallet_of(&payload, "innovestx");
        assert!(wallet.main_in_use);
        assert!(!wallet.is_complete);
        assert_eq!(wallet.balance_satang, Some(30_000));
        cleanup(&path);
    }

    #[test]
    fn a_bank_wallet_values_its_holdings_in_its_balance_and_the_total() {
        let (conn, path) = temp_db();
        insert_anchor(
            &conn,
            "kbank",
            None,
            100_000,
            &today(),
            &Local::now().to_rfc3339(),
        );
        // Dime stays one Wallet (a bank) that also holds stocks.
        crate::holdings::add_holding(
            &conn,
            &crate::holdings::AddHoldingInput {
                account_id: "kbank".to_string(),
                asset_class: "stock".to_string(),
                market: Some("th".to_string()),
                name: "PTT".to_string(),
                units: "100".to_string(),
                value_satang: Some(3_000_000),
                cost_satang: None,
            },
        )
        .unwrap();

        let payload = build_wallets(&conn).unwrap();
        let wallet = wallet_of(&payload, "kbank");
        assert!(wallet.main_in_use, "a bank's main slot always counts");
        assert_eq!(wallet.balance_satang, Some(3_100_000));
        assert_eq!(payload.invested_satang, 3_000_000);
        assert_eq!(payload.total_assets_satang, 3_100_000);
        assert!(wallet.is_complete);
        cleanup(&path);
    }

    #[test]
    fn an_unknown_holding_leaves_the_wallet_incomplete() {
        let (conn, path) = temp_db();
        insert_anchor(
            &conn,
            "scb",
            None,
            10_000,
            &today(),
            &Local::now().to_rfc3339(),
        );
        add_holding_value(&conn, "scb", "BTC", "1", None);

        let payload = build_wallets(&conn).unwrap();
        let wallet = wallet_of(&payload, "scb");
        assert!(!wallet.is_complete);
        assert_eq!(wallet.balance_satang, Some(10_000));
        assert_eq!(payload.invested_satang, 0);
        assert_eq!(payload.total_assets_satang, 10_000);
        assert_eq!(payload.unset_count, 1);
        cleanup(&path);
    }

    #[test]
    fn a_buy_subtracts_from_its_source_and_adds_to_no_slot() {
        let anchor = anchor(100_000, "2026-07-01", "2026-07-01T10:00:00+07:00");
        let mut buy = movement(
            "transfer",
            30_000,
            "2026-07-02",
            "2026-07-02T10:00:00+07:00",
            "kbank",
            None,
        );
        buy.to_account_id = Some("kbank".to_string());
        buy.to_holding_id = Some("holding".to_string());
        assert_eq!(
            balance_forward(&anchor, &[buy.clone()], "kbank", None, "2026-12-31"),
            70_000,
            "the money became units, so the main slot only loses it"
        );

        let mut from_pocket = buy;
        from_pocket.pocket_id = Some("p_cash".to_string());
        assert_eq!(
            balance_forward(&anchor, &[from_pocket.clone()], "kbank", None, "2026-12-31"),
            100_000,
            "a buy from a pocket never lands in the main slot"
        );
        let pocket_anchor = BalanceAnchor {
            pocket_id: Some("p_cash".to_string()),
            balance_satang: 50_000,
            ..anchor
        };
        assert_eq!(
            balance_forward(
                &pocket_anchor,
                &[from_pocket],
                "kbank",
                Some("p_cash"),
                "2026-12-31"
            ),
            20_000
        );
    }

    #[test]
    fn a_buy_into_an_invest_app_does_not_put_its_cash_slot_in_use() {
        let (conn, path) = temp_db();
        conn.execute(
            "INSERT INTO pockets (id, account_id, name, sort_order, archived, created_at)
             VALUES ('p_cash', 'bitkub', 'Cash', 1, 0, '2026-01-01T00:00:00+07:00')",
            [],
        )
        .unwrap();
        insert_anchor(
            &conn,
            "bitkub",
            Some("p_cash"),
            100_000,
            "2026-01-01",
            "2026-01-01T10:00:00+07:00",
        );
        let holding = add_holding_value(&conn, "bitkub", "BTC", "1", Some(10_000));
        upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
                id: None,
                kind: "transfer".to_string(),
                amount_satang: 40_000,
                local_date: "2026-03-02".to_string(),
                local_time: None,
                account_id: Some("bitkub".to_string()),
                category_id: None,
                payee_raw: None,
                note: None,
                tag_ids: Vec::new(),
                recurring_frequency: None,
                pocket_id: Some("p_cash".to_string()),
                to_account_id: None,
                to_pocket_id: None,
                to_holding_id: Some(holding),
                units: Some("0.01".to_string()),
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
            },
        )
        .expect("save buy");

        assert!(
            !main_slot_used(&conn, "bitkub").unwrap(),
            "the buy's target is the holding, not the app's cash slot"
        );
        let payload = build_wallets(&conn).unwrap();
        assert!(!wallet_of(&payload, "bitkub").main_in_use);
        assert_eq!(
            slot_balance(&conn, "bitkub", Some("p_cash"))
                .unwrap()
                .balance_satang,
            Some(60_000)
        );

        // A real transfer into the main slot still puts it in use.
        upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
                id: None,
                kind: "transfer".to_string(),
                amount_satang: 5_000,
                local_date: "2026-03-03".to_string(),
                local_time: None,
                account_id: Some("bitkub".to_string()),
                category_id: None,
                payee_raw: None,
                note: None,
                tag_ids: Vec::new(),
                recurring_frequency: None,
                pocket_id: Some("p_cash".to_string()),
                to_account_id: Some("bitkub".to_string()),
                to_pocket_id: None,
                to_holding_id: None,
                units: None,
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
            },
        )
        .expect("save transfer");
        assert!(main_slot_used(&conn, "bitkub").unwrap());
        cleanup(&path);
    }

    #[test]
    fn a_reconciled_transfer_moves_the_difference_to_or_from_the_other_wallet() {
        let (conn, path) = temp_db();
        reconcile_balance(&conn, &reconcile_input("kbank", None, 100_000)).unwrap();

        let transfer = |counterpart: &str| BalanceResolution {
            kind: "transfer".to_string(),
            category_id: None,
            counts_as_income: false,
            counterpart_account_id: Some(counterpart.to_string()),
            counterpart_pocket_id: None,
            note: None,
        };
        let newest_transfer = || {
            let id: String = conn
                .query_row(
                    "SELECT id FROM records WHERE kind = 'transfer' ORDER BY created_at DESC, rowid DESC LIMIT 1",
                    [],
                    |row| row.get(0),
                )
                .expect("a transfer record");
            get_record_by_id(&conn, &id).unwrap().expect("the transfer")
        };

        // 300 more than expected arrived: the difference came from cash into kbank.
        let mut input = reconcile_input("kbank", None, 100_300);
        input.resolution = Some(transfer("cash"));
        let payload = reconcile_balance(&conn, &input).unwrap();
        let record = newest_transfer();
        assert_eq!(record.amount_satang, 300);
        assert_eq!(record.account_id.as_deref(), Some("cash"));
        assert_eq!(record.to_account_id.as_deref(), Some("kbank"));
        assert_eq!(record.note.as_deref(), Some("Balance adjustment"));
        assert_eq!(
            payload
                .wallets
                .iter()
                .find(|wallet| wallet.account.id == "kbank")
                .unwrap()
                .main
                .balance_satang,
            Some(100_300)
        );

        // 300 less than expected went the other way, from kbank into cash.
        let mut input = reconcile_input("kbank", None, 100_000);
        input.resolution = Some(transfer("cash"));
        reconcile_balance(&conn, &input).unwrap();
        let record = newest_transfer();
        assert_eq!(record.amount_satang, 300);
        assert_eq!(record.account_id.as_deref(), Some("kbank"));
        assert_eq!(record.to_account_id.as_deref(), Some("cash"));
        assert_eq!(record.note.as_deref(), Some("Balance adjustment"));

        // A wallet the app does not know, or a counterpart it does not know, is refused.
        assert_eq!(
            reconcile_balance(&conn, &reconcile_input("no-such-wallet", None, 0)).unwrap_err(),
            "unknown_account"
        );
        let mut input = reconcile_input("kbank", None, 100_500);
        input.resolution = Some(transfer("no-such-wallet"));
        assert_eq!(
            reconcile_balance(&conn, &input).unwrap_err(),
            "unknown_account"
        );
        cleanup(&path);
    }

    fn count_rows(conn: &Connection, sql: &str) -> i64 {
        conn.query_row(sql, [], |r| r.get(0)).unwrap()
    }

    fn transfer_to(counterpart: &str) -> BalanceResolution {
        BalanceResolution {
            kind: "transfer".to_string(),
            category_id: None,
            counts_as_income: true,
            counterpart_account_id: Some(counterpart.to_string()),
            counterpart_pocket_id: None,
            note: None,
        }
    }

    /// kbank checked at 1,000 long ago, then a 200 spending today: it computes 800.
    fn kbank_spent_200_since_its_check(conn: &Connection) {
        insert_anchor(conn, "kbank", None, 100_000, &days_ago(2), "2020-01-01T10:00:00+07:00");
        insert_record(
            conn,
            "spending",
            20_000,
            &today(),
            Some("kbank"),
            Some("cat_other_spend"),
            None,
            None,
            None,
        );
    }

    #[test]
    fn reconcile_with_the_expected_balance_saves_as_before() {
        let (conn, path) = temp_db();
        kbank_spent_200_since_its_check(&conn);

        let mut input = reconcile_input("kbank", None, 70_000);
        input.resolution = Some(spending_resolution(10_000));
        input.expected_satang = Some(80_000);
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(
            slot_balance(&conn, "kbank", None).unwrap().balance_satang,
            Some(70_000)
        );
        assert_eq!(count_rows(&conn, "SELECT COUNT(*) FROM balance_anchors"), 2);
        cleanup(&path);
    }

    #[test]
    fn reconcile_refuses_when_a_record_moved_the_balance_since_it_was_shown() {
        let (conn, path) = temp_db();
        kbank_spent_200_since_its_check(&conn);
        let anchors = count_rows(&conn, "SELECT COUNT(*) FROM balance_anchors");
        let records = count_rows(&conn, "SELECT COUNT(*) FROM records");

        // The person was shown 1,000, but the slot now computes 800.
        let mut input = reconcile_input("kbank", None, 100_000);
        input.resolution = Some(income_resolution(20_000, true));
        input.expected_satang = Some(100_000);
        assert_eq!(
            reconcile_balance(&conn, &input).unwrap_err(),
            "balance_changed"
        );

        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM balance_anchors"),
            anchors
        );
        assert_eq!(count_rows(&conn, "SELECT COUNT(*) FROM records"), records);
        assert_eq!(
            slot_balance(&conn, "kbank", None).unwrap().balance_satang,
            Some(80_000)
        );
        cleanup(&path);
    }

    #[test]
    fn reconcile_refuses_an_expected_balance_on_a_slot_with_no_anchor() {
        let (conn, path) = temp_db();
        let mut input = reconcile_input("truemoney", None, 0);
        input.expected_satang = Some(0);
        assert_eq!(
            reconcile_balance(&conn, &input).unwrap_err(),
            "balance_changed"
        );

        assert_eq!(count_rows(&conn, "SELECT COUNT(*) FROM balance_anchors"), 0);
        assert_eq!(
            slot_balance(&conn, "truemoney", None).unwrap().balance_satang,
            None
        );
        cleanup(&path);
    }

    #[test]
    fn reconcile_without_an_expected_balance_keeps_the_old_behaviour() {
        let (conn, path) = temp_db();
        kbank_spent_200_since_its_check(&conn);

        let mut input = reconcile_input("kbank", None, 100_000);
        input.resolution = Some(income_resolution(20_000, true));
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(
            slot_balance(&conn, "kbank", None).unwrap().balance_satang,
            Some(100_000)
        );
        cleanup(&path);
    }

    #[test]
    fn a_transfer_into_an_already_checked_wallet_reanchors_it_at_its_balance_before_the_transfer() {
        let (conn, path) = temp_db();
        reconcile_balance(&conn, &reconcile_input("kbank", None, 10_000)).unwrap();
        insert_anchor(&conn, "scb", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");

        let mut input = reconcile_input("scb", None, 15_000);
        input.resolution = Some(transfer_to("kbank"));
        input.counterpart_already_checked = true;
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(
            slot_balance(&conn, "kbank", None).unwrap().balance_satang,
            Some(10_000)
        );
        assert_eq!(
            slot_balance(&conn, "scb", None).unwrap().balance_satang,
            Some(15_000)
        );
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM records WHERE kind = 'transfer'"),
            1
        );
        cleanup(&path);
    }

    #[test]
    fn without_the_flag_a_transfer_moves_its_counterpart_as_before() {
        let (conn, path) = temp_db();
        reconcile_balance(&conn, &reconcile_input("kbank", None, 10_000)).unwrap();
        insert_anchor(&conn, "scb", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");

        let mut input = reconcile_input("scb", None, 15_000);
        input.resolution = Some(transfer_to("kbank"));
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(
            slot_balance(&conn, "kbank", None).unwrap().balance_satang,
            Some(15_000)
        );
        cleanup(&path);
    }

    #[test]
    fn the_flag_is_ignored_for_a_counterpart_with_no_anchor_and_for_spending() {
        let (conn, path) = temp_db();
        reconcile_balance(&conn, &reconcile_input("kbank", None, 10_000)).unwrap();
        insert_anchor(&conn, "scb", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");

        // truemoney has never been checked: a transfer into it writes no anchor for it.
        let mut input = reconcile_input("scb", None, 15_000);
        input.resolution = Some(transfer_to("truemoney"));
        input.counterpart_already_checked = true;
        reconcile_balance(&conn, &input).unwrap();
        assert_eq!(
            slot_balance(&conn, "truemoney", None).unwrap().balance_satang,
            None
        );
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM balance_anchors WHERE account_id = 'truemoney'"),
            0
        );

        // A spending explanation never re-anchors kbank, even with kbank named as the counterpart.
        let mut input = reconcile_input("scb", None, 14_000);
        input.resolution = Some(BalanceResolution {
            counterpart_account_id: Some("kbank".to_string()),
            ..spending_resolution(1_000)
        });
        input.counterpart_already_checked = true;
        reconcile_balance(&conn, &input).unwrap();
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM balance_anchors WHERE account_id = 'kbank'"),
            1
        );
        cleanup(&path);
    }

    fn enable_card(conn: &Connection, id: &str) {
        conn.execute("UPDATE accounts SET enabled = 1 WHERE id = ?1", params![id])
            .expect("enable card");
    }

    fn insert_statement_line(
        conn: &Connection,
        id: &str,
        kind: &str,
        amount: i64,
        local_date: &str,
        account: &str,
        to_account: Option<&str>,
    ) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, account_id, to_account_id,
                                  source, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'pdf_statement',
                     '2026-01-02T10:00:00+07:00', '2026-01-02T10:00:00+07:00')",
            params![id, kind, amount, local_date, account, to_account],
        )
        .expect("insert statement line");
    }

    fn insert_kept_anchor(conn: &Connection, account: &str, balance: i64, local_date: &str, set_at: &str) {
        conn.execute(
            "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at, kept)
             VALUES (?1, ?2, NULL, ?3, ?4, ?5, 1)",
            params![Uuid::new_v4().to_string(), account, balance, local_date, set_at],
        )
        .expect("insert kept anchor");
    }

    fn adjusts_since_values(conn: &Connection) -> Vec<Option<String>> {
        let mut stmt = conn
            .prepare("SELECT adjusts_since FROM records WHERE kind = 'spending' AND source = 'manual' ORDER BY created_at")
            .unwrap();
        stmt.query_map([], |r| r.get::<_, Option<String>>(0))
            .unwrap()
            .collect::<Result<Vec<_>, _>>()
            .unwrap()
    }

    #[test]
    fn card_spending_raises_the_amount_owed() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "card_ktc", None, 0, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_record(&conn, "spending", 12_000, "2026-01-02", Some("card_ktc"), None, None, None, None);
        enable_card(&conn, "card_ktc");

        assert_eq!(
            slot_balance(&conn, "card_ktc", None).unwrap().balance_satang,
            Some(-12_000)
        );
        assert_eq!(build_wallets(&conn).unwrap().owed_satang, 12_000);
        cleanup(&path);
    }

    #[test]
    fn a_card_refund_lowers_the_amount_owed() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "card_ktc", None, -20_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_record(&conn, "income", 5_000, "2026-01-02", Some("card_ktc"), None, None, None, None);

        assert_eq!(
            slot_balance(&conn, "card_ktc", None).unwrap().balance_satang,
            Some(-15_000)
        );
        cleanup(&path);
    }

    #[test]
    fn a_bill_payment_moves_the_bank_and_the_card_and_keeps_the_total() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_anchor(&conn, "card_ktc", None, -30_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        enable_card(&conn, "card_ktc");
        let before = build_wallets(&conn).unwrap().total_assets_satang;

        insert_record(&conn, "transfer", 10_000, "2026-01-02", Some("kbank"), None, Some("card_ktc"), None, None);

        assert_eq!(slot_balance(&conn, "kbank", None).unwrap().balance_satang, Some(90_000));
        assert_eq!(
            slot_balance(&conn, "card_ktc", None).unwrap().balance_satang,
            Some(-20_000)
        );
        assert_eq!(build_wallets(&conn).unwrap().total_assets_satang, before);
        cleanup(&path);
    }

    #[test]
    fn a_cash_advance_raises_the_amount_owed_and_the_wallet() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "card_ktc", None, 0, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_anchor(&conn, "cash", None, 10_000, "2026-01-01", "2026-01-01T10:00:00+07:00");

        insert_record(&conn, "transfer", 5_000, "2026-01-02", Some("card_ktc"), None, Some("cash"), None, None);

        assert_eq!(
            slot_balance(&conn, "card_ktc", None).unwrap().balance_satang,
            Some(-5_000)
        );
        assert_eq!(slot_balance(&conn, "cash", None).unwrap().balance_satang, Some(15_000));
        cleanup(&path);
    }

    #[test]
    fn a_buy_paid_by_card_raises_the_amount_owed() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "card_ktc", None, 0, "2026-01-01", "2026-01-01T10:00:00+07:00");
        let holding = add_holding_value(&conn, "kbank", "Bitcoin", "1", Some(1_000_000));

        upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
                id: None,
                kind: "transfer".to_string(),
                amount_satang: 30_000,
                local_date: "2026-01-02".to_string(),
                local_time: None,
                account_id: Some("card_ktc".to_string()),
                category_id: None,
                payee_raw: None,
                note: None,
                tag_ids: Vec::new(),
                recurring_frequency: None,
                pocket_id: None,
                to_account_id: None,
                to_pocket_id: None,
                to_holding_id: Some(holding),
                units: Some("1".to_string()),
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
            },
        )
        .expect("buy paid by card");

        assert_eq!(
            slot_balance(&conn, "card_ktc", None).unwrap().balance_satang,
            Some(-30_000)
        );
        cleanup(&path);
    }

    #[test]
    fn statement_lines_count_on_a_card_and_not_on_a_bank() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "card_ktc", None, 0, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");

        insert_statement_line(&conn, "stmt_card", "spending", 7_000, "2026-01-02", "card_ktc", None);
        insert_statement_line(&conn, "stmt_bank", "spending", 25_000, "2026-01-02", "kbank", None);

        assert_eq!(
            slot_balance(&conn, "card_ktc", None).unwrap().balance_satang,
            Some(-7_000)
        );
        assert_eq!(
            slot_balance(&conn, "kbank", None).unwrap().balance_satang,
            Some(100_000)
        );
        cleanup(&path);
    }

    #[test]
    fn a_completed_payment_placeholder_moves_its_bank() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_anchor(&conn, "card_ktc", None, -30_000, "2026-01-01", "2026-01-01T10:00:00+07:00");

        insert_statement_line(&conn, "pay", "transfer", 10_000, "2026-01-02", "kbank", Some("card_ktc"));

        assert_eq!(slot_balance(&conn, "kbank", None).unwrap().balance_satang, Some(90_000));
        assert_eq!(
            slot_balance(&conn, "card_ktc", None).unwrap().balance_satang,
            Some(-20_000)
        );
        cleanup(&path);
    }

    #[test]
    fn total_assets_subtracts_what_is_owed_on_cards() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_anchor(&conn, "card_ktc", None, -30_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        enable_card(&conn, "card_ktc");

        let payload = build_wallets(&conn).unwrap();
        assert_eq!(payload.total_assets_satang, 70_000);
        assert_eq!(payload.owed_satang, 30_000);
        assert_eq!(payload.invested_satang, 0);
        cleanup(&path);
    }

    #[test]
    fn an_unchecked_card_is_unset_and_left_out_of_the_totals() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_record(&conn, "spending", 5_000, "2026-01-02", Some("card_ktc"), None, None, None, None);
        enable_card(&conn, "card_ktc");

        let payload = build_wallets(&conn).unwrap();
        let card = wallet_of(&payload, "card_ktc");
        assert_eq!(card.balance_satang, None);
        assert_eq!(payload.unset_count, 1);
        assert_eq!(payload.total_assets_satang, 100_000);
        assert_eq!(payload.owed_satang, 0);
        cleanup(&path);
    }

    #[test]
    fn a_card_in_credit_adds_to_the_total() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_anchor(&conn, "card_ktc", None, 20_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        enable_card(&conn, "card_ktc");

        let payload = build_wallets(&conn).unwrap();
        assert_eq!(payload.total_assets_satang, 120_000);
        assert_eq!(payload.owed_satang, -20_000);
        cleanup(&path);
    }

    #[test]
    fn reconcile_accepts_a_negative_balance_only_on_a_card() {
        let (conn, path) = temp_db();
        reconcile_balance(&conn, &reconcile_input("card_ktc", None, -123_000)).unwrap();
        assert_eq!(
            slot_balance(&conn, "card_ktc", None).unwrap().balance_satang,
            Some(-123_000)
        );

        let refused = reconcile_balance(&conn, &reconcile_input("kbank", None, -1)).unwrap_err();
        assert_eq!(refused, "negative_balance");
        cleanup(&path);
    }

    #[test]
    fn reconcile_accepts_a_credit_balance_on_a_card() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "card_ktc", None, -10_000, "2026-01-01", "2026-01-01T10:00:00+07:00");

        let mut input = reconcile_input("card_ktc", None, 20_000);
        input.resolution = Some(income_resolution(30_000, false));
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(
            slot_balance(&conn, "card_ktc", None).unwrap().balance_satang,
            Some(20_000)
        );
        cleanup(&path);
    }

    #[test]
    fn reconcile_on_a_card_resolves_a_lower_amount_owed_as_a_transfer_from_a_bank() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "card_ktc", None, -10_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");

        let mut input = reconcile_input("card_ktc", None, -5_000);
        input.resolution = Some(transfer_to("kbank"));
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(
            slot_balance(&conn, "card_ktc", None).unwrap().balance_satang,
            Some(-5_000)
        );
        assert_eq!(slot_balance(&conn, "kbank", None).unwrap().balance_satang, Some(95_000));
        cleanup(&path);
    }

    #[test]
    fn reconcile_refuses_paybacks_on_a_card() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "card_ktc", None, -10_000, "2026-01-01", "2026-01-01T10:00:00+07:00");

        let mut input = reconcile_input("card_ktc", None, -20_000);
        input.paybacks = vec![ReconcilePayback {
            debt_id: "debt".to_string(),
            amount_satang: 100,
        }];
        assert_eq!(
            reconcile_balance(&conn, &input).unwrap_err(),
            "invalid_payback"
        );
        cleanup(&path);
    }

    #[test]
    fn a_check_adjustment_records_the_date_it_adjusts_since() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");

        let mut input = reconcile_input("kbank", None, 90_000);
        input.resolution = Some(spending_resolution(10_000));
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(adjusts_since_values(&conn), vec![Some("2026-01-01".to_string())]);
        cleanup(&path);
    }

    #[test]
    fn a_second_check_on_the_same_day_keeps_the_first_checks_window() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");

        let mut first = reconcile_input("kbank", None, 90_000);
        first.resolution = Some(spending_resolution(10_000));
        reconcile_balance(&conn, &first).unwrap();

        let mut second = reconcile_input("kbank", None, 85_000);
        second.resolution = Some(spending_resolution(5_000));
        reconcile_balance(&conn, &second).unwrap();

        assert_eq!(
            adjusts_since_values(&conn),
            vec![Some("2026-01-01".to_string()), Some("2026-01-01".to_string())]
        );
        cleanup(&path);
    }

    #[test]
    fn the_counterpart_reanchor_is_a_kept_anchor() {
        let (conn, path) = temp_db();
        reconcile_balance(&conn, &reconcile_input("kbank", None, 10_000)).unwrap();
        insert_anchor(&conn, "scb", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");

        let mut input = reconcile_input("scb", None, 15_000);
        input.resolution = Some(transfer_to("kbank"));
        input.counterpart_already_checked = true;
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM balance_anchors WHERE account_id = 'kbank' AND kept = 1"),
            1
        );
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM balance_anchors WHERE account_id = 'kbank' AND kept = 0"),
            1
        );
        cleanup(&path);
    }

    #[test]
    fn a_kept_anchor_moves_neither_checked_at_nor_the_next_checks_window() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_kept_anchor(&conn, "kbank", 100_000, "2026-01-05", "2026-01-05T10:00:00+07:00");

        assert_eq!(
            slot_balance(&conn, "kbank", None).unwrap().checked_at,
            Some("2026-01-01T10:00:00+07:00".to_string())
        );

        let mut input = reconcile_input("kbank", None, 90_000);
        input.resolution = Some(spending_resolution(10_000));
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(adjusts_since_values(&conn), vec![Some("2026-01-01".to_string())]);
        cleanup(&path);
    }

    #[test]
    fn teaching_an_own_account_never_targets_a_card() {
        let (conn, path) = temp_db();
        insert_record(&conn, "transfer", 10_000, "2026-01-02", Some("kbank"), None, None, None, None);
        let id: String = conn
            .query_row("SELECT id FROM records", [], |r| r.get(0))
            .unwrap();
        conn.execute(
            "UPDATE records SET receiver_acct_last4 = '4321' WHERE id = ?1",
            params![id],
        )
        .unwrap();

        upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
                id: Some(id),
                kind: "transfer".to_string(),
                amount_satang: 10_000,
                local_date: "2026-01-02".to_string(),
                local_time: None,
                account_id: Some("kbank".to_string()),
                category_id: None,
                payee_raw: None,
                note: None,
                tag_ids: Vec::new(),
                recurring_frequency: None,
                pocket_id: None,
                to_account_id: Some("card_ktc".to_string()),
                to_pocket_id: None,
                to_holding_id: None,
                units: None,
                counts_as_income: true,
                debts: None,
                payback: None,
                legs: None,
            },
        )
        .expect("point the transfer at the card");

        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM own_bank_accounts"),
            0
        );
        cleanup(&path);
    }

    #[test]
    fn a_card_refuses_pockets_and_holdings() {
        let (conn, path) = temp_db();
        assert_eq!(
            create_pocket(&conn, "card_ktc", "Spare", None, None).unwrap_err(),
            "card_no_pockets"
        );
        let holding = crate::holdings::AddHoldingInput {
            account_id: "card_ktc".to_string(),
            asset_class: "crypto".to_string(),
            market: None,
            name: "Bitcoin".to_string(),
            units: "1".to_string(),
            value_satang: None,
            cost_satang: None,
        };
        assert_eq!(
            crate::holdings::add_holding(&conn, &holding).unwrap_err(),
            "card_no_holdings"
        );
        cleanup(&path);
    }

    #[test]
    fn removing_a_card_that_owes_money_is_refused() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "card_ktc", None, -10_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        enable_card(&conn, "card_ktc");
        assert_eq!(remove_wallet(&conn, "card_ktc").unwrap_err(), "card_has_balance");

        insert_anchor(&conn, "card_ktc", None, 0, "2026-02-01", "2026-02-01T10:00:00+07:00");
        remove_wallet(&conn, "card_ktc").unwrap();
        cleanup(&path);
    }

    #[test]
    fn cards_appear_in_add_wallet() {
        let (conn, path) = temp_db();
        let payload = build_wallets(&conn).unwrap();
        let card = payload
            .available_accounts
            .iter()
            .find(|account| account.id == "card_ktc")
            .expect("the KTC card is offered in Add wallet");
        assert_eq!(card.kind, "card");
        cleanup(&path);
    }

    /// An unreviewed payment placeholder: a transfer from Outside into the card that a statement
    /// wrote for a payment no bank record matched (ADR 0020 section 6).
    fn insert_placeholder(conn: &Connection, id: &str, amount: i64, local_date: &str, created_at: &str) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, to_account_id, source,
                                  parse_status, is_reviewed, created_at, updated_at)
             VALUES (?1, 'transfer', ?2, ?3, 'card_ktc', 'pdf_statement', 'needs_review', 0, ?4, ?4)",
            params![id, amount, local_date, created_at],
        )
        .expect("insert placeholder");
    }

    fn placeholder_count(conn: &Connection) -> i64 {
        count_rows(
            conn,
            "SELECT COUNT(*) FROM records WHERE account_id IS NULL AND to_account_id = 'card_ktc' AND source = 'pdf_statement'",
        )
    }

    #[test]
    fn a_bank_check_explained_as_a_transfer_to_a_card_deletes_the_unreviewed_placeholder() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_placeholder(&conn, "ph", 5_000, "2026-01-10", "2026-01-10T12:00:00+07:00");

        let mut input = reconcile_input("kbank", None, 95_000);
        input.local_date = "2026-01-15".to_string();
        input.resolution = Some(transfer_to("card_ktc"));
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(placeholder_count(&conn), 0);
        assert_eq!(slot_balance(&conn, "kbank", None).unwrap().balance_satang, Some(95_000));
        assert_eq!(slot_balance(&conn, "card_ktc", None).unwrap().balance_satang, None);
        cleanup(&path);
    }

    #[test]
    fn a_bank_check_with_two_equal_placeholders_deletes_exactly_one() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_placeholder(&conn, "ph_old", 5_000, "2026-01-10", "2026-01-10T12:00:00+07:00");
        insert_placeholder(&conn, "ph_new", 5_000, "2026-01-11", "2026-01-11T12:00:00+07:00");

        let mut input = reconcile_input("kbank", None, 95_000);
        input.local_date = "2026-01-15".to_string();
        input.resolution = Some(transfer_to("card_ktc"));
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(placeholder_count(&conn), 1);
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM records WHERE id = 'ph_old'"),
            0,
            "the oldest placeholder goes"
        );
        cleanup(&path);
    }

    #[test]
    fn a_cards_own_check_never_deletes_a_placeholder() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "card_ktc", None, -10_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, to_account_id, source,
                                  parse_status, is_reviewed, created_at, updated_at)
             VALUES ('ph_scb', 'transfer', 5000, '2026-01-10', 'card_scb', 'pdf_statement',
                     'needs_review', 0, '2026-01-10T12:00:00+07:00', '2026-01-10T12:00:00+07:00')",
            [],
        )
        .unwrap();

        // The card owes 5,000 more, explained as a transfer to another card whose placeholder is in
        // the window. Only the rule that a card's own check never replaces a placeholder keeps it.
        let mut input = reconcile_input("card_ktc", None, -15_000);
        input.local_date = "2026-01-15".to_string();
        input.resolution = Some(transfer_to("card_scb"));
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM records WHERE id = 'ph_scb'"),
            1,
            "the other card's placeholder stays"
        );
        cleanup(&path);
    }

    #[test]
    fn a_placeholder_the_cards_check_already_counted_is_replaced_without_crediting_the_card_again() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_placeholder(&conn, "ph", 5_000, "2026-01-10", "2026-01-10T12:00:00+07:00");
        let mut card_check = reconcile_input("card_ktc", None, -7_000);
        card_check.local_date = "2026-01-12".to_string();
        reconcile_balance(&conn, &card_check).unwrap();
        let checked_at = slot_balance(&conn, "card_ktc", None).unwrap().checked_at;
        assert_eq!(
            slot_balance(&conn, "card_ktc", None).unwrap().balance_satang,
            Some(-7_000)
        );

        let mut input = reconcile_input("kbank", None, 95_000);
        input.local_date = "2026-01-15".to_string();
        input.resolution = Some(transfer_to("card_ktc"));
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(placeholder_count(&conn), 0);
        assert_eq!(slot_balance(&conn, "kbank", None).unwrap().balance_satang, Some(95_000));
        assert_eq!(
            slot_balance(&conn, "card_ktc", None).unwrap().balance_satang,
            Some(-7_000),
            "the card still shows what it showed"
        );
        assert_eq!(slot_balance(&conn, "card_ktc", None).unwrap().checked_at, checked_at);
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM balance_anchors WHERE account_id = 'card_ktc' AND kept = 1"),
            1
        );
        cleanup(&path);
    }

    #[test]
    fn a_replaced_placeholder_the_card_had_not_checked_writes_no_anchor() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_placeholder(&conn, "ph", 5_000, "2026-01-10", "2026-01-10T12:00:00+07:00");

        let mut input = reconcile_input("kbank", None, 95_000);
        input.local_date = "2026-01-15".to_string();
        input.resolution = Some(transfer_to("card_ktc"));
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(placeholder_count(&conn), 0);
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM balance_anchors WHERE account_id = 'card_ktc'"),
            0
        );
        cleanup(&path);
    }

    #[test]
    fn a_card_purchase_dated_after_the_check_and_imported_after_a_kept_anchor_still_moves_the_card() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 100_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_placeholder(&conn, "ph", 5_000, "2026-01-10", "2026-01-10T12:00:00+07:00");
        let mut card_check = reconcile_input("card_ktc", None, -7_000);
        card_check.local_date = "2026-01-12".to_string();
        reconcile_balance(&conn, &card_check).unwrap();
        let mut input = reconcile_input("kbank", None, 95_000);
        input.local_date = "2026-01-15".to_string();
        input.resolution = Some(transfer_to("card_ktc"));
        reconcile_balance(&conn, &input).unwrap();
        assert_eq!(
            slot_balance(&conn, "card_ktc", None).unwrap().balance_satang,
            Some(-7_000)
        );

        // Statements are not built yet, so the 14th's purchase is inserted directly as the
        // statement's record, imported after the kept anchor.
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, account_id, source,
                                  parse_status, is_reviewed, created_at, updated_at)
             VALUES ('purchase', 'spending', 1000, '2026-01-14', 'card_ktc', 'pdf_statement',
                     'ok', 1, '2026-01-20T10:00:00+07:00', '2026-01-20T10:00:00+07:00')",
            [],
        )
        .unwrap();

        assert_eq!(
            slot_balance(&conn, "card_ktc", None).unwrap().balance_satang,
            Some(-8_000),
            "the card owes 8,000"
        );

        let records_before = count_rows(&conn, "SELECT COUNT(*) FROM records");
        let mut check = reconcile_input("card_ktc", None, -8_000);
        check.local_date = "2026-01-20".to_string();
        reconcile_balance(&conn, &check).unwrap();
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM records"),
            records_before,
            "a card check at 8,000 finds no difference and writes no adjustment"
        );
        cleanup(&path);
    }

    #[test]
    fn a_bank_check_explained_as_a_transfer_to_an_already_checked_card_writes_one_kept_anchor() {
        let (conn, path) = temp_db();
        insert_anchor(
            &conn,
            "kbank",
            None,
            100_000,
            "2026-01-01",
            "2026-01-01T10:00:00+07:00",
        );
        insert_placeholder(
            &conn,
            "ph",
            5_000,
            "2026-01-10",
            "2026-01-10T12:00:00+07:00",
        );
        let mut card_check = reconcile_input("card_ktc", None, -7_000);
        card_check.local_date = "2026-01-12".to_string();
        reconcile_balance(&conn, &card_check).unwrap();

        // The card was confirmed earlier in the session, so the counterpart re-anchor applies to
        // the same save as the placeholder rule: only one anchor may be written.
        let mut input = reconcile_input("kbank", None, 95_000);
        input.local_date = "2026-01-15".to_string();
        input.resolution = Some(transfer_to("card_ktc"));
        input.counterpart_already_checked = true;
        reconcile_balance(&conn, &input).unwrap();

        assert_eq!(placeholder_count(&conn), 0);
        assert_eq!(
            slot_balance(&conn, "card_ktc", None)
                .unwrap()
                .balance_satang,
            Some(-7_000),
            "the card keeps the balance it showed"
        );
        assert_eq!(
            count_rows(
                &conn,
                "SELECT COUNT(*) FROM balance_anchors WHERE account_id = 'card_ktc' AND kept = 1"
            ),
            1
        );
        cleanup(&path);
    }

    fn insert_adjustment(
        conn: &Connection,
        id: &str,
        kind: &str,
        account: &str,
        amount: i64,
        local_date: &str,
        created_at: &str,
    ) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, account_id, source, created_at, updated_at, adjusts_since)
             VALUES (?1, ?2, ?3, ?4, ?5, 'manual', ?6, ?6, ?7)",
            params![id, kind, amount, local_date, account, created_at, days_ago(2)],
        )
        .expect("insert adjustment");
    }

    fn amount_of(conn: &Connection, id: &str) -> Option<i64> {
        conn.query_row(
            "SELECT amount_satang FROM records WHERE id = ?1",
            params![id],
            |r| r.get(0),
        )
        .optional()
        .expect("read amount")
    }

    #[test]
    fn a_transfer_from_an_already_checked_wallet_shrinks_the_adjustment_its_step_wrote() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 10_000, &days_ago(2), "2020-01-01T10:00:00+07:00");
        insert_anchor(&conn, "scb", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");

        let mut kbank = reconcile_input("kbank", None, 5_000);
        kbank.resolution = Some(spending_resolution(5_000));
        kbank.adjustment_id = Some("adj-kbank".to_string());
        reconcile_balance(&conn, &kbank).unwrap();

        let mut scb = reconcile_input("scb", None, 25_000);
        scb.resolution = Some(transfer_to("kbank"));
        scb.counterpart_already_checked = true;
        scb.counterpart_adjustment_ids = vec!["adj-kbank".to_string()];
        reconcile_balance(&conn, &scb).unwrap();

        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM records WHERE kind = 'spending'"),
            0
        );
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM records WHERE kind = 'transfer'"),
            1
        );
        assert_eq!(
            slot_balance(&conn, "kbank", None).unwrap().balance_satang,
            Some(5_000)
        );
        assert_eq!(
            slot_balance(&conn, "scb", None).unwrap().balance_satang,
            Some(25_000)
        );
        cleanup(&path);
    }

    #[test]
    fn a_transfer_into_an_already_checked_wallet_shrinks_the_income_adjustment_its_step_wrote() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 10_000, &days_ago(2), "2020-01-01T10:00:00+07:00");
        insert_anchor(&conn, "scb", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");

        let mut kbank = reconcile_input("kbank", None, 15_000);
        kbank.resolution = Some(income_resolution(5_000, true));
        kbank.adjustment_id = Some("adj-kbank".to_string());
        reconcile_balance(&conn, &kbank).unwrap();

        let mut scb = reconcile_input("scb", None, 15_000);
        scb.resolution = Some(transfer_to("kbank"));
        scb.counterpart_already_checked = true;
        scb.counterpart_adjustment_ids = vec!["adj-kbank".to_string()];
        reconcile_balance(&conn, &scb).unwrap();

        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM records WHERE kind = 'income'"),
            0
        );
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM records WHERE kind = 'transfer'"),
            1
        );
        assert_eq!(
            slot_balance(&conn, "kbank", None).unwrap().balance_satang,
            Some(15_000)
        );
        assert_eq!(
            slot_balance(&conn, "scb", None).unwrap().balance_satang,
            Some(15_000)
        );
        cleanup(&path);
    }

    #[test]
    fn a_transfer_never_shrinks_an_adjustment_the_session_did_not_write() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 10_000, &days_ago(2), "2020-01-01T10:00:00+07:00");
        insert_anchor(&conn, "scb", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");

        let mut morning = reconcile_input("kbank", None, 9_700);
        morning.resolution = Some(spending_resolution(300));
        reconcile_balance(&conn, &morning).unwrap();

        let mut scb = reconcile_input("scb", None, 25_000);
        scb.resolution = Some(transfer_to("kbank"));
        scb.counterpart_already_checked = true;
        reconcile_balance(&conn, &scb).unwrap();

        assert_eq!(
            count_rows(
                &conn,
                "SELECT COUNT(*) FROM records WHERE kind = 'spending' AND amount_satang = 300 AND adjusts_since IS NOT NULL"
            ),
            1
        );
        assert_eq!(
            slot_balance(&conn, "kbank", None).unwrap().balance_satang,
            Some(9_700)
        );
        cleanup(&path);
    }

    #[test]
    fn the_counterparts_adjustments_shrink_oldest_first_by_at_most_the_transfer() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");
        insert_anchor(&conn, "scb", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");
        insert_adjustment(&conn, "older", "spending", "kbank", 3_000, &today(), "2026-01-01T09:00:00+07:00");
        insert_adjustment(&conn, "newer", "spending", "kbank", 4_000, &today(), "2026-01-01T10:00:00+07:00");

        let mut scb = reconcile_input("scb", None, 25_000);
        scb.resolution = Some(transfer_to("kbank"));
        scb.counterpart_already_checked = true;
        scb.counterpart_adjustment_ids = vec!["newer".to_string(), "older".to_string()];
        reconcile_balance(&conn, &scb).unwrap();

        assert_eq!(amount_of(&conn, "older"), None);
        assert_eq!(amount_of(&conn, "newer"), Some(2_000));
        cleanup(&path);
    }

    #[test]
    fn the_counterparts_adjustment_shrinks_by_the_transfer_and_stays_when_larger() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");
        insert_anchor(&conn, "scb", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");
        insert_adjustment(&conn, "big", "spending", "kbank", 8_000, &today(), "2026-01-01T09:00:00+07:00");

        let mut scb = reconcile_input("scb", None, 25_000);
        scb.resolution = Some(transfer_to("kbank"));
        scb.counterpart_already_checked = true;
        scb.counterpart_adjustment_ids = vec!["big".to_string()];
        reconcile_balance(&conn, &scb).unwrap();

        assert_eq!(amount_of(&conn, "big"), Some(3_000));
        assert_eq!(
            slot_balance(&conn, "kbank", None).unwrap().balance_satang,
            Some(12_000)
        );
        cleanup(&path);
    }

    #[test]
    fn the_counterparts_adjustment_with_a_debt_is_never_shrunk() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");
        insert_anchor(&conn, "scb", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");
        insert_adjustment(&conn, "lent", "spending", "kbank", 8_000, &today(), "2026-01-01T09:00:00+07:00");
        conn.execute(
            "INSERT INTO people (id, name, created_at) VALUES ('ann', 'Ann', '2026-01-01T00:00:00+07:00')",
            [],
        )
        .expect("insert person");
        conn.execute(
            "INSERT INTO debts (id, record_id, person_id, kind, amount_satang, created_at)
             VALUES ('debt', 'lent', 'ann', 'lent', 8000, '2026-01-01T09:00:00+07:00')",
            [],
        )
        .expect("insert debt");

        let mut scb = reconcile_input("scb", None, 25_000);
        scb.resolution = Some(transfer_to("kbank"));
        scb.counterpart_already_checked = true;
        scb.counterpart_adjustment_ids = vec!["lent".to_string()];
        reconcile_balance(&conn, &scb).unwrap();

        assert_eq!(amount_of(&conn, "lent"), Some(8_000));
        cleanup(&path);
    }

    #[test]
    fn a_listed_id_that_is_an_earlier_days_or_a_transfer_adjustment_or_on_another_slot_is_left_alone() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");
        insert_anchor(&conn, "scb", None, 20_000, &days_ago(2), "2020-01-01T10:00:00+07:00");
        insert_adjustment(&conn, "earlier", "spending", "kbank", 4_000, &days_ago(1), "2026-01-01T09:00:00+07:00");
        insert_adjustment(&conn, "moved", "transfer", "kbank", 2_000, &today(), "2026-01-01T09:30:00+07:00");
        insert_adjustment(&conn, "other", "spending", "scb", 4_000, &today(), "2026-01-01T10:00:00+07:00");

        let mut scb = reconcile_input("scb", None, 21_000);
        scb.resolution = Some(transfer_to("kbank"));
        scb.counterpart_already_checked = true;
        scb.counterpart_adjustment_ids = vec![
            "earlier".to_string(),
            "moved".to_string(),
            "other".to_string(),
        ];
        reconcile_balance(&conn, &scb).unwrap();

        assert_eq!(amount_of(&conn, "earlier"), Some(4_000));
        assert_eq!(amount_of(&conn, "moved"), Some(2_000));
        assert_eq!(amount_of(&conn, "other"), Some(4_000));
        cleanup(&path);
    }

    #[test]
    fn reconcile_refuses_an_adjustment_id_already_taken() {
        let (conn, path) = temp_db();
        insert_anchor(&conn, "kbank", None, 10_000, &days_ago(2), "2020-01-01T10:00:00+07:00");
        insert_adjustment(&conn, "taken", "spending", "kbank", 100, &today(), "2026-01-01T09:00:00+07:00");

        let mut input = reconcile_input("kbank", None, 9_000);
        input.resolution = Some(spending_resolution(1_000));
        input.adjustment_id = Some("taken".to_string());
        assert_eq!(
            reconcile_balance(&conn, &input).err().as_deref(),
            Some("adjustment_id_taken")
        );

        assert_eq!(count_rows(&conn, "SELECT COUNT(*) FROM records"), 1);
        assert_eq!(count_rows(&conn, "SELECT COUNT(*) FROM balance_anchors"), 1);
        cleanup(&path);
    }
}
