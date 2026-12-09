use std::path::Path;
use std::sync::Mutex;

use chrono::{Datelike, Duration, Local, NaiveDate, SecondsFormat, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::banks::ALL_BANKS;
use crate::cards::ALL_CARD_ISSUERS;
use crate::invest_apps::ALL_INVEST_APPS;
use crate::sync::store::{seed_row, set_floor};

pub struct DbState(pub Mutex<Connection>);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub name_en: String,
    pub name_th: String,
    pub kind: String,
    pub bank_code: Option<String>,
    pub color: String,
    pub uses_shared_album: bool,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: String,
    pub name_en: String,
    pub name_th: String,
    pub kind: String,
    pub icon: String,
    pub color: String,
    pub is_system: bool,
    pub sort_order: i32,
    pub archived: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: String,
    pub name: String,
    pub color: String,
    pub disabled: bool,
    pub sort_order: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordItem {
    pub id: String,
    pub kind: String,
    pub amount_satang: i64,
    pub currency: String,
    pub local_date: String,
    pub local_time: Option<String>,
    pub account_id: Option<String>,
    pub category_id: Option<String>,
    pub payee_raw: Option<String>,
    pub note: Option<String>,
    pub source: String,
    pub parse_status: String,
    pub is_reviewed: bool,
    /// True when a person chose this record's category (saved it with one, set it on a guess, or
    /// edited it). Rule and statement matches leave it false so they never train the guesser.
    #[serde(default)]
    pub category_confirmed: bool,
    pub recurring_rule_id: Option<String>,
    pub tag_ids: Vec<String>,
    pub slip_ref: Option<String>,
    pub slip_qr_raw: Option<String>,
    pub slip_ocr_text: Option<String>,
    pub slip_image_path: Option<String>,
    pub created_at: String,
    pub pocket_id: Option<String>,
    pub to_account_id: Option<String>,
    pub to_pocket_id: Option<String>,
    /// The last four visible digits of the sender's own account as printed on the slip
    /// (ADR 0018); `None` on a manual record and on a slip with fewer than four digits.
    #[serde(default)]
    pub sender_acct_last4: Option<String>,
    /// The last four visible digits of the receiver's account as printed on the slip
    /// (ADR 0018); `None` on a manual record and on a slip with fewer than four digits.
    #[serde(default)]
    pub receiver_acct_last4: Option<String>,
    /// The holding this buy is a transfer into (ADR 0017); `None` on every other record.
    #[serde(default)]
    pub to_holding_id: Option<String>,
    /// How many units a buy bought, canonical decimal text; `None` on every other record.
    #[serde(default)]
    pub units: Option<String>,
    pub counts_as_income: bool,
    /// Set by hand on a spending record: the whole amount is outside the budget (ADR 0019).
    /// Ignored on every other kind.
    #[serde(default)]
    pub out_of_budget: bool,
    /// The parts of this spending record that people owe back (ADR 0013).
    #[serde(default)]
    pub debts: Vec<RecordDebt>,
    /// The sum of this record's debts' non-budget parts; 0 when it has none.
    #[serde(default)]
    pub non_budget_satang: i64,
    /// Set on an income record that pays debts back: which Person and how much of it went
    /// to their debts. `None` on every other record.
    #[serde(default)]
    pub payback: Option<RecordPayback>,
    /// The deductions of a salary (ADR 0022), in position order; empty on every other record.
    #[serde(default)]
    pub legs: Vec<crate::legs::RecordLeg>,
}

/// One debt on a record, as the record sheet and the Debts screen read it.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordDebt {
    pub id: String,
    pub person_id: String,
    pub person_name: String,
    pub kind: String,
    pub amount_satang: i64,
    pub paid_satang: i64,
    pub outstanding_satang: i64,
    pub non_budget_satang: i64,
    /// "open", "paid" or "forgiven", derived from the payments (ADR 0013 rule 4).
    pub status: String,
    /// `photos/<id>.jpg`, or None (ADR 0015).
    pub photo_path: Option<String>,
}

/// A payback record's link to the Person whose debts it paid.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordPayback {
    pub person_id: String,
    pub person_name: String,
    pub allocated_satang: i64,
}

/// One debt a record should carry. A listed `id` updates that debt; no id inserts one.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DebtInput {
    #[serde(default)]
    pub id: Option<String>,
    pub person_id: String,
    pub kind: String,
    pub amount_satang: i64,
    /// `photos/<id>.jpg` or None; a listed id takes this value, absent counted as NULL.
    #[serde(default)]
    pub photo_path: Option<String>,
}

/// The record's optional link to a payback: `Some(person)` allocates over their open debts,
/// `Some({ personId: null })` removes the record's payments.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaybackLink {
    #[serde(default)]
    pub person_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordInput {
    pub id: Option<String>,
    pub kind: String,
    pub amount_satang: i64,
    pub local_date: String,
    pub local_time: Option<String>,
    pub account_id: Option<String>,
    pub category_id: Option<String>,
    pub payee_raw: Option<String>,
    pub note: Option<String>,
    pub tag_ids: Vec<String>,
    pub recurring_frequency: Option<String>,
    /// Which pocket of `account_id` the money moved in or out of. `None` is the wallet's main part.
    #[serde(default)]
    pub pocket_id: Option<String>,
    /// The receiving side of a transfer. `None` means outside the app.
    #[serde(default)]
    pub to_account_id: Option<String>,
    #[serde(default)]
    pub to_pocket_id: Option<String>,
    /// The holding a buy is a transfer into; its Wallet is the target and no pocket is
    /// (ADR 0017). `None` on every other record.
    #[serde(default)]
    pub to_holding_id: Option<String>,
    /// How many units a buy bought, canonical decimal text above 0. Only stored with
    /// `to_holding_id`; ignored and stored as NULL otherwise.
    #[serde(default)]
    pub units: Option<String>,
    /// An income that only moves money into a wallet (a friend paying back) is not income.
    #[serde(default = "default_true")]
    pub counts_as_income: bool,
    /// Mark a spending record wholly outside the budget (ADR 0019). Ignored on other kinds.
    #[serde(default)]
    pub out_of_budget: bool,
    /// Replace this record's debts: a listed id updates one, no id inserts one, an unlisted
    /// debt is deleted. Absent keeps them as they are (ADR 0013).
    #[serde(default)]
    pub debts: Option<Vec<DebtInput>>,
    /// Link this income record to a Person's debts, or clear the link with `personId: null`.
    #[serde(default)]
    pub payback: Option<PaybackLink>,
    /// Replace this record's deductions (ADR 0022 decision 7). Absent keeps them; an empty list
    /// removes them.
    #[serde(default)]
    pub legs: Option<Vec<crate::legs::RecordLeg>>,
}

pub fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FutureRecordItem {
    pub rule_id: String,
    pub kind: String,
    pub amount_satang: i64,
    pub due_date: String,
    pub category_id: Option<String>,
    pub note: Option<String>,
    pub frequency: String,
    pub day_of_month: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub language: String,
    pub month_start_day: i32,
    pub week_start_day: i32,
    pub default_view: String,
    pub allow_shared_album: bool,
    pub owner_names: Vec<String>,
    pub akson_ocr_api_key: String,
    pub akson_ocr_model: String,
    pub english_ocr_engine: String,
    /// Fingerprint / phone-PIN lock (#79). Off by default; older frontends that don't send it keep it off.
    #[serde(default)]
    pub app_lock_enabled: bool,
    /// Opt-in daily reminder (#80). Older frontends that don't send these keep it off at 20:00.
    #[serde(default)]
    pub reminder_enabled: bool,
    /// Local time of day, `HH:MM`.
    #[serde(default = "default_reminder_time")]
    pub reminder_time: String,
    /// Download the platform's public price files (ADR 0014). On unless turned off; an older
    /// frontend that does not send it keeps it on.
    #[serde(default = "default_true")]
    pub price_feed_enabled: bool,
    /// Lets a person change a split record's parts (ADR 0022). Off by default.
    #[serde(default)]
    pub edit_split_transactions: bool,
}

fn default_reminder_time() -> String {
    "20:00".to_string()
}

/// `HH:MM` with a real hour and minute, or None.
pub fn valid_reminder_time(v: &str) -> Option<String> {
    let (h, m) = v.split_once(':')?;
    if h.len() != 2 || m.len() != 2 {
        return None;
    }
    let (h, m) = (h.parse::<u8>().ok()?, m.parse::<u8>().ok()?);
    (h < 24 && m < 60).then(|| format!("{h:02}:{m:02}"))
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            language: "en".to_string(),
            month_start_day: 1,
            week_start_day: 0,
            default_view: "monthly".to_string(),
            allow_shared_album: false,
            owner_names: Vec::new(),
            akson_ocr_api_key: String::new(),
            akson_ocr_model: "AksonOCR-preview".to_string(),
            english_ocr_engine: "mlkit_latin".to_string(),
            app_lock_enabled: false,
            reminder_enabled: false,
            reminder_time: default_reminder_time(),
            price_feed_enabled: true,
            edit_split_transactions: false,
        }
    }
}

pub fn init_db(db_path: &Path) -> Result<Connection, String> {
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("create db dir: {e}"))?;
    }
    let conn = Connection::open(db_path).map_err(|e| format!("open sqlite: {e}"))?;
    conn.execute_batch(
        r#"
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS accounts (
            id TEXT PRIMARY KEY,
            name_en TEXT NOT NULL,
            name_th TEXT NOT NULL,
            kind TEXT NOT NULL,
            bank_code TEXT,
            color TEXT NOT NULL,
            uses_shared_album INTEGER NOT NULL DEFAULT 0,
            enabled INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS categories (
            id TEXT PRIMARY KEY,
            name_en TEXT NOT NULL,
            name_th TEXT NOT NULL,
            kind TEXT NOT NULL,
            icon TEXT NOT NULL,
            color TEXT NOT NULL,
            is_system INTEGER NOT NULL DEFAULT 0,
            sort_order INTEGER NOT NULL DEFAULT 0,
            archived INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS tags (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL UNIQUE,
            color TEXT NOT NULL DEFAULT '#3b82f6',
            disabled INTEGER NOT NULL DEFAULT 0,
            sort_order INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS recurring_rules (
            id TEXT PRIMARY KEY,
            kind TEXT NOT NULL,
            amount_satang INTEGER NOT NULL,
            category_id TEXT,
            account_id TEXT,
            note TEXT,
            payee_raw TEXT,
            tag_ids TEXT NOT NULL DEFAULT '[]',
            frequency TEXT NOT NULL,
            day_of_month INTEGER,
            next_run_date TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS records (
            id TEXT PRIMARY KEY,
            kind TEXT NOT NULL,
            amount_satang INTEGER NOT NULL,
            currency TEXT NOT NULL DEFAULT 'THB',
            local_date TEXT NOT NULL,
            local_time TEXT,
            account_id TEXT,
            category_id TEXT,
            payee_raw TEXT,
            payee_normalized TEXT,
            note TEXT,
            source TEXT NOT NULL DEFAULT 'manual',
            parse_status TEXT NOT NULL DEFAULT 'ok',
            is_reviewed INTEGER NOT NULL DEFAULT 1,
            category_confirmed INTEGER NOT NULL DEFAULT 0,
            recurring_rule_id TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS record_legs (
            record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
            position INTEGER NOT NULL,
            kind TEXT NOT NULL,
            category_id TEXT,
            label TEXT,
            amount_satang INTEGER NOT NULL,
            PRIMARY KEY (record_id, position)
        );

        DROP VIEW IF EXISTS record_category_parts;
        CREATE VIEW record_category_parts AS
          SELECT r.id AS record_id, r.category_id AS category_id,
                 r.amount_satang - COALESCE((SELECT SUM(ABS(l.amount_satang)) FROM record_legs l
                                             WHERE l.record_id = r.id AND l.kind = 'category'), 0) AS amount_satang,
                 EXISTS (SELECT 1 FROM record_legs l WHERE l.record_id = r.id AND l.kind = 'category') AS is_split
          FROM records r
          UNION ALL
          SELECT l.record_id, l.category_id, ABS(l.amount_satang), 1
          FROM record_legs l WHERE l.kind = 'category';

        CREATE INDEX IF NOT EXISTS idx_records_date ON records(local_date DESC);
        CREATE INDEX IF NOT EXISTS idx_records_kind ON records(kind);
        CREATE INDEX IF NOT EXISTS idx_records_category ON records(category_id);
        CREATE INDEX IF NOT EXISTS idx_records_account ON records(account_id);

        CREATE TABLE IF NOT EXISTS record_tags (
            record_id TEXT NOT NULL,
            tag_id TEXT NOT NULL,
            PRIMARY KEY (record_id, tag_id),
            FOREIGN KEY (record_id) REFERENCES records(id) ON DELETE CASCADE,
            FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS slips (
            id TEXT PRIMARY KEY,
            record_id TEXT NOT NULL,
            media_store_id TEXT,
            content_sha256 TEXT NOT NULL UNIQUE,
            sending_bank TEXT,
            trans_ref TEXT,
            qr_raw TEXT,
            ocr_text TEXT,
            image_path TEXT,
            album_name TEXT,
            detected_bank TEXT,
            parsed_at TEXT NOT NULL,
            FOREIGN KEY (record_id) REFERENCES records(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS slip_corrections (
            record_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
            detected_bank TEXT NOT NULL,
            corrected_to TEXT NOT NULL,
            corrected_at TEXT NOT NULL
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_slips_bank_ref
            ON slips(sending_bank, trans_ref)
            WHERE sending_bank IS NOT NULL AND trans_ref IS NOT NULL;

        CREATE TABLE IF NOT EXISTS payee_rules (
            id TEXT PRIMARY KEY,
            pattern TEXT NOT NULL UNIQUE,
            category_id TEXT NOT NULL,
            kind_override TEXT,
            hit_count INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS budgets (
            id TEXT PRIMARY KEY,
            scope_type TEXT NOT NULL,
            scope_id TEXT,
            period_type TEXT NOT NULL DEFAULT 'monthly',
            limit_satang INTEGER NOT NULL,
            alert_threshold_pct INTEGER NOT NULL DEFAULT 80,
            active INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS activity_log (
            local_date TEXT PRIMARY KEY,
            slips_synced INTEGER NOT NULL DEFAULT 0,
            records_categorized INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS scanned_media (
            media_store_id TEXT PRIMARY KEY,
            scanned_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS scanned_months (
            year_month TEXT PRIMARY KEY
        );

        CREATE TABLE IF NOT EXISTS intake_receipts (
            id TEXT PRIMARY KEY,
            secret TEXT NOT NULL,
            kind TEXT NOT NULL CHECK (kind IN ('feedback','donation')),
            record_id TEXT,
            with_image INTEGER NOT NULL DEFAULT 0,
            sent_on TEXT NOT NULL,
            expires_on TEXT NOT NULL
        );
        "#,
    )
    .map_err(|e| format!("run migrations: {e}"))?;

    // Safe additive migration for existing SQLite databases
    let _ = conn.execute("ALTER TABLE slips ADD COLUMN image_path TEXT", []);
    // Which album a slip came from, and the app the parser detected for it. Rows
    // written before these columns stay NULL; there is no backfill.
    add_columns(
        &conn,
        "slips",
        &[
            ("album_name", "ALTER TABLE slips ADD COLUMN album_name TEXT"),
            ("detected_bank", "ALTER TABLE slips ADD COLUMN detected_bank TEXT"),
        ],
    )?;
    add_recurring_rule_templates(&conn)?;
    add_wallet_schema(&conn)?;
    add_own_bank_account_schema(&conn)?;
    add_holdings_schema(&conn)?;
    // ADR 0019: the hand-set outside-the-budget mark. Its own block, so a later schema
    // change next to it merges cleanly.
    add_out_of_budget_schema(&conn)?;
    crate::debts::add_debt_schema(&conn)?;
    add_category_confirmed(&conn)?;
    add_card_schema(&conn)?;
    // The mapper's device-only state (OpenJot ADR 0024): unknown fields, held records and the
    // Needs review flags. Created here, so the registry guard sees them.
    crate::sync::mapper::side::create_tables(&conn)?;
    // Sync's device-only tables, `sync_engine` (the device's one row) and `sync_spaces` (one engine state per space)
    // (`docs/sync-adapter.md`, "What is stored"). They hold no secret, and no trigger is generated for them, so they are
    // created before the install below like the rest of the sync state.
    crate::sync::adapter::store::create_table(&conn)?;
    // Sync state (ADR 0023). Every table created later in init_db must be created before this call,
    // so its triggers are generated.
    crate::sync::store::install(&conn)?;
    // The floor clock is the zero clock on every phone (ADR 0023, decision 6): an install that wrote the old floor moves here.
    crate::sync::store::move_old_floor(&conn)?;

    seed_defaults(&conn)?;
    // The card wallets exist now. A failed migration is logged and tried again on the next start.
    if let Err(error) = migrate_statement_lines_to_cards(&conn) {
        eprintln!("card migration did not run: {error}");
    }
    Ok(conn)
}

/// ADR 0020: credit-card wallets. `records.adjusts_since` marks a balance check's adjustment
/// with the window it explains, `balance_anchors.kept` marks an anchor the engine wrote to keep
/// a balance (section 5), and `record_claims` says which statement line or slip an existing
/// record stands for (section 6). Existing databases get the columns in place.
fn add_card_schema(conn: &Connection) -> Result<(), String> {
    add_columns(
        conn,
        "records",
        &[(
            "adjusts_since",
            "ALTER TABLE records ADD COLUMN adjusts_since TEXT",
        )],
    )?;
    add_columns(
        conn,
        "balance_anchors",
        &[(
            "kept",
            "ALTER TABLE balance_anchors ADD COLUMN kept INTEGER NOT NULL DEFAULT 0",
        )],
    )?;
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS record_claims (
            claim_key TEXT NOT NULL,
            record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
            amount_satang INTEGER NOT NULL,
            PRIMARY KEY (claim_key, record_id)
        );
        "#,
    )
    .map_err(|e| format!("create record_claims: {e}"))
}

/// A statement line the importer filed before cards existed (ADR 0020 section 8).
struct LegacyStatementLine {
    id: String,
    kind: String,
    account_id: Option<String>,
    to_account_id: Option<String>,
    to_holding_id: Option<String>,
    note: Option<String>,
    payee_raw: Option<String>,
    local_date: String,
}

/// Moves the statement lines filed on a bank to the card that issued them (ADR 0020 section 8).
/// It runs once, guarded by `cards_migrated`. An error rolls back and leaves the key unset, so the
/// next start tries again.
pub fn migrate_statement_lines_to_cards(conn: &Connection) -> Result<(), String> {
    if setting_value(conn, "cards_migrated")?.as_deref() == Some("1") {
        return Ok(());
    }
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin card migration: {e}"))?;
    let recent_from = (Local::now().date_naive() - Duration::days(35))
        .format("%Y-%m-%d")
        .to_string();
    let mut cards = std::collections::BTreeSet::new();
    for line in &legacy_statement_lines(&tx)? {
        let Some(issuer) =
            crate::statement::legacy_issuer(line.note.as_deref(), line.account_id.as_deref())
        else {
            continue;
        };
        let on_the_bank = issuer.legacy_bank_account();
        if line
            .account_id
            .as_deref()
            .is_some_and(|account| Some(account) != on_the_bank)
        {
            continue;
        }
        let card = issuer.card_account_id();
        let recent = line.local_date.as_str() >= recent_from.as_str();
        if move_legacy_line(&tx, line, card, recent)? {
            cards.insert(card);
        }
    }
    for card in cards {
        tx.execute(
            "UPDATE accounts SET enabled = 1 WHERE id = ?1",
            params![card],
        )
        .map_err(|e| format!("enable migrated card: {e}"))?;
    }
    tx.execute(
        "INSERT INTO app_settings (key, value) VALUES ('cards_migrated', '1')
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [],
    )
    .map_err(|e| format!("mark card migration: {e}"))?;
    tx.commit()
        .map_err(|e| format!("commit card migration: {e}"))
}

fn legacy_statement_lines(conn: &Connection) -> Result<Vec<LegacyStatementLine>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, kind, account_id, to_account_id, to_holding_id, note, payee_raw, local_date
             FROM records WHERE source = 'pdf_statement'",
        )
        .map_err(|e| format!("prepare card migration: {e}"))?;
    let rows = stmt
        .query_map([], |r| {
            Ok(LegacyStatementLine {
                id: r.get(0)?,
                kind: r.get(1)?,
                account_id: r.get(2)?,
                to_account_id: r.get(3)?,
                to_holding_id: r.get(4)?,
                note: r.get(5)?,
                payee_raw: r.get(6)?,
                local_date: r.get(7)?,
            })
        })
        .map_err(|e| format!("query card migration: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

/// Moves one legacy line onto its card, keeping `updated_at`. Returns false for a shape the ADR
/// leaves alone: a transfer the person pointed at a wallet.
fn move_legacy_line(
    conn: &Connection,
    line: &LegacyStatementLine,
    card: &str,
    recent: bool,
) -> Result<bool, String> {
    let changed = if matches!(line.kind.as_str(), "spending" | "income")
        || line.to_holding_id.is_some()
    {
        conn.execute(
            "UPDATE records SET account_id = ?2, pocket_id = NULL WHERE id = ?1",
            params![line.id, card],
        )
    } else if line.kind == "transfer" && line.to_account_id.is_none() {
        if crate::statement::is_payment_line(line.payee_raw.as_deref().unwrap_or("")) {
            conn.execute(
                "UPDATE records SET account_id = NULL, pocket_id = NULL, to_account_id = ?2, to_pocket_id = NULL,
                        parse_status = CASE WHEN ?3 THEN 'needs_review' ELSE parse_status END,
                        is_reviewed = CASE WHEN ?3 THEN 0 ELSE is_reviewed END
                 WHERE id = ?1",
                params![line.id, card, recent],
            )
        } else {
            conn.execute(
                "UPDATE records SET kind = 'income', account_id = ?2, pocket_id = NULL,
                        to_account_id = NULL, to_pocket_id = NULL, category_id = NULL, counts_as_income = 0
                 WHERE id = ?1",
                params![line.id, card],
            )
        }
    } else {
        return Ok(false);
    };
    changed
        .map(|rows| rows > 0)
        .map_err(|e| format!("move statement line: {e}"))
}

/// Wallets are balances checked forward from an anchor. Older databases have
/// neither the pocket tables nor the record columns, so add them in place.
fn add_wallet_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS pockets (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            name TEXT NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0,
            archived INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            icon TEXT,
            color TEXT
        );

        CREATE TABLE IF NOT EXISTS balance_anchors (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            pocket_id TEXT,
            balance_satang INTEGER NOT NULL,
            local_date TEXT NOT NULL,
            set_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_anchors_slot ON balance_anchors(account_id, pocket_id, set_at);
        "#,
    )
    .map_err(|e| format!("create wallet tables: {e}"))?;

    add_columns(
        conn,
        "records",
        &[
            ("pocket_id", "ALTER TABLE records ADD COLUMN pocket_id TEXT"),
            ("to_account_id", "ALTER TABLE records ADD COLUMN to_account_id TEXT"),
            ("to_pocket_id", "ALTER TABLE records ADD COLUMN to_pocket_id TEXT"),
            (
                "counts_as_income",
                "ALTER TABLE records ADD COLUMN counts_as_income INTEGER NOT NULL DEFAULT 1",
            ),
        ],
    )?;
    // A recurring rule posts the same wallet sides and income flag as the record it was
    // created from, so a transfer or a payback keeps moving the wallets on every run.
    add_columns(
        conn,
        "recurring_rules",
        &[
            ("pocket_id", "ALTER TABLE recurring_rules ADD COLUMN pocket_id TEXT"),
            ("to_account_id", "ALTER TABLE recurring_rules ADD COLUMN to_account_id TEXT"),
            ("to_pocket_id", "ALTER TABLE recurring_rules ADD COLUMN to_pocket_id TEXT"),
            (
                "counts_as_income",
                "ALTER TABLE recurring_rules ADD COLUMN counts_as_income INTEGER NOT NULL DEFAULT 1",
            ),
        ],
    )?;
    // A pocket keeps its own icon and colour, chosen from the category choices. An old
    // database has neither column; both stay NULL and the app falls back to the wallet.
    add_columns(
        conn,
        "pockets",
        &[
            ("icon", "ALTER TABLE pockets ADD COLUMN icon TEXT"),
            ("color", "ALTER TABLE pockets ADD COLUMN color TEXT"),
        ],
    )?;
    Ok(())
}

/// Own bank accounts by the last four digits printed on a slip (ADR 0018). Each wallet
/// keeps the account numbers it has seen; a later account gets a pocket of its own once it
/// has been seen twice. The record columns store what one slip showed, so a re-parse and a
/// backfill can learn from slips that were imported before this table existed.
fn add_own_bank_account_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS own_bank_accounts (
            account_id TEXT NOT NULL,
            last4 TEXT NOT NULL,
            pocket_id TEXT,
            seen_count INTEGER NOT NULL DEFAULT 1,
            first_seen_at TEXT NOT NULL,
            taught_by_hand INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (account_id, last4)
        );
        "#,
    )
    .map_err(|e| format!("create own bank accounts: {e}"))?;

    add_columns(
        conn,
        "own_bank_accounts",
        &[(
            "taught_by_hand",
            "ALTER TABLE own_bank_accounts ADD COLUMN taught_by_hand INTEGER NOT NULL DEFAULT 0",
        )],
    )?;
    add_columns(
        conn,
        "records",
        &[
            (
                "sender_acct_last4",
                "ALTER TABLE records ADD COLUMN sender_acct_last4 TEXT",
            ),
            (
                "receiver_acct_last4",
                "ALTER TABLE records ADD COLUMN receiver_acct_last4 TEXT",
            ),
        ],
    )
}

/// Holdings and the platform price cache (ADR 0014): one row per asset in one Wallet, its
/// append-only checks, and the newest price the platform has published for an instrument.
/// The `records` columns a buy needs (ADR 0017) are added here, idempotently.
fn add_holdings_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS holdings (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            asset_class TEXT NOT NULL,
            market TEXT,
            name TEXT NOT NULL,
            symbol TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS holding_checks (
            id TEXT PRIMARY KEY,
            holding_id TEXT NOT NULL,
            units TEXT NOT NULL,
            value_satang INTEGER,
            cost_satang INTEGER,
            local_date TEXT NOT NULL,
            set_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_holding_checks ON holding_checks(holding_id, set_at);

        CREATE TABLE IF NOT EXISTS instrument_prices (
            instrument_key TEXT PRIMARY KEY,
            price_thb TEXT NOT NULL,
            price_as_of TEXT NOT NULL,
            fetched_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS price_feed_files (
            asset_class TEXT PRIMARY KEY,
            checked_at TEXT NOT NULL,
            body TEXT
        );
        "#,
    )
    .map_err(|e| format!("create holdings tables: {e}"))?;

    // A buy is a record of kind transfer that points at a holding and carries its units
    // (ADR 0017). Both stay NULL on every other record.
    add_columns(
        conn,
        "records",
        &[
            ("to_holding_id", "ALTER TABLE records ADD COLUMN to_holding_id TEXT"),
            ("units", "ALTER TABLE records ADD COLUMN units TEXT"),
        ],
    )
}

/// Adds the named columns to a table, skipping any it already has, so an old database
/// and one created by `init_db` end up the same.
pub(crate) fn add_columns(conn: &Connection, table: &str, columns: &[(&str, &str)]) -> Result<(), String> {
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("migrate {table}: {e}"))?;
    for (name, sql) in columns {
        let present: i64 = tx
            .query_row(
                &format!("SELECT COUNT(*) FROM pragma_table_info('{table}') WHERE name = ?1"),
                params![name],
                |r| r.get(0),
            )
            .map_err(|e| format!("inspect {table} columns: {e}"))?;
        if present == 0 {
            tx.execute(sql, [])
                .map_err(|e| format!("add {table} column {name}: {e}"))?;
        }
    }
    tx.commit().map_err(|e| format!("migrate {table}: {e}"))
}

/// A spending record the person set outside the budget (ADR 0019). Added in place, so an
/// older database reads every record as inside the budget.
fn add_out_of_budget_schema(conn: &Connection) -> Result<(), String> {
    add_columns(
        conn,
        "records",
        &[(
            "out_of_budget",
            "ALTER TABLE records ADD COLUMN out_of_budget INTEGER NOT NULL DEFAULT 0",
        )],
    )
}

/// `records.category_confirmed` marks a category a person chose. Before this column, the
/// guesser used `is_reviewed`, which statement imports also set, so a matching rule looked like
/// a person's choice. Backfill once, when the column is first added: a reviewed record with a
/// category counts, except an imported statement line untouched since it was written.
fn add_category_confirmed(conn: &Connection) -> Result<(), String> {
    let present: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('records') WHERE name = 'category_confirmed'",
            [],
            |r| r.get(0),
        )
        .map_err(|e| format!("inspect records columns: {e}"))?;
    add_columns(
        conn,
        "records",
        &[(
            "category_confirmed",
            "ALTER TABLE records ADD COLUMN category_confirmed INTEGER NOT NULL DEFAULT 0",
        )],
    )?;
    if present == 0 {
        conn.execute(
            "UPDATE records SET category_confirmed = 1
             WHERE category_id IS NOT NULL AND is_reviewed = 1
               AND NOT (source = 'pdf_statement' AND updated_at = created_at)",
            [],
        )
        .map_err(|e| format!("backfill category_confirmed: {e}"))?;
    }
    Ok(())
}

/// Recurring rules store the payee and tags they post with. Rules saved before
/// these columns existed copy them from the record they were created from.
fn add_recurring_rule_templates(conn: &Connection) -> Result<(), String> {
    let has_payee: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('recurring_rules') WHERE name = 'payee_raw'",
            [],
            |r| r.get(0),
        )
        .map_err(|e| format!("inspect recurring rules: {e}"))?;
    if has_payee > 0 {
        return Ok(());
    }
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("migrate recurring rules: {e}"))?;
    tx.execute_batch(
        r#"
        ALTER TABLE recurring_rules ADD COLUMN payee_raw TEXT;
        ALTER TABLE recurring_rules ADD COLUMN tag_ids TEXT NOT NULL DEFAULT '[]';
        UPDATE recurring_rules SET
            payee_raw = (
                SELECT r.payee_raw FROM records r
                WHERE r.recurring_rule_id = recurring_rules.id
                ORDER BY r.created_at LIMIT 1
            ),
            tag_ids = (
                SELECT json_group_array(rt.tag_id) FROM record_tags rt
                WHERE rt.record_id = (
                    SELECT r.id FROM records r
                    WHERE r.recurring_rule_id = recurring_rules.id
                    ORDER BY r.created_at LIMIT 1
                )
            );
        "#,
    )
    .map_err(|e| format!("migrate recurring rules: {e}"))?;
    tx.commit()
        .map_err(|e| format!("migrate recurring rules: {e}"))
}

/// Seeds the rows the app writes by itself (ADR 0023): a seed the person deleted is never seeded
/// again, and an untouched one carries the floor clock so an edit on any phone wins.
fn seed_defaults(conn: &Connection) -> Result<(), String> {
    use rusqlite::types::Value;
    // One transaction for every seed, so a first start after the upgrade commits once, not once
    // per seed. The statements below run on `conn`, inside it.
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin seeding: {e}"))?;
    let text = |s: &str| Value::Text(s.to_string());
    // Seed all 20 Thai banks/wallets + Cash
    for bank in ALL_BANKS {
        seed_row(
            conn,
            "accounts",
            &[("id", text(bank.id))],
            &[
                ("name_en", text(bank.name_en)),
                ("name_th", text(bank.name_th)),
                ("kind", text(bank.kind)),
                ("bank_code", bank.bot_code.map_or(Value::Null, text)),
                ("color", text(bank.color)),
                ("uses_shared_album", Value::from(i64::from(bank.uses_shared_album))),
                ("enabled", Value::Integer(1)),
            ],
        )
        .map_err(|e| format!("seed bank {}: {e}", bank.id))?;
    }

    seed_row(
        conn,
        "accounts",
        &[("id", text("cash"))],
        &[
            ("name_en", text("Cash")),
            ("name_th", text("เงินสด")),
            ("kind", text("cash")),
            ("bank_code", Value::Null),
            ("color", text("#10b981")),
            ("uses_shared_album", Value::Integer(0)),
            ("enabled", Value::Integer(1)),
        ],
    )
    .map_err(|e| format!("seed cash: {e}"))?;

    // The 58 investment apps are Wallets too, but disabled: they must not crowd the record
    // wallet picker, the record filter or the slip-scanning bank list until the person adds
    // one (ADR 0014). `add_holding` enables the app it writes to.
    for app in ALL_INVEST_APPS {
        seed_row(
            conn,
            "accounts",
            &[("id", text(app.id))],
            &[
                ("name_en", text(app.name_en)),
                ("name_th", text(app.name_th)),
                ("kind", text("invest")),
                ("bank_code", Value::Null),
                ("color", text(app.color)),
                ("uses_shared_album", Value::Integer(0)),
                ("enabled", Value::Integer(0)),
            ],
        )
        .map_err(|e| format!("seed investment app {}: {e}", app.id))?;
    }

    // The credit-card wallets (ADR 0020 section 2) are disabled until a statement enables one or
    // the person adds one. A card has no bank code, so it has no slip album and no BOT code.
    for card in ALL_CARD_ISSUERS {
        seed_row(
            conn,
            "accounts",
            &[("id", text(card.id))],
            &[
                ("name_en", text(card.name_en)),
                ("name_th", text(card.name_th)),
                ("kind", text("card")),
                ("bank_code", Value::Null),
                ("color", text(card.color)),
                ("uses_shared_album", Value::Integer(0)),
                ("enabled", Value::Integer(0)),
            ],
        )
        .map_err(|e| format!("seed card wallet {}: {e}", card.id))?;
    }

    // 15 default Spending categories + 6 default Income categories
    let default_categories: &[(&str, &str, &str, &str, &str, &str, i32)] = &[
        ("cat_food", "Food", "อาหารและเครื่องดื่ม", "spending", "utensils", "#f97316", 1),
        ("cat_transport", "Transport & car", "เดินทางและรถยนต์", "spending", "car", "#06b6d4", 2),
        ("cat_necessities", "Necessities", "ของใช้จำเป็น", "spending", "shopping-basket", "#eab308", 3),
        ("cat_shopping", "Shopping", "ช้อปปิ้ง", "spending", "shopping-bag", "#ec4899", 4),
        ("cat_entertainment", "Entertainment", "บันเทิง", "spending", "film", "#ef4444", 5),
        ("cat_home", "Home & utilities", "บ้านและสาธารณูปโภค", "spending", "home", "#3b82f6", 6),
        ("cat_health", "Health & wellness", "สุขภาพ", "spending", "heart-pulse", "#14b8a6", 7),
        ("cat_family", "Family & pets", "ครอบครัวและสัตว์เลี้ยง", "spending", "users", "#a855f7", 8),
        ("cat_giving", "Giving", "ให้และทำบุญ", "spending", "gift", "#8b5cf6", 9),
        ("cat_travel", "Travel", "ท่องเที่ยว", "spending", "plane", "#0ea5e9", 10),
        ("cat_education", "Education", "การศึกษา", "spending", "graduation-cap", "#6366f1", 11),
        ("cat_work", "Work & business", "งานและธุรกิจ", "spending", "briefcase", "#d97706", 12),
        ("cat_invest", "Save & invest", "ออมและลงทุน", "spending", "trending-up", "#84cc16", 13),
        ("cat_loans", "Loans & cards", "สินเชื่อและบัตรเครดิต", "spending", "credit-card", "#64748b", 14),
        ("cat_other_spend", "Other", "อื่นๆ", "spending", "ellipsis", "#94a3b8", 15),
        ("cat_salary", "Salary", "เงินเดือน", "income", "wallet", "#22c55e", 1),
        ("cat_wages", "Wages", "ค่าจ้าง", "income", "hand-coins", "#10b981", 2),
        ("cat_gifts_in", "Gifts", "ของขวัญ / โบนัส", "income", "gift", "#84cc16", 3),
        ("cat_trade", "Trade & business", "ค้าขาย / ธุรกิจ", "income", "store", "#14b8a6", 4),
        ("cat_cashback", "Cashback", "เงินคืน", "income", "rotate-ccw", "#06b6d4", 5),
        ("cat_other_in", "Other", "อื่นๆ", "income", "ellipsis", "#94a3b8", 6),
    ];

    for (id, en, th, kind, icon, color, order) in default_categories {
        seed_row(
            conn,
            "categories",
            &[("id", text(*id))],
            &[
                ("name_en", text(*en)),
                ("name_th", text(*th)),
                ("kind", text(*kind)),
                ("icon", text(*icon)),
                ("color", text(*color)),
                ("is_system", Value::Integer(1)),
                ("sort_order", Value::Integer(i64::from(*order))),
                ("archived", Value::Integer(0)),
            ],
        )
        .map_err(|e| format!("seed category {id}: {e}"))?;
    }

    // Starter Thai merchant auto-categorization rules
    let merchant_seeds: &[(&str, &str)] = &[
        ("7-eleven", "cat_food"),
        ("cp all", "cat_food"),
        ("starbucks", "cat_food"),
        ("cafe amazon", "cat_food"),
        ("central restaurants", "cat_food"),
        ("mk restaurant", "cat_food"),
        ("grabfood", "cat_food"),
        ("lineman", "cat_food"),
        ("bangkok smartcard", "cat_transport"),
        ("bts", "cat_transport"),
        ("mrt", "cat_transport"),
        ("bem", "cat_transport"),
        ("ptt", "cat_transport"),
        ("bangchak", "cat_transport"),
        ("grab", "cat_transport"),
        ("bolt", "cat_transport"),
        ("shopee", "cat_shopping"),
        ("lazada", "cat_shopping"),
        ("lotus", "cat_necessities"),
        ("big c", "cat_necessities"),
        ("makro", "cat_necessities"),
        ("netflix", "cat_entertainment"),
        ("spotify", "cat_entertainment"),
        ("youtube", "cat_entertainment"),
        ("major cineplex", "cat_entertainment"),
        ("sf cinema", "cat_entertainment"),
        ("mea", "cat_home"),
        ("pea", "cat_home"),
        ("mwa", "cat_home"),
        ("ais", "cat_home"),
        ("true", "cat_home"),
        ("dtac", "cat_home"),
    ];
    for (pattern, cat_id) in merchant_seeds {
        let id = format!("seed_{}", pattern.replace(' ', "_"));
        seed_row(
            conn,
            "payee_rules",
            &[("id", text(id.as_str()))],
            &[
                ("pattern", text(*pattern)),
                ("category_id", text(*cat_id)),
                ("hit_count", Value::Integer(1)),
            ],
        )
        .map_err(|e| format!("seed merchant {pattern}: {e}"))?;
    }

    tx.commit().map_err(|e| format!("commit seeding: {e}"))
}

pub fn load_settings(conn: &Connection) -> Result<AppSettings, String> {
    let mut s = AppSettings::default();
    let mut stmt = conn
        .prepare("SELECT key, value FROM app_settings")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))
        .map_err(|e| e.to_string())?;

    for row in rows {
        let (k, v) = row.map_err(|e| e.to_string())?;
        match k.as_str() {
            "language" => s.language = v,
            "month_start_day" => {
                if let Ok(n) = v.parse::<i32>() {
                    s.month_start_day = n.clamp(1, 28);
                }
            }
            "week_start_day" => {
                if let Ok(n) = v.parse::<i32>() {
                    s.week_start_day = n.clamp(0, 6);
                }
            }
            "default_view" => s.default_view = v,
            "allow_shared_album" => s.allow_shared_album = v == "true",
            "owner_names" => {
                if let Ok(names) = serde_json::from_str::<Vec<String>>(&v) {
                    s.owner_names = names;
                }
            }
            "akson_ocr_api_key" => s.akson_ocr_api_key = v,
            "akson_ocr_model" => s.akson_ocr_model = v,
            "english_ocr_engine" => s.english_ocr_engine = v,
            "app_lock_enabled" => s.app_lock_enabled = v == "true",
            "reminder_enabled" => s.reminder_enabled = v == "true",
            "reminder_time" => {
                if let Some(t) = valid_reminder_time(&v) {
                    s.reminder_time = t;
                }
            }
            "price_feed_enabled" => s.price_feed_enabled = v == "true",
            "edit_split_transactions" => s.edit_split_transactions = v == "true",
            _ => {}
        }
    }
    Ok(s)
}

pub fn save_settings(conn: &Connection, s: &AppSettings) -> Result<(), String> {
    let pairs: Vec<(&str, String)> = vec![
        ("language", s.language.clone()),
        ("month_start_day", s.month_start_day.clamp(1, 28).to_string()),
        ("week_start_day", s.week_start_day.clamp(0, 6).to_string()),
        ("default_view", s.default_view.clone()),
        ("allow_shared_album", s.allow_shared_album.to_string()),
        (
            "owner_names",
            serde_json::to_string(&s.owner_names).unwrap_or_else(|_| "[]".to_string()),
        ),
        ("akson_ocr_api_key", s.akson_ocr_api_key.clone()),
        ("akson_ocr_model", s.akson_ocr_model.clone()),
        ("english_ocr_engine", s.english_ocr_engine.clone()),
        ("app_lock_enabled", s.app_lock_enabled.to_string()),
        ("reminder_enabled", s.reminder_enabled.to_string()),
        (
            "reminder_time",
            valid_reminder_time(&s.reminder_time).unwrap_or_else(default_reminder_time),
        ),
        ("price_feed_enabled", s.price_feed_enabled.to_string()),
        (
            "edit_split_transactions",
            s.edit_split_transactions.to_string(),
        ),
    ];
    for (k, v) in pairs {
        conn.execute(
            "INSERT INTO app_settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![k, v],
        )
        .map_err(|e| format!("save setting {k}: {e}"))?;
    }
    Ok(())
}

/// What Home's slip-feedback card reads: whether to ask, and how many slips the
/// person moved to another wallet.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SlipFeedbackPrompt {
    pub show: bool,
    pub count: u32,
}

fn setting_value(conn: &Connection, key: &str) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT value FROM app_settings WHERE key = ?1",
        params![key],
        |r| r.get(0),
    )
    .optional()
    .map_err(|e| format!("read setting {key}: {e}"))
}

fn save_setting(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| format!("save setting {key}: {e}"))?;
    Ok(())
}

/// Whether Home asks about sharing the slips a person moved to another wallet.
///
/// The card only ever asks about a correction made before this launch, so a
/// change made a moment ago is never turned into a question in the same session.
/// `count` is how many corrections would make the card show: all of them made
/// before this launch, or only those newer than a dismissal once the card was
/// dismissed.
pub fn slip_feedback_prompt(
    conn: &Connection,
    started_at: &str,
) -> Result<SlipFeedbackPrompt, String> {
    let dismissed = setting_value(conn, "slip_feedback_dismissed_at")?;
    let count: i64 = match dismissed.as_deref() {
        Some(dismissed) => conn
            .query_row(
                "SELECT COUNT(*) FROM slip_corrections
                 WHERE corrected_at > ?1 AND corrected_at < ?2",
                params![dismissed, started_at],
                |r| r.get(0),
            )
            .map_err(|e| format!("count slip corrections after dismiss: {e}"))?,
        None => conn
            .query_row(
                "SELECT COUNT(*) FROM slip_corrections WHERE corrected_at < ?1",
                params![started_at],
                |r| r.get(0),
            )
            .map_err(|e| format!("count earlier slip corrections: {e}"))?,
    };
    let count = count.max(0) as u32;
    let show = count > 0 && setting_value(conn, "slip_feedback_consent_at")?.is_none();
    Ok(SlipFeedbackPrompt { show, count })
}

/// Stores the person's answer to the slip-feedback card. It sends nothing: the
/// consent row and the `slip_corrections` rows are the record a later service reads.
// TODO(slip-feedback-service): a later service sends the corrected slips anonymously, reading
// `slip_feedback_consent_at` here and the `slip_corrections` rows it was asked about.
pub fn slip_feedback_answer(conn: &Connection, choice: &str) -> Result<(), String> {
    let key = match choice {
        "send" => "slip_feedback_consent_at",
        "dismiss" => "slip_feedback_dismissed_at",
        _ => return Err("unknown_slip_feedback_choice".to_string()),
    };
    save_setting(conn, key, &utc_now())
}

/// The timestamps the slip-feedback card compares. All of them are UTC with a
/// fixed millisecond width, so string order is time order.
fn utc_now() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

pub fn list_known_media_ids(conn: &Connection) -> Result<Vec<String>, String> {
    let mut ids = Vec::new();
    let mut slips = conn
        .prepare(
            "SELECT media_store_id FROM slips
             WHERE media_store_id IS NOT NULL AND media_store_id != ''",
        )
        .map_err(|e| format!("prepare known slips: {e}"))?;
    let slip_rows = slips
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| format!("query known slips: {e}"))?;
    for row in slip_rows {
        ids.push(row.map_err(|e| e.to_string())?);
    }
    let mut seen = conn
        .prepare("SELECT media_store_id FROM scanned_media")
        .map_err(|e| format!("prepare scanned media: {e}"))?;
    let seen_rows = seen
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| format!("query scanned media: {e}"))?;
    for row in seen_rows {
        ids.push(row.map_err(|e| e.to_string())?);
    }
    ids.sort();
    ids.dedup();
    Ok(ids)
}

pub fn list_scanned_months(conn: &Connection) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare("SELECT year_month FROM scanned_months ORDER BY year_month DESC")
        .map_err(|e| format!("prepare scanned months: {e}"))?;
    let rows = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| format!("query scanned months: {e}"))?;
    let mut months = Vec::new();
    for row in rows {
        months.push(row.map_err(|e| e.to_string())?);
    }
    Ok(months)
}

pub fn remember_scanned_months(conn: &Connection, months: &[String]) -> Result<(), String> {
    for month in months {
        let month = month.trim();
        if month.len() != 7 || !month.as_bytes().get(4).is_some_and(|b| *b == b'-') {
            continue;
        }
        conn.execute(
            "INSERT OR IGNORE INTO scanned_months (year_month) VALUES (?1)",
            params![month],
        )
        .map_err(|e| format!("remember scanned month: {e}"))?;
    }
    Ok(())
}

pub fn remember_scanned_media(conn: &Connection, ids: &[String]) -> Result<(), String> {
    let now = Local::now().to_rfc3339();
    for id in ids {
        let id = id.trim();
        if id.is_empty() {
            continue;
        }
        conn.execute(
            "INSERT OR IGNORE INTO scanned_media (media_store_id, scanned_at) VALUES (?1, ?2)",
            params![id, now],
        )
        .map_err(|e| format!("remember scanned media: {e}"))?;
    }
    Ok(())
}

pub fn normalize_payee(raw: &str) -> String {
    raw.trim()
        .to_lowercase()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn guess_category_for_payee(conn: &Connection, payee_raw: &str) -> Option<String> {
    let norm = normalize_payee(payee_raw);
    if norm.is_empty() {
        return None;
    }
    // Exact match first
    if let Ok(Some(cat)) = conn
        .query_row(
            "SELECT category_id FROM payee_rules WHERE pattern = ?1 ORDER BY hit_count DESC LIMIT 1",
            params![norm],
            |r| r.get::<_, String>(0),
        )
        .optional()
    {
        return Some(cat);
    }
    // Substring match against rules
    if let Ok(mut stmt) =
        conn.prepare("SELECT pattern, category_id FROM payee_rules ORDER BY hit_count DESC, length(pattern) DESC")
        && let Ok(rows) = stmt.query_map([], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        }) {
            for row in rows.flatten() {
                if !row.0.is_empty() && norm.contains(&row.0) {
                    return Some(row.1);
                }
            }
        }
    None
}

pub fn learn_payee_category(conn: &Connection, payee_raw: &str, category_id: &str) {
    let norm = normalize_payee(payee_raw);
    if norm.len() < 2 {
        return;
    }
    let id = Uuid::now_v7().to_string();
    let _ = conn.execute(
        "INSERT INTO payee_rules (id, pattern, category_id, hit_count)
         VALUES (?1, ?2, ?3, 1)
         ON CONFLICT(pattern) DO UPDATE SET category_id = excluded.category_id, hit_count = hit_count + 1",
        params![id, norm, category_id],
    );
}

/// Files one spending record under an active spending category and nothing else.
///
/// "Use it" on a guess must not make an unreviewed slip look verified: `parse_status`,
/// `is_reviewed`, the amount, tags and the slip row stay exactly as they were. The choice is
/// recorded as `category_confirmed`, so it trains the next guess. A record that already has a
/// category is refused rather than overwritten: the call only ever fills an empty one. Like
/// `save_record`, a non-empty payee teaches the payee rule so the next record arrives
/// already categorized, and the activity counter marks the day categorized.
pub fn set_record_category(
    conn: &Connection,
    record_id: &str,
    category_id: &str,
) -> Result<(), String> {
    let (kind, existing_category): (String, Option<String>) = conn
        .query_row(
            "SELECT kind, category_id FROM records WHERE id = ?1",
            params![record_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(|e| format!("read record for category: {e}"))?
        .ok_or_else(|| "record not found".to_string())?;
    if kind != "spending" {
        return Err("only spending records can be categorized".to_string());
    }
    if existing_category.is_some() {
        return Err("record already categorized".to_string());
    }
    let category_is_active: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM categories
                            WHERE id = ?1 AND kind = 'spending' AND archived = 0)",
            params![category_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("check category: {e}"))?;
    if !category_is_active {
        return Err("category is not an active spending category".to_string());
    }
    let now = Local::now().to_rfc3339();
    conn.execute(
        "UPDATE records SET category_id = ?2, category_confirmed = 1, updated_at = ?3
         WHERE id = ?1",
        params![record_id, category_id, now],
    )
    .map_err(|e| format!("set record category: {e}"))?;
    let payee: Option<String> = conn
        .query_row(
            "SELECT payee_raw FROM records WHERE id = ?1",
            params![record_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("read payee for category: {e}"))?;
    if let Some(payee) = payee.as_deref().filter(|payee| !payee.trim().is_empty()) {
        learn_payee_category(conn, payee, category_id);
    }
    record_activity_categorized(conn);
    Ok(())
}

pub fn record_activity_categorized(conn: &Connection) {
    let today = Local::now().format("%Y-%m-%d").to_string();
    let _ = conn.execute(
        "INSERT INTO activity_log (local_date, slips_synced, records_categorized)
         VALUES (?1, 0, 1)
         ON CONFLICT(local_date) DO UPDATE SET records_categorized = records_categorized + 1",
        params![today],
    );
}

pub fn record_activity_synced(conn: &Connection, count: i32) {
    let today = Local::now().format("%Y-%m-%d").to_string();
    let _ = conn.execute(
        "INSERT INTO activity_log (local_date, slips_synced, records_categorized)
         VALUES (?1, ?2, 0)
         ON CONFLICT(local_date) DO UPDATE SET slips_synced = slips_synced + ?2",
        params![today, count.max(1)],
    );
}

pub fn compute_streaks(conn: &Connection) -> (i32, i32, i32) {
    let today = Local::now().date_naive();
    let mut sync_streak = 0;
    let mut cat_streak = 0;

    for i in 0..365 {
        let d = (today - Duration::days(i)).format("%Y-%m-%d").to_string();
        let row: Option<(i32, i32)> = conn
            .query_row(
                "SELECT slips_synced, records_categorized FROM activity_log WHERE local_date = ?1",
                params![d],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .unwrap_or(None);
        match row {
            Some((s, _)) if s > 0 => sync_streak += 1,
            _ if i == 0 => {} // today may not have synced yet
            _ => break,
        }
    }

    for i in 0..365 {
        let d = (today - Duration::days(i)).format("%Y-%m-%d").to_string();
        let row: Option<(i32, i32)> = conn
            .query_row(
                "SELECT slips_synced, records_categorized FROM activity_log WHERE local_date = ?1",
                params![d],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .unwrap_or(None);
        match row {
            Some((_, c)) if c > 0 => cat_streak += 1,
            _ if i == 0 => {}
            _ => break,
        }
    }

    let best = sync_streak.max(cat_streak);
    let stored_best: i32 = conn
        .query_row(
            "SELECT value FROM app_settings WHERE key = 'best_streak'",
            [],
            |r| r.get::<_, String>(0),
        )
        .optional()
        .ok()
        .flatten()
        .and_then(|s| s.parse().ok())
        .unwrap_or(0);

    let final_best = best.max(stored_best);
    if final_best > stored_best {
        let _ = conn.execute(
            "INSERT INTO app_settings (key, value) VALUES ('best_streak', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![final_best.to_string()],
        );
    }
    (sync_streak, cat_streak, final_best)
}

pub fn list_accounts(conn: &Connection) -> Result<Vec<Account>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, name_en, name_th, kind, bank_code, color, uses_shared_album, enabled
             FROM accounts ORDER BY CASE kind WHEN 'cash' THEN 2 ELSE 1 END, name_en ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(Account {
                id: r.get(0)?,
                name_en: r.get(1)?,
                name_th: r.get(2)?,
                kind: r.get(3)?,
                bank_code: r.get(4)?,
                color: r.get(5)?,
                uses_shared_album: r.get::<_, i32>(6)? != 0,
                enabled: r.get::<_, i32>(7)? != 0,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

pub fn list_categories(conn: &Connection) -> Result<Vec<Category>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, name_en, name_th, kind, icon, color, is_system, sort_order, archived
             FROM categories WHERE archived = 0 ORDER BY kind, sort_order, name_en",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(Category {
                id: r.get(0)?,
                name_en: r.get(1)?,
                name_th: r.get(2)?,
                kind: r.get(3)?,
                icon: r.get(4)?,
                color: r.get(5)?,
                is_system: r.get::<_, i32>(6)? != 0,
                sort_order: r.get(7)?,
                archived: r.get::<_, i32>(8)? != 0,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

pub fn list_tags(conn: &Connection) -> Result<Vec<Tag>, String> {
    let mut stmt = conn
        .prepare("SELECT id, name, color, disabled, sort_order FROM tags ORDER BY disabled, sort_order, name")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(Tag {
                id: r.get(0)?,
                name: r.get(1)?,
                color: r.get(2)?,
                disabled: r.get::<_, i32>(3)? != 0,
                sort_order: r.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

pub fn fetch_tags_for_record(conn: &Connection, record_id: &str) -> Vec<String> {
    let Ok(mut stmt) = conn.prepare("SELECT tag_id FROM record_tags WHERE record_id = ?1") else {
        return Vec::new();
    };
    stmt.query_map(params![record_id], |r| r.get::<_, String>(0))
        .map(|it| it.flatten().collect())
        .unwrap_or_default()
}

/// A pocket id must name a pocket of its own account, archived or not.
pub(crate) fn ensure_pocket_belongs(
    conn: &Connection,
    pocket_id: &str,
    account_id: Option<&str>,
) -> Result<(), String> {
    let owner: Option<String> = conn
        .query_row(
            "SELECT account_id FROM pockets WHERE id = ?1",
            params![pocket_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("check pocket: {e}"))?;
    match (owner, account_id) {
        (Some(owner), Some(account)) if owner == account => Ok(()),
        _ => Err("unknown_pocket".to_string()),
    }
}

/// Records that a person moved a slip record from the wallet the parser detected
/// to another one, or clears it when they move it back. A slip written before the
/// parser kept `detected_bank` never produces a correction. Income is not a
/// mistake: the money arrived in the person's wallet, so the sender's bank is
/// expected to differ, and any earlier correction for it is cleared.
fn record_slip_correction(
    conn: &Connection,
    record_id: &str,
    account_id: Option<&str>,
    kind: &str,
    corrected_at: &str,
) -> Result<(), String> {
    if kind == "income" {
        conn.execute(
            "DELETE FROM slip_corrections WHERE record_id = ?1",
            params![record_id],
        )
        .map_err(|e| format!("clear slip correction: {e}"))?;
        return Ok(());
    }
    let detected: Option<String> = conn
        .query_row(
            "SELECT detected_bank FROM slips
             WHERE record_id = ?1 AND detected_bank IS NOT NULL
             ORDER BY parsed_at LIMIT 1",
            params![record_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("read detected bank: {e}"))?;
    let (Some(detected), Some(account_id)) = (detected, account_id) else {
        return Ok(());
    };
    if account_id == detected {
        conn.execute(
            "DELETE FROM slip_corrections WHERE record_id = ?1",
            params![record_id],
        )
        .map_err(|e| format!("clear slip correction: {e}"))?;
        return Ok(());
    }
    conn.execute(
        "INSERT INTO slip_corrections (record_id, detected_bank, corrected_to, corrected_at)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(record_id) DO UPDATE SET
             corrected_to = excluded.corrected_to,
             corrected_at = excluded.corrected_at
         WHERE slip_corrections.corrected_to != excluded.corrected_to",
        params![record_id, detected, account_id, corrected_at],
    )
    .map_err(|e| format!("record slip correction: {e}"))?;
    Ok(())
}

pub fn upsert_record(conn: &Connection, input: &RecordInput) -> Result<RecordItem, String> {
    // A direct save runs in its own transaction so the record and its debts are written
    // together. A caller that already opened one (reconcile, pay_back) keeps its own.
    if conn.is_autocommit() {
        let tx = conn
            .unchecked_transaction()
            .map_err(|e| format!("begin save record: {e}"))?;
        let record = upsert_record_inner(&tx, input)?;
        tx.commit().map_err(|e| format!("commit save record: {e}"))?;
        Ok(record)
    } else {
        upsert_record_inner(conn, input)
    }
}

/// The record sheet's save (ADR 0020 section 6). A save that makes a record a transfer into a
/// card it was not before, from a wallet, replaces the card's unreviewed placeholder for that
/// amount, unless the record is dated after today. `upsert_record` never does, because every
/// engine write saves through it.
pub fn save_typed_record(conn: &Connection, input: &RecordInput) -> Result<RecordItem, String> {
    if !conn.is_autocommit() {
        return save_typed_record_inner(conn, input);
    }
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin save record: {e}"))?;
    let record = save_typed_record_inner(&tx, input)?;
    tx.commit().map_err(|e| format!("commit save record: {e}"))?;
    Ok(record)
}

fn save_typed_record_inner(conn: &Connection, input: &RecordInput) -> Result<RecordItem, String> {
    save_record_row(conn, input)
}

fn save_record_row(conn: &Connection, input: &RecordInput) -> Result<RecordItem, String> {
    let card = input.to_account_id.as_deref().filter(|s| !s.is_empty());
    let from = input.account_id.as_deref().filter(|s| !s.is_empty());
    let date = NaiveDate::parse_from_str(&input.local_date, "%Y-%m-%d").ok();
    let previous: Option<(String, Option<String>)> = match input.id.as_deref().filter(|s| !s.is_empty()) {
        Some(id) => conn
            .query_row(
                "SELECT kind, to_account_id FROM records WHERE id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|e| format!("read previous record: {e}"))?,
        None => None,
    };
    let entering_card = input.kind == "transfer"
        && previous
            .as_ref()
            .is_none_or(|(kind, to)| kind.as_str() != "transfer" || to.as_deref() != card);
    let today = Local::now().date_naive();

    let mut replace = None;
    if let (Some(card), Some(_), Some(date)) = (card, from, date)
        && entering_card
        && date <= today
        && crate::cards::is_card_account(conn, card)?
    {
        replace = Some((card, date));
    }
    match replace {
        Some((card, date)) => {
            let after = (date - Duration::days(6)).format("%Y-%m-%d").to_string();
            let through = (date + Duration::days(5)).format("%Y-%m-%d").to_string();
            let (record, _) = crate::cards::replace_placeholder(
                conn,
                card,
                input.amount_satang,
                &after,
                &through,
                |record: &RecordItem| record.id.clone(),
                || upsert_record_inner(conn, input),
            )?;
            Ok(record)
        }
        None => upsert_record_inner(conn, input),
    }
}

fn upsert_record_inner(conn: &Connection, input: &RecordInput) -> Result<RecordItem, String> {
    let now = Local::now().to_rfc3339();
    let id = input
        .id
        .clone()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| Uuid::now_v7().to_string());
    let payee_norm = input.payee_raw.as_deref().map(normalize_payee);

    let pocket_id = input.pocket_id.as_deref().filter(|s| !s.is_empty());
    let is_transfer = input.kind == "transfer";
    let from_account = input.account_id.as_deref().filter(|s| !s.is_empty());

    // A buy is a transfer into a holding (ADR 0017). The backend owns its target side, so the
    // holding's Wallet is the target and no pocket is, whatever the client sent.
    let to_holding_id = input.to_holding_id.as_deref().filter(|s| !s.is_empty());
    let buy = if let Some(holding_id) = to_holding_id {
        if !is_transfer {
            return Err("buy_kind_invalid".to_string());
        }
        let holding_account: Option<String> = conn
            .query_row(
                "SELECT account_id FROM holdings WHERE id = ?1",
                params![holding_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| format!("check holding: {e}"))?;
        let Some(holding_account) = holding_account else {
            return Err("unknown_holding".to_string());
        };
        // The units change with every buy, so a buy cannot repeat on a schedule.
        if input
            .recurring_frequency
            .as_deref()
            .is_some_and(|frequency| !frequency.is_empty() && frequency != "none")
        {
            return Err("buy_not_recurring".to_string());
        }
        let units = crate::holdings::parse_units(input.units.as_deref().unwrap_or(""))?;
        // A buy buys something: 0 units is not a buy.
        if units == "0" {
            return Err("units_invalid".to_string());
        }
        Some((holding_account, units))
    } else {
        None
    };
    let mut to_account_id = input.to_account_id.as_deref().filter(|s| !s.is_empty());
    let mut to_pocket_id = input.to_pocket_id.as_deref().filter(|s| !s.is_empty());
    if let Some(pocket) = pocket_id {
        ensure_pocket_belongs(conn, pocket, input.account_id.as_deref())?;
    }
    if let Some((holding_account, _)) = &buy {
        // A buy from the cash slot of the holding's own Wallet is not a transfer to the same
        // slot: the money became the holding, so `transfer_same_slot` must not refuse it.
        to_account_id = Some(holding_account.as_str());
        to_pocket_id = None;
    } else {
        if let Some(pocket) = to_pocket_id {
            ensure_pocket_belongs(conn, pocket, to_account_id)?;
        }
        if is_transfer
            && from_account.is_some()
            && from_account == to_account_id
            && pocket_id == to_pocket_id
        {
            return Err("transfer_same_slot".to_string());
        }
        // Only a transfer moves between two slots. Spending and income drop any target side.
        if !is_transfer {
            to_account_id = None;
            to_pocket_id = None;
        }
    }
    // Units are stored only with a target holding; anything else is NULL.
    let units = buy.as_ref().map(|(_, units)| units.clone());
    let counts_as_income = if input.kind == "income" {
        input.counts_as_income
    } else {
        true
    };
    // The hand mark is a spending rule only (ADR 0019).
    let out_of_budget = input.kind == "spending" && input.out_of_budget;

    // The legs the record will have after this save, checked before anything is written. A
    // save without `legs` keeps the record's own legs, so every writer is checked (ADR 0022 7).
    let legs = match input.legs.as_deref() {
        Some(list) => crate::legs::normalise_legs(list)?,
        None => match input.id.as_deref().filter(|s| !s.is_empty()) {
            Some(existing) => crate::legs::legs_of(conn, existing)?,
            None => Vec::new(),
        },
    };
    let (has_debts, has_payback) = crate::legs::debts_and_payback_after(conn, input)?;
    let is_check_adjustment = match input.id.as_deref().filter(|s| !s.is_empty()) {
        Some(existing) => conn
            .query_row(
                "SELECT adjusts_since IS NOT NULL FROM records WHERE id = ?1",
                params![existing],
                |r| r.get::<_, bool>(0),
            )
            .optional()
            .map_err(|e| format!("read check adjustment: {e}"))?
            .unwrap_or(false),
        None => false,
    };
    let check = crate::legs::LegCheck {
        kind: input.kind.clone(),
        amount_satang: input.amount_satang,
        category_id: input.category_id.clone(),
        counts_as_income,
        has_debts,
        has_payback,
        to_holding_id: to_holding_id.map(str::to_string),
        is_check_adjustment,
    };
    crate::legs::validate_legs(conn, &check, &legs)?;

    // Optional recurring rule creation
    let mut recurring_rule_id: Option<String> = None;
    if let Some(freq) = input.recurring_frequency.as_deref().filter(|f| !f.is_empty() && *f != "none") {
        let rule_id = Uuid::now_v7().to_string();
        let base_date = NaiveDate::parse_from_str(&input.local_date, "%Y-%m-%d")
            .unwrap_or_else(|_| Local::now().date_naive());
        let next_date = next_occurrence(base_date, freq, Some(base_date.day() as i32));
        let tag_ids = serde_json::to_string(&input.tag_ids).map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO recurring_rules (id, kind, amount_satang, category_id, account_id, note, payee_raw, tag_ids, frequency, day_of_month, next_run_date, active, pocket_id, to_account_id, to_pocket_id, counts_as_income)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 1, ?12, ?13, ?14, ?15)",
            params![
                rule_id,
                input.kind,
                input.amount_satang,
                input.category_id,
                input.account_id,
                input.note,
                input.payee_raw,
                tag_ids,
                freq,
                base_date.day() as i32,
                next_date.format("%Y-%m-%d").to_string(),
                pocket_id,
                to_account_id,
                to_pocket_id,
                if counts_as_income { 1 } else { 0 }
            ],
        )
        .map_err(|e| format!("insert recurring rule: {e}"))?;
        recurring_rule_id = Some(rule_id);
    }

    let exists: bool = conn
        .query_row("SELECT 1 FROM records WHERE id = ?1", params![id], |_| Ok(true))
        .optional()
        .map_err(|e| e.to_string())?
        .unwrap_or(false);
    // The destination as it stood before this save: only a real change teaches the digits'
    // wallet (ADR 0018). Editing a note or an amount leaves the learned row alone.
    let previous_destination: Option<(Option<String>, Option<String>)> = conn
        .query_row(
            "SELECT to_account_id, to_pocket_id FROM records WHERE id = ?1",
            params![id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|e| format!("read previous destination: {e}"))?;

    let category_confirmed = input.category_id.is_some();
    if exists {
        conn.execute(
            "UPDATE records
             SET kind = ?2, amount_satang = ?3, local_date = ?4, local_time = ?5,
                 account_id = ?6, category_id = ?7, payee_raw = ?8, payee_normalized = ?9,
                 note = ?10, parse_status = 'ok', is_reviewed = 1, updated_at = ?11,
                 pocket_id = ?12, to_account_id = ?13, to_pocket_id = ?14, counts_as_income = ?15,
                 category_confirmed = ?16, to_holding_id = ?17, units = ?18, out_of_budget = ?19
             WHERE id = ?1",
            params![
                id,
                input.kind,
                input.amount_satang,
                input.local_date,
                input.local_time,
                input.account_id,
                input.category_id,
                input.payee_raw,
                payee_norm,
                input.note,
                now,
                pocket_id,
                to_account_id,
                to_pocket_id,
                if counts_as_income { 1 } else { 0 },
                if category_confirmed { 1 } else { 0 },
                to_holding_id,
                units,
                if out_of_budget { 1 } else { 0 }
            ],
        )
        .map_err(|e| format!("update record: {e}"))?;
        // A slip moved from the detected wallet to another one is the signal the
        // slip-feedback card asks about; moving it back takes the signal away.
        record_slip_correction(
            conn,
            &id,
            input.account_id.as_deref().filter(|s| !s.is_empty()),
            &input.kind,
            &utc_now(),
        )?;
    } else {
        conn.execute(
            "INSERT INTO records (
                id, kind, amount_satang, currency, local_date, local_time,
                account_id, category_id, payee_raw, payee_normalized, note,
                source, parse_status, is_reviewed, recurring_rule_id, created_at, updated_at,
                pocket_id, to_account_id, to_pocket_id, counts_as_income, category_confirmed,
                to_holding_id, units, out_of_budget
             ) VALUES (?1, ?2, ?3, 'THB', ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'manual', 'ok', 1, ?11, ?12, ?12,
                       ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)",
            params![
                id,
                input.kind,
                input.amount_satang,
                input.local_date,
                input.local_time,
                input.account_id,
                input.category_id,
                input.payee_raw,
                payee_norm,
                input.note,
                recurring_rule_id,
                now,
                pocket_id,
                to_account_id,
                to_pocket_id,
                if counts_as_income { 1 } else { 0 },
                if category_confirmed { 1 } else { 0 },
                to_holding_id,
                units,
                if out_of_budget { 1 } else { 0 }
            ],
        )
        .map_err(|e| format!("insert record: {e}"))?;
    }

    // A hand-picked destination teaches the wallet the slip's receiver digits belong to
    // (ADR 0018). The person's choice updates the learned row, and a later slip then lands
    // in the same wallet or pocket. Only a save that actually changed the destination
    // teaches: a note or amount edit repeats the same target and says nothing new.
    let destination_changed = previous_destination.is_none_or(|(account, pocket)| {
        account.as_deref() != to_account_id || pocket.as_deref() != to_pocket_id
    });
    if is_transfer && buy.is_none() && destination_changed {
        let receiver_last4: Option<String> = conn
            .query_row(
                "SELECT receiver_acct_last4 FROM records WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| format!("read slip receiver digits: {e}"))?
            .flatten();
        if let (Some(destination), Some(last4)) = (to_account_id, receiver_last4) {
            crate::wallet::teach_own_account(
                conn,
                destination,
                &last4,
                to_pocket_id,
                &now,
            )?;
        }
    }

    // Sync tags. Only the tags that left are deleted and only the new ones inserted, so a save that
    // keeps its tags writes nothing to the record's `_tags` field (ADR 0023).
    let current_tags: Vec<String> = {
        let mut stmt = conn
            .prepare("SELECT tag_id FROM record_tags WHERE record_id = ?1")
            .map_err(|e| e.to_string())?;
        let tags = stmt
            .query_map(params![id], |r| r.get(0))
            .map_err(|e| e.to_string())?
            .collect::<Result<_, _>>()
            .map_err(|e| e.to_string())?;
        tags
    };
    for tag_id in current_tags.iter().filter(|tag| !input.tag_ids.contains(tag)) {
        conn.execute(
            "DELETE FROM record_tags WHERE record_id = ?1 AND tag_id = ?2",
            params![id, tag_id],
        )
        .map_err(|e| e.to_string())?;
    }
    for tag_id in &input.tag_ids {
        let _ = conn.execute(
            "INSERT OR IGNORE INTO record_tags (record_id, tag_id) VALUES (?1, ?2)",
            params![id, tag_id],
        );
    }

    // Learn payee -> category mapping for auto-categorization. Only spending is
    // auto-categorized, and payee rules are unique per pattern, so learning from income
    // would overwrite the payee's spending rule with a rule that is never applied.
    if input.kind == "spending"
        && let (Some(payee), Some(cat)) =
            (input.payee_raw.as_deref(), input.category_id.as_deref())
        {
            learn_payee_category(conn, payee, cat);
        }
    if input.category_id.is_some() {
        record_activity_categorized(conn);
    }

    // Debts and their paybacks belong to the same write as the record they change.
    crate::debts::apply_debts(conn, &id, input)?;
    crate::debts::apply_payback(conn, &id, input)?;

    if input.legs.is_some() {
        crate::legs::replace_legs(conn, &id, &legs)?;
        if input.category_id.as_deref() == Some(crate::legs::SALARY_CATEGORY) {
            // A Salary category deleted before it could not be (ADR 0022) comes back with the next
            // record filed under it, a payslip with no deductions included.
            conn.execute(
                "UPDATE categories SET archived = 0 WHERE id = ?1 AND archived = 1",
                params![crate::legs::SALARY_CATEGORY],
            )
            .map_err(|e| format!("restore the Salary category: {e}"))?;
        }
    }

    get_record_by_id(conn, &id)?.ok_or_else(|| "record disappeared after upsert".to_string())
}

pub fn get_record_by_id(conn: &Connection, id: &str) -> Result<Option<RecordItem>, String> {
    let row = conn
        .query_row(
            "SELECT r.id, r.kind, r.amount_satang, r.currency, r.local_date, r.local_time,
                    r.account_id, r.category_id, r.payee_raw, r.note, r.source, r.parse_status,
                    r.is_reviewed, r.recurring_rule_id, s.trans_ref, s.qr_raw, s.ocr_text, s.image_path, r.created_at,
                    r.pocket_id, r.to_account_id, r.to_pocket_id, r.counts_as_income,
                    r.category_confirmed, r.to_holding_id, r.units, r.out_of_budget,
                    r.sender_acct_last4, r.receiver_acct_last4
             FROM records r
             LEFT JOIN slips s ON s.record_id = r.id
             WHERE r.id = ?1",
            params![id],
            |r| {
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
            },
        )
        .optional()
        .map_err(|e| e.to_string())?;

    match row {
        None => Ok(None),
        Some(mut rec) => {
            rec.tag_ids = fetch_tags_for_record(conn, &rec.id);
            let mut items = vec![rec];
            crate::debts::attach(conn, &mut items)?;
            crate::legs::attach(conn, &mut items)?;
            Ok(items.pop())
        }
    }
}

/// The occurrence after `date` for a rule with this frequency. Monthly and
/// yearly rules land on `anchor_day`, the rule's day of month, or on the last
/// day of a shorter month: a rule on the 31st posts on Feb 28, then on Mar 31.
pub fn next_occurrence(date: NaiveDate, frequency: &str, anchor_day: Option<i32>) -> NaiveDate {
    let (year, month) = match frequency {
        "weekly" => return date + Duration::days(7),
        "biweekly" => return date + Duration::days(14),
        "yearly" => (date.year() + 1, date.month()),
        _ if date.month() == 12 => (date.year() + 1, 1),
        _ => (date.year(), date.month() + 1),
    };
    let day = anchor_day.map_or(date.day(), |d| d.clamp(1, 31) as u32);
    (1..=day)
        .rev()
        .find_map(|d| NaiveDate::from_ymd_opt(year, month, d))
        .unwrap_or(NaiveDate::MAX)
}

/// How far back recurring catch-up reaches. Missed occurrences older than this (usually
/// a mistyped start date) are skipped, not posted.
pub const RECURRING_CATCH_UP_DAYS: i64 = 366;
/// Safety cap on the occurrences walked for one rule in one call.
const MAX_OCCURRENCE_STEPS: usize = 200_000;

/// The first occurrence on or after `from`, walking forward from `due`. Returns `None`
/// when the walk can't get there (corrupt rule data), so callers never loop forever.
pub fn first_occurrence_on_or_after(
    mut due: NaiveDate,
    from: NaiveDate,
    frequency: &str,
    anchor_day: Option<i32>,
) -> Option<NaiveDate> {
    let mut steps = 0;
    while due < from {
        let next = next_occurrence(due, frequency, anchor_day);
        steps += 1;
        if next <= due || steps > MAX_OCCURRENCE_STEPS {
            return None;
        }
        due = next;
    }
    Some(due)
}

struct DueRule {
    id: String,
    kind: String,
    amount_satang: i64,
    category_id: Option<String>,
    account_id: Option<String>,
    note: Option<String>,
    payee_raw: Option<String>,
    tag_ids: String,
    frequency: String,
    day_of_month: Option<i32>,
    next_run_date: String,
    pocket_id: Option<String>,
    to_account_id: Option<String>,
    to_pocket_id: Option<String>,
    counts_as_income: bool,
}

/// A UUIDv8 made from the first 16 bytes of the SHA-256 of `label`, then of each part, every piece
/// joined to the one before by a NUL byte. Every install gives the same id for the same label and
/// parts, so two phones that write the same row write one row (ADR 0023).
pub(crate) fn stable_uuid_v8(label: &str, parts: &[&str]) -> String {
    let mut text = label.to_string();
    for part in parts {
        text.push('\0');
        text.push_str(part);
    }
    let digest = Sha256::digest(text.as_bytes());
    let mut bytes = [0_u8; 16];
    bytes.copy_from_slice(&digest[..16]);
    uuid::Builder::from_custom_bytes(bytes).into_uuid().to_string()
}

/// The id of a recurring posting, a UUIDv8 made from its rule and due date. Every install gives
/// the same id for the same rule and day, so two phones that post the same due rent write one
/// record (ADR 0023). The first 16 bytes of its SHA-256 are the id's bytes.
pub fn recurring_posting_id(rule_id: &str, due: NaiveDate) -> String {
    let date = due.format("%Y-%m-%d").to_string();
    stable_uuid_v8("openjot.recurring-posting", &[rule_id, date.as_str()])
}

/// The start of `day` in the phone's local offset, in the form the app stamps times with (`2026-12-09T00:00:00+07:00`).
/// `None` when the local clock has no midnight that day.
fn local_day_start(day: NaiveDate) -> Option<String> {
    day.and_hms_opt(0, 0, 0)?
        .and_local_timezone(Local)
        .earliest()
        .map(|start| start.to_rfc3339())
}

/// A posting exists when its record is live, or when this phone deleted it: a posting the person
/// deleted is never posted again here (ADR 0023).
fn posting_exists(conn: &Connection, id: &str) -> Result<bool, String> {
    conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM records WHERE id = ?1)
            OR EXISTS (SELECT 1 FROM sync_rows WHERE tbl = 'records' AND row_id = ?1 AND deleted = 1)",
        params![id],
        |r| r.get(0),
    )
    .map_err(|e| format!("check recurring posting: {e}"))
}

/// Posts a record for every occurrence of an active recurring rule dated on or
/// before `today`, catching up on missed runs, and moves each rule's
/// `next_run_date` past `today`. Each posting's `created_at` is its due day's
/// start (`local_day_start`), so the same rule on two phones stamps one value
/// and a balance check made that day already includes it (ADR 0009).
/// Everything happens in one transaction, so a second call posts nothing new.
/// Returns the number of records posted.
pub fn post_due_recurring(conn: &Connection, today: NaiveDate) -> Result<usize, String> {
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin recurring posting: {e}"))?;
    let rules: Vec<DueRule> = {
        let mut stmt = tx
            .prepare(
                "SELECT id, kind, amount_satang, category_id, account_id, note, payee_raw, tag_ids,
                        frequency, day_of_month, next_run_date, pocket_id, to_account_id,
                        to_pocket_id, counts_as_income
                 FROM recurring_rules WHERE active = 1 AND next_run_date <= ?1",
            )
            .map_err(|e| e.to_string())?;
        stmt.query_map(params![today.format("%Y-%m-%d").to_string()], |r| {
            Ok(DueRule {
                id: r.get(0)?,
                kind: r.get(1)?,
                amount_satang: r.get(2)?,
                category_id: r.get(3)?,
                account_id: r.get(4)?,
                note: r.get(5)?,
                payee_raw: r.get(6)?,
                tag_ids: r.get(7)?,
                frequency: r.get(8)?,
                day_of_month: r.get(9)?,
                next_run_date: r.get(10)?,
                pocket_id: r.get(11)?,
                to_account_id: r.get(12)?,
                to_pocket_id: r.get(13)?,
                counts_as_income: r.get::<_, i32>(14)? != 0,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<_, _>>()
        .map_err(|e| e.to_string())?
    };

    let now = Local::now().to_rfc3339();
    let horizon = today - Duration::days(RECURRING_CATCH_UP_DAYS);
    let mut posted = 0;
    for rule in rules {
        let Ok(next_run) = NaiveDate::parse_from_str(&rule.next_run_date, "%Y-%m-%d") else {
            continue;
        };
        let Some(mut due) =
            first_occurrence_on_or_after(next_run, horizon, &rule.frequency, rule.day_of_month)
        else {
            continue;
        };
        let tag_ids: Vec<String> = serde_json::from_str(&rule.tag_ids).unwrap_or_default();
        let payee_norm = rule.payee_raw.as_deref().map(normalize_payee);
        // A transfer from a wallet into a card replaces the card's unreviewed placeholder
        // (ADR 0020 section 6), so the automatic payment is not credited twice.
        let into_card = match rule.to_account_id.as_deref() {
            Some(to) if rule.kind == "transfer" && rule.account_id.is_some() => {
                crate::cards::is_card_account(&tx, to)?
            }
            _ => false,
        };
        while due <= today {
            let id = recurring_posting_id(&rule.id, due);
            if posting_exists(&tx, &id)? {
                due = next_occurrence(due, &rule.frequency, rule.day_of_month);
                continue;
            }
            // The posting is dated its due day's start, not the time it is posted (ADR 0009): a check made that day
            // already has the rent in it. `updated_at` is the time it was posted.
            let created_at = local_day_start(due).unwrap_or_else(|| now.clone());
            let post = || -> Result<(), String> {
                tx.execute(
                    "INSERT INTO records (
                        id, kind, amount_satang, currency, local_date, local_time,
                        account_id, category_id, payee_raw, payee_normalized, note,
                        source, parse_status, is_reviewed, recurring_rule_id, created_at, updated_at,
                        pocket_id, to_account_id, to_pocket_id, counts_as_income
                     ) VALUES (?1, ?2, ?3, 'THB', ?4, NULL, ?5, ?6, ?7, ?8, ?9, 'recurring', 'ok', 1, ?10, ?11, ?16,
                               ?12, ?13, ?14, ?15)
                     ON CONFLICT(id) DO NOTHING",
                    params![
                        id,
                        rule.kind,
                        rule.amount_satang,
                        due.format("%Y-%m-%d").to_string(),
                        rule.account_id,
                        rule.category_id,
                        rule.payee_raw,
                        payee_norm,
                        rule.note,
                        rule.id,
                        created_at,
                        rule.pocket_id,
                        rule.to_account_id,
                        rule.to_pocket_id,
                        if rule.counts_as_income { 1 } else { 0 },
                        now
                    ],
                )
                .map_err(|e| format!("post recurring record: {e}"))?;
                Ok(())
            };
            match rule.to_account_id.as_deref().filter(|_| into_card) {
                Some(card_id) => {
                    let after = (due - Duration::days(6)).format("%Y-%m-%d").to_string();
                    let through = (due + Duration::days(5)).format("%Y-%m-%d").to_string();
                    crate::cards::replace_placeholder(
                        &tx,
                        card_id,
                        rule.amount_satang,
                        &after,
                        &through,
                        |_: &()| id.clone(),
                        post,
                    )?;
                }
                None => post()?,
            }
            for tag_id in &tag_ids {
                let _ = tx.execute(
                    "INSERT OR IGNORE INTO record_tags (record_id, tag_id) VALUES (?1, ?2)",
                    params![id, tag_id],
                );
            }
            set_floor(&tx, "records", &id)?;
            posted += 1;
            due = next_occurrence(due, &rule.frequency, rule.day_of_month);
        }
        tx.execute(
            "UPDATE recurring_rules SET next_run_date = ?2 WHERE id = ?1",
            params![rule.id, due.format("%Y-%m-%d").to_string()],
        )
        .map_err(|e| format!("advance recurring rule: {e}"))?;
    }
    tx.commit()
        .map_err(|e| format!("commit recurring posting: {e}"))?;
    Ok(posted)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn card_wallets_are_seeded_disabled_with_kind_card() {
        let (conn, path) = temp_db();
        for card in ALL_CARD_ISSUERS {
            let (kind, bank_code, enabled, name_en): (String, Option<String>, i64, String) = conn
                .query_row(
                    "SELECT kind, bank_code, enabled, name_en FROM accounts WHERE id = ?1",
                    params![card.id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                )
                .expect("card wallet is seeded");
            assert_eq!(kind, "card", "{}", card.id);
            assert_eq!(bank_code, None, "{}", card.id);
            assert_eq!(enabled, 0, "{}", card.id);
            assert_eq!(name_en, card.name_en, "{}", card.id);
        }
        cleanup(&path);
    }

    fn typed(
        kind: &str,
        id: Option<&str>,
        amount: i64,
        date: &str,
        from: Option<&str>,
        to: Option<&str>,
    ) -> RecordInput {
        RecordInput {
            out_of_budget: false,
            id: id.map(str::to_string),
            kind: kind.to_string(),
            amount_satang: amount,
            local_date: date.to_string(),
            local_time: None,
            account_id: from.map(str::to_string),
            category_id: None,
            payee_raw: None,
            note: None,
            tag_ids: Vec::new(),
            recurring_frequency: None,
            pocket_id: None,
            to_account_id: to.map(str::to_string),
            to_pocket_id: None,
            to_holding_id: None,
            units: None,
            counts_as_income: true,
            debts: None,
            payback: None,
            legs: None,
        }
    }

    fn count_rows(conn: &Connection, sql: &str) -> i64 {
        conn.query_row(sql, [], |r| r.get(0)).unwrap()
    }

    fn day(offset: i64) -> String {
        (Local::now() + Duration::days(offset))
            .format("%Y-%m-%d")
            .to_string()
    }

    /// An unreviewed payment placeholder for the KTC card (ADR 0020 section 6).
    fn insert_placeholder(conn: &Connection, id: &str, amount: i64, local_date: &str, reviewed: bool) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, to_account_id, source,
                                  parse_status, is_reviewed, created_at, updated_at)
             VALUES (?1, 'transfer', ?2, ?3, 'card_ktc', 'pdf_statement', 'needs_review', ?4,
                     ?3 || 'T12:00:00+07:00', ?3 || 'T12:00:00+07:00')",
            params![id, amount, local_date, reviewed as i64],
        )
        .expect("insert placeholder");
    }

    fn placeholder_count(conn: &Connection) -> i64 {
        conn.query_row(
            "SELECT COUNT(*) FROM records WHERE account_id IS NULL AND to_account_id = 'card_ktc' AND source = 'pdf_statement'",
            [],
            |r| r.get(0),
        )
        .unwrap()
    }

    #[test]
    fn saving_a_typed_bill_payment_deletes_the_unreviewed_placeholder() {
        let (conn, path) = temp_db();
        insert_placeholder(&conn, "ph", 500_000, &day(-2), false);

        save_typed_record(
            &conn,
            &typed("transfer", None, 500_000, &day(-1), Some("kbank"), Some("card_ktc")),
        )
        .expect("save bill payment");

        assert_eq!(placeholder_count(&conn), 0);
        cleanup(&path);
    }

    #[test]
    fn saving_a_typed_bill_payment_keeps_a_reviewed_placeholder() {
        let (conn, path) = temp_db();
        insert_placeholder(&conn, "ph", 500_000, &day(-2), true);

        save_typed_record(
            &conn,
            &typed("transfer", None, 500_000, &day(-1), Some("kbank"), Some("card_ktc")),
        )
        .expect("save bill payment");

        assert_eq!(placeholder_count(&conn), 1);
        cleanup(&path);
    }

    #[test]
    fn editing_a_slip_into_a_bill_payment_deletes_the_unreviewed_placeholder() {
        let (conn, path) = temp_db();
        upsert_record(
            &conn,
            &typed("spending", Some("slip"), 500_000, &day(-1), Some("kbank"), None),
        )
        .expect("save slip spending");
        insert_placeholder(&conn, "ph", 500_000, &day(-2), false);

        save_typed_record(
            &conn,
            &typed("transfer", Some("slip"), 500_000, &day(-1), Some("kbank"), Some("card_ktc")),
        )
        .expect("edit slip into a bill payment");

        assert_eq!(placeholder_count(&conn), 0);
        assert_eq!(
            get_record_by_id(&conn, "slip").unwrap().unwrap().kind,
            "transfer"
        );
        cleanup(&path);
    }

    #[test]
    fn completing_a_placeholder_deletes_no_other_placeholder() {
        let (conn, path) = temp_db();
        insert_placeholder(&conn, "ph1", 500_000, &day(-2), false);
        insert_placeholder(&conn, "ph2", 500_000, &day(-2), false);

        save_typed_record(
            &conn,
            &typed("transfer", Some("ph1"), 500_000, &day(-2), Some("kbank"), Some("card_ktc")),
        )
        .expect("complete the placeholder");

        assert_eq!(placeholder_count(&conn), 1);
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM records WHERE id = 'ph2'"),
            1
        );
        cleanup(&path);
    }

    #[test]
    fn a_bill_payment_dated_after_today_deletes_no_placeholder() {
        let (conn, path) = temp_db();
        insert_placeholder(&conn, "ph", 500_000, &day(1), false);

        save_typed_record(
            &conn,
            &typed("transfer", None, 500_000, &day(1), Some("kbank"), Some("card_ktc")),
        )
        .expect("save planned bill payment");

        assert_eq!(placeholder_count(&conn), 1);
        cleanup(&path);
    }

    #[test]
    fn upsert_record_never_deletes_a_placeholder() {
        let (conn, path) = temp_db();
        insert_placeholder(&conn, "ph", 500_000, &day(-2), false);

        upsert_record(
            &conn,
            &typed("transfer", None, 500_000, &day(-1), Some("kbank"), Some("card_ktc")),
        )
        .expect("upsert bill payment");

        assert_eq!(placeholder_count(&conn), 1);
        cleanup(&path);
    }

    #[test]
    fn a_typed_bill_payment_dated_after_the_cards_check_keeps_the_card_balance() {
        let (conn, path) = temp_db();
        conn.execute(
            "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
             VALUES (?1, 'card_ktc', NULL, -700000, '2026-01-12', '2026-01-12T10:00:00+07:00')",
            params![Uuid::new_v4().to_string()],
        )
        .unwrap();
        // Dated after the check, so it counts on the card: the card owes 2,000 before the save.
        insert_placeholder(&conn, "ph", 500_000, "2026-01-14", false);

        save_typed_record(
            &conn,
            &typed(
                "transfer",
                None,
                500_000,
                "2026-01-14",
                Some("kbank"),
                Some("card_ktc"),
            ),
        )
        .expect("save bill payment");

        assert_eq!(placeholder_count(&conn), 0);
        assert_eq!(
            crate::wallet::slot_balance(&conn, "card_ktc", None)
                .unwrap()
                .balance_satang,
            Some(-200_000)
        );
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM balance_anchors WHERE account_id = 'card_ktc' AND kept = 1"),
            0,
            "the card's balance did not move, so no anchor is written"
        );
        cleanup(&path);
    }

    fn insert_anchor(conn: &Connection, account: &str, balance: i64, local_date: &str, set_at: &str) {
        conn.execute(
            "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
             VALUES (?1, ?2, NULL, ?3, ?4, ?5)",
            params![Uuid::new_v4().to_string(), account, balance, local_date, set_at],
        )
        .expect("insert anchor");
    }

    fn balance_of(conn: &Connection, account: &str) -> Option<i64> {
        crate::wallet::slot_balance(conn, account, None)
            .unwrap()
            .balance_satang
    }

    /// The card was checked at 7,000 owed on the 12th, and a statement wrote a 5,000 bill payment
    /// placeholder dated the 14th. KBank was checked at 10,000 on the 1st (ADR 0020 section 6).
    fn card_checked_with_a_payment_placeholder(conn: &Connection) {
        insert_anchor(conn, "kbank", 1_000_000, "2026-01-01", "2026-01-01T10:00:00+07:00");
        insert_anchor(conn, "card_ktc", -700_000, "2026-01-12", "2026-01-12T10:00:00+07:00");
        insert_placeholder(conn, "ph", 500_000, "2026-01-14", false);
    }

    #[test]
    fn editing_a_card_purchase_into_the_bill_payment_moves_the_card_once() {
        let (conn, path) = temp_db();
        card_checked_with_a_payment_placeholder(&conn);
        upsert_record(
            &conn,
            &typed("spending", Some("purchase"), 500_000, "2026-01-14", Some("card_ktc"), None),
        )
        .expect("save the mistaken purchase");
        assert_eq!(balance_of(&conn, "card_ktc"), Some(-700_000));

        save_typed_record(
            &conn,
            &typed("transfer", Some("purchase"), 500_000, "2026-01-14", Some("kbank"), Some("card_ktc")),
        )
        .expect("edit the purchase into a bill payment");

        assert_eq!(placeholder_count(&conn), 0);
        assert_eq!(balance_of(&conn, "card_ktc"), Some(-200_000), "the card owes 2,000");
        assert_eq!(balance_of(&conn, "kbank"), Some(500_000), "KBank paid 5,000");
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM balance_anchors WHERE account_id = 'card_ktc' AND kept = 1"),
            0,
            "the placeholder and the bill payment both count, so no anchor is kept"
        );
        cleanup(&path);
    }

    #[test]
    fn editing_a_card_refund_into_the_bill_payment_moves_the_card_once() {
        let (conn, path) = temp_db();
        card_checked_with_a_payment_placeholder(&conn);
        upsert_record(
            &conn,
            &typed("income", Some("refund"), 500_000, "2026-01-14", Some("card_ktc"), None),
        )
        .expect("save the mistaken refund");
        assert_eq!(balance_of(&conn, "card_ktc"), Some(300_000));

        save_typed_record(
            &conn,
            &typed("transfer", Some("refund"), 500_000, "2026-01-14", Some("kbank"), Some("card_ktc")),
        )
        .expect("edit the refund into a bill payment");

        assert_eq!(placeholder_count(&conn), 0);
        assert_eq!(balance_of(&conn, "card_ktc"), Some(-200_000), "the card owes 2,000");
        assert_eq!(balance_of(&conn, "kbank"), Some(500_000), "KBank paid 5,000");
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM balance_anchors WHERE account_id = 'card_ktc' AND kept = 1"),
            0,
            "the placeholder and the bill payment both count, so no anchor is kept"
        );
        cleanup(&path);
    }

    #[test]
    fn a_due_recurring_card_payment_replaces_the_unreviewed_placeholder() {
        let (conn, path) = temp_db();
        conn.execute(
            "INSERT INTO recurring_rules (id, kind, amount_satang, account_id, frequency, day_of_month,
                                          next_run_date, active, to_account_id, counts_as_income)
             VALUES ('rule', 'transfer', 500000, 'kbank', 'monthly', 15, '2026-01-15', 1, 'card_ktc', 1)",
            [],
        )
        .unwrap();
        insert_placeholder(&conn, "ph", 500_000, "2026-01-13", false);

        let posted = post_due_recurring(&conn, NaiveDate::from_ymd_opt(2026, 1, 15).unwrap())
            .expect("post due recurring");

        assert_eq!(posted, 1);
        assert_eq!(placeholder_count(&conn), 0);
        assert_eq!(
            count_rows(&conn, "SELECT COUNT(*) FROM records WHERE recurring_rule_id = 'rule'"),
            1
        );
        cleanup(&path);
    }

    /// A cash rent of 5,000 whose first posting is due on `first_due`, then every `frequency`.
    fn add_cash_rent(conn: &Connection, first_due: &str, frequency: &str) {
        conn.execute(
            "INSERT INTO recurring_rules (id, kind, amount_satang, account_id, payee_raw, tag_ids, frequency,
                                          next_run_date, active, counts_as_income)
             VALUES ('rule_rent', 'spending', 500000, 'cash', 'Landlord', '[]', ?1, ?2, 1, 1)",
            params![frequency, first_due],
        )
        .unwrap();
    }

    /// The local offset's `hour`:00 on `day`, in the form the app stamps a time with.
    fn local_at(day: NaiveDate, hour: u32) -> String {
        day.and_hms_opt(hour, 0, 0)
            .unwrap()
            .and_local_timezone(Local)
            .earliest()
            .unwrap()
            .to_rfc3339()
    }

    /// The cash wallet checked at `satang` at 10:00 local on `day`.
    fn cash_checked_on(conn: &Connection, day: NaiveDate, satang: i64) {
        insert_anchor(conn, "cash", satang, &day.to_string(), &local_at(day, 10));
    }

    /// The `created_at` of the rent posting the rule made for `due`.
    fn posting_created_at(conn: &Connection, due: NaiveDate) -> String {
        conn.query_row(
            "SELECT created_at FROM records WHERE id = ?1",
            params![recurring_posting_id("rule_rent", due)],
            |r| r.get(0),
        )
        .unwrap()
    }

    /// The check is made at 10:00 on the due day and the rent is posted after it. The rent is dated the day's start, so
    /// the check already has it in and the wallet keeps the checked amount.
    #[test]
    fn a_recurring_posting_is_dated_its_due_day_start_so_a_check_that_day_has_it() {
        let (conn, path) = temp_db();
        let due = NaiveDate::from_ymd_opt(2026, 1, 15).unwrap();
        add_cash_rent(&conn, "2026-01-15", "monthly");
        cash_checked_on(&conn, due, 1_000_000);

        assert_eq!(
            post_due_recurring(&conn, due).expect("post due recurring"),
            1
        );

        assert_eq!(balance_of(&conn, "cash"), Some(1_000_000));
        assert_eq!(posting_created_at(&conn, due), local_at(due, 0));
        cleanup(&path);
    }

    /// The due day is three days back and the check was made on it. Spending on a later day counts against the check;
    /// the rent, dated its own due day, does not.
    #[test]
    fn a_catch_up_posting_is_dated_its_due_day_so_only_later_movements_count() {
        let (conn, path) = temp_db();
        let due = NaiveDate::from_ymd_opt(2026, 1, 15).unwrap();
        add_cash_rent(&conn, "2026-01-15", "monthly");
        cash_checked_on(&conn, due, 1_000_000);
        save_typed_record(
            &conn,
            &typed("spending", None, 200_000, "2026-01-18", Some("cash"), None),
        )
        .expect("save spending after the check");

        assert_eq!(
            post_due_recurring(&conn, due + Duration::days(3)).expect("catch up"),
            1
        );

        assert_eq!(balance_of(&conn, "cash"), Some(800_000));
        assert_eq!(posting_created_at(&conn, due), local_at(due, 0));
        cleanup(&path);
    }

    /// Several due days caught up in one run are each dated their own day's start.
    #[test]
    fn each_catch_up_posting_is_dated_its_own_due_day() {
        let (conn, path) = temp_db();
        add_cash_rent(&conn, "2026-01-15", "weekly");
        let today = NaiveDate::from_ymd_opt(2026, 1, 29).unwrap();

        assert_eq!(post_due_recurring(&conn, today).expect("catch up"), 3);

        for day in [15, 22, 29] {
            let due = NaiveDate::from_ymd_opt(2026, 1, day).unwrap();
            assert_eq!(
                posting_created_at(&conn, due),
                local_at(due, 0),
                "due {due}"
            );
        }
        cleanup(&path);
    }

    fn temp_db() -> (Connection, std::path::PathBuf) {
        let path = std::env::temp_dir().join(format!("moojot-db-{}.sqlite3", Uuid::new_v4()));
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

    fn ymd(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, "%Y-%m-%d").expect("valid date")
    }

    fn add_tag(conn: &Connection, name: &str) -> String {
        let id = format!("tag_{name}");
        conn.execute(
            "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES (?1, ?2, '#3b82f6', 0, 50)",
            params![id, name],
        )
        .expect("insert tag");
        id
    }

    fn recurring_record(date: &str, frequency: &str, tag_ids: Vec<String>) -> RecordInput {
        RecordInput {
            out_of_budget: false,
            id: None,
            kind: "spending".to_string(),
            amount_satang: 1_250_000,
            local_date: date.to_string(),
            local_time: None,
            account_id: Some("cash".to_string()),
            category_id: Some("cat_home".to_string()),
            payee_raw: Some("Test Landlord".to_string()),
            note: Some("rent".to_string()),
            tag_ids,
            recurring_frequency: Some(frequency.to_string()),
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

    fn posted_records(conn: &Connection, rule_id: &str) -> Vec<RecordItem> {
        let mut stmt = conn
            .prepare(
                "SELECT id FROM records
                 WHERE recurring_rule_id = ?1 AND source = 'recurring'
                 ORDER BY local_date",
            )
            .expect("prepare posted");
        let ids: Vec<String> = stmt
            .query_map(params![rule_id], |r| r.get(0))
            .expect("query posted")
            .collect::<Result<_, _>>()
            .expect("read posted");
        ids.iter()
            .map(|id| get_record_by_id(conn, id).expect("get").expect("exists"))
            .collect()
    }

    fn next_run(conn: &Connection, rule_id: &str) -> String {
        conn.query_row(
            "SELECT next_run_date FROM recurring_rules WHERE id = ?1",
            params![rule_id],
            |r| r.get(0),
        )
        .expect("rule exists")
    }

    fn chain(start: &str, frequency: &str, anchor_day: i32, steps: usize) -> Vec<String> {
        let mut date = ymd(start);
        (0..steps)
            .map(|_| {
                date = next_occurrence(date, frequency, Some(anchor_day));
                date.to_string()
            })
            .collect()
    }

    #[test]
    fn monthly_rule_keeps_its_day_of_month() {
        assert_eq!(
            chain("2026-01-31", "monthly", 31, 4),
            ["2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"]
        );
        assert_eq!(
            chain("2028-01-30", "monthly", 30, 2),
            ["2028-02-29", "2028-03-30"]
        );
        assert_eq!(chain("2026-12-31", "monthly", 31, 1), ["2027-01-31"]);
        assert_eq!(
            chain("2026-01-15", "monthly", 15, 2),
            ["2026-02-15", "2026-03-15"]
        );
    }

    #[test]
    fn yearly_rule_on_feb_29_uses_feb_28_in_other_years() {
        assert_eq!(
            chain("2024-02-29", "yearly", 29, 4),
            ["2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"]
        );
    }

    #[test]
    fn weekly_and_biweekly_rules_step_by_days() {
        assert_eq!(
            chain("2026-01-28", "weekly", 28, 2),
            ["2026-02-04", "2026-02-11"]
        );
        assert_eq!(
            chain("2026-12-25", "biweekly", 25, 2),
            ["2027-01-08", "2027-01-22"]
        );
    }

    #[test]
    fn due_rule_posts_each_missed_occurrence_and_advances() {
        let (conn, path) = temp_db();
        let tag = add_tag(&conn, "bills");
        let source = upsert_record(
            &conn,
            &recurring_record("2026-01-31", "monthly", vec![tag.clone()]),
        )
        .expect("save source record");
        let rule_id = source.recurring_rule_id.clone().expect("rule created");

        let posted = post_due_recurring(&conn, ymd("2026-05-15")).expect("post due");

        let records = posted_records(&conn, &rule_id);
        let dates: Vec<&str> = records.iter().map(|r| r.local_date.as_str()).collect();
        assert_eq!(posted, 3);
        assert_eq!(dates, ["2026-02-28", "2026-03-31", "2026-04-30"]);
        for rec in &records {
            assert_eq!(rec.kind, "spending");
            assert_eq!(rec.amount_satang, 1_250_000);
            assert_eq!(rec.account_id.as_deref(), Some("cash"));
            assert_eq!(rec.category_id.as_deref(), Some("cat_home"));
            assert_eq!(rec.payee_raw.as_deref(), Some("Test Landlord"));
            assert_eq!(rec.note.as_deref(), Some("rent"));
            assert_eq!(rec.tag_ids, vec![tag.clone()]);
            assert_eq!(rec.parse_status, "ok");
            assert_ne!(rec.id, source.id);
        }
        assert_eq!(next_run(&conn, &rule_id), "2026-05-31");
        cleanup(&path);
    }

    #[test]
    fn posting_again_creates_no_duplicates() {
        let (conn, path) = temp_db();
        let source = upsert_record(&conn, &recurring_record("2026-03-10", "weekly", Vec::new()))
            .expect("save source record");
        let rule_id = source.recurring_rule_id.expect("rule created");

        assert_eq!(
            post_due_recurring(&conn, ymd("2026-04-01")).expect("first run"),
            3
        );
        assert_eq!(
            post_due_recurring(&conn, ymd("2026-04-01")).expect("second run"),
            0
        );
        assert_eq!(posted_records(&conn, &rule_id).len(), 3);
        assert_eq!(next_run(&conn, &rule_id), "2026-04-07");

        assert_eq!(
            post_due_recurring(&conn, ymd("2026-04-07")).expect("next week"),
            1
        );
        assert_eq!(posted_records(&conn, &rule_id).len(), 4);
        assert_eq!(next_run(&conn, &rule_id), "2026-04-14");
        cleanup(&path);
    }

    #[test]
    fn a_saved_record_gets_a_uuid_v7_id() {
        let (conn, path) = temp_db();
        let saved = save_typed_record(
            &conn,
            &typed("spending", None, 5000, "2026-04-02", Some("cash"), None),
        )
        .expect("save record");
        assert_eq!(Uuid::parse_str(&saved.id).expect("a uuid").get_version_num(), 7);
        cleanup(&path);
    }

    #[test]
    fn a_recurring_posting_id_is_a_stable_uuid_v8_for_its_rule_and_day() {
        let due = ymd("2026-04-07");
        let id = recurring_posting_id("rule_a", due);
        // Pinned, so a change to `stable_uuid_v8` that moves recurring ids fails here.
        assert_eq!(id, "a07fb6b0-5b8a-8dcb-a0a0-df23cfc0a6ce");
        assert_eq!(recurring_posting_id("rule_a", due), id);
        assert_eq!(Uuid::parse_str(&id).expect("a uuid").get_version_num(), 8);
        assert_ne!(recurring_posting_id("rule_a", ymd("2026-04-14")), id);
        assert_ne!(recurring_posting_id("rule_b", due), id);
    }

    #[test]
    fn two_installs_post_the_same_due_rent_under_the_same_id() {
        let mut ids = Vec::new();
        for _ in 0..2 {
            let (conn, path) = temp_db();
            conn.execute(
                "INSERT INTO recurring_rules (id, kind, amount_satang, category_id, account_id, note,
                    payee_raw, tag_ids, frequency, day_of_month, next_run_date, active)
                 VALUES ('rule_rent', 'spending', 800000, 'cat_home', 'cash', 'rent', 'Landlord', '[]',
                    'monthly', 1, '2026-04-01', 1)",
                [],
            )
            .expect("rule");
            assert_eq!(post_due_recurring(&conn, ymd("2026-04-01")).expect("post"), 1);
            let id: String = conn
                .query_row("SELECT id FROM records WHERE recurring_rule_id = 'rule_rent'", [], |r| r.get(0))
                .expect("posted record");
            ids.push(id);
            cleanup(&path);
        }
        assert_eq!(ids[0], ids[1]);
        assert_eq!(ids[0], recurring_posting_id("rule_rent", ymd("2026-04-01")));
    }

    #[test]
    fn seeding_again_on_a_later_start_writes_nothing() {
        // seed_defaults runs on every start; once the seeds sit at the floor clock, a second run
        // must change no row, or every launch would commit a write per seed.
        let (conn, path) = temp_db();
        let before = conn.total_changes();
        seed_defaults(&conn).expect("seed again");
        assert_eq!(conn.total_changes(), before);
        cleanup(&path);
    }

    #[test]
    fn a_posting_whose_record_already_exists_is_skipped_without_an_error() {
        let (conn, path) = temp_db();
        conn.execute_batch(
            "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_rent', 'rent', '#000000', 0, 0);
             INSERT INTO recurring_rules (id, kind, amount_satang, category_id, account_id, note,
                payee_raw, tag_ids, frequency, day_of_month, next_run_date, active)
              VALUES ('rule_rent', 'spending', 800000, 'cat_home', 'cash', 'rent', 'Landlord', '[\"tag_rent\"]',
                'monthly', 1, '2026-04-01', 1);",
        )
        .expect("rule and tag");
        let id = recurring_posting_id("rule_rent", ymd("2026-04-01"));
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, created_at, updated_at, source, recurring_rule_id)
             VALUES (?1, 'spending', 800000, '2026-04-01', 'x', 'x', 'recurring', 'rule_rent')",
            params![id],
        )
        .expect("existing record");

        assert_eq!(post_due_recurring(&conn, ymd("2026-04-01")).expect("post again"), 0);
        assert_eq!(next_run(&conn, "rule_rent"), "2026-05-01");
        assert_eq!(count_rows(&conn, "SELECT COUNT(*) FROM records WHERE recurring_rule_id = 'rule_rent'"), 1);
        assert_eq!(count_rows(&conn, &format!("SELECT COUNT(*) FROM record_tags WHERE record_id = '{id}'")), 0);
        cleanup(&path);
    }

    #[test]
    fn rules_not_yet_due_or_stopped_do_not_post() {
        let (conn, path) = temp_db();
        let future = upsert_record(
            &conn,
            &recurring_record("2026-06-01", "monthly", Vec::new()),
        )
        .expect("save future source");
        let stopped = upsert_record(
            &conn,
            &recurring_record("2026-01-01", "monthly", Vec::new()),
        )
        .expect("save stopped source");
        let stopped_rule = stopped.recurring_rule_id.expect("rule created");
        conn.execute(
            "UPDATE recurring_rules SET active = 0 WHERE id = ?1",
            params![stopped_rule],
        )
        .expect("stop rule");

        assert_eq!(
            post_due_recurring(&conn, ymd("2026-06-15")).expect("post due"),
            0
        );
        assert_eq!(
            next_run(&conn, &future.recurring_rule_id.expect("rule")),
            "2026-07-01"
        );
        assert_eq!(next_run(&conn, &stopped_rule), "2026-02-01");
        cleanup(&path);
    }

    #[test]
    fn deleting_the_source_record_keeps_the_series() {
        let (conn, path) = temp_db();
        let tag = add_tag(&conn, "home");
        let source = upsert_record(
            &conn,
            &recurring_record("2026-02-01", "monthly", vec![tag.clone()]),
        )
        .expect("save source record");
        let rule_id = source.recurring_rule_id.clone().expect("rule created");
        conn.execute("DELETE FROM records WHERE id = ?1", params![source.id])
            .expect("delete source record");

        assert_eq!(
            post_due_recurring(&conn, ymd("2026-03-01")).expect("post due"),
            1
        );
        let records = posted_records(&conn, &rule_id);
        assert_eq!(records.len(), 1);
        assert_eq!(records[0].payee_raw.as_deref(), Some("Test Landlord"));
        assert_eq!(records[0].tag_ids, vec![tag]);
        cleanup(&path);
    }

    #[test]
    fn rules_from_older_databases_keep_their_payee_and_tags() {
        let (conn, path) = temp_db();
        let tag = add_tag(&conn, "rent");
        let source = upsert_record(
            &conn,
            &recurring_record("2026-02-01", "monthly", vec![tag.clone()]),
        )
        .expect("save source record");
        let rule_id = source.recurring_rule_id.clone().expect("rule created");
        let orphan = upsert_record(
            &conn,
            &recurring_record("2026-02-10", "monthly", Vec::new()),
        )
        .expect("save second source record");
        let orphan_rule = orphan.recurring_rule_id.clone().expect("rule created");
        conn.execute("DELETE FROM records WHERE id = ?1", params![orphan.id])
            .expect("delete second source record");
        // Make the rules look like ones saved before rules stored a payee and tags.
        crate::sync::store::drop_triggers(&conn).expect("drop sync triggers");
        conn.execute_batch(
            "ALTER TABLE recurring_rules DROP COLUMN payee_raw;
             ALTER TABLE recurring_rules DROP COLUMN tag_ids;",
        )
        .expect("drop new columns");
        drop(conn);

        let conn = init_db(&path).expect("reopen db");
        assert_eq!(
            post_due_recurring(&conn, ymd("2026-03-10")).expect("post due"),
            2
        );
        let records = posted_records(&conn, &rule_id);
        assert_eq!(records[0].payee_raw.as_deref(), Some("Test Landlord"));
        assert_eq!(records[0].tag_ids, vec![tag]);
        let orphan_records = posted_records(&conn, &orphan_rule);
        assert_eq!(orphan_records[0].payee_raw, None);
        assert!(orphan_records[0].tag_ids.is_empty());
        cleanup(&path);
    }

    #[test]
    fn typo_start_date_does_not_flood_the_ledger() {
        let (conn, path) = temp_db();
        // A weekly rule whose year was mistyped as 0026 instead of 2026.
        let source = upsert_record(&conn, &recurring_record("0026-03-01", "weekly", vec![]))
            .expect("save source record");
        let rule_id = source.recurring_rule_id.clone().expect("rule created");
        let today = ymd("2026-11-22");

        let posted = post_due_recurring(&conn, today).expect("post due");

        // At most one year of catch-up: 53 weekly occurrences, not ~104,000.
        assert!(posted <= 53, "posted {posted} records");
        let oldest = posted_records(&conn, &rule_id)
            .iter()
            .map(|r| r.local_date.clone())
            .min()
            .unwrap_or_default();
        assert!(oldest.as_str() >= "2025-11-21", "oldest posted {oldest}");
        assert!(next_run(&conn, &rule_id).as_str() > "2026-11-22");
        cleanup(&path);
    }

    #[test]
    fn setting_a_category_keeps_an_unreviewed_record_unreviewed() {
        let (conn, path) = temp_db();
        let tag = add_tag(&conn, "trip");
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, account_id,
                                  category_id, payee_raw, note, source, parse_status, is_reviewed,
                                  created_at, updated_at)
             VALUES ('rec-guess', 'spending', 42500, 'THB', '2026-11-20', 'cash', NULL,
                     '  Guess   Cafe ', 'E-slip has no QR code (OCR fallback)', 'slip_auto',
                     'needs_review', 0, '2026-11-20T09:00:00+07:00', '2026-11-20T09:00:00+07:00')",
            [],
        )
        .expect("insert unreviewed record");
        conn.execute(
            "INSERT INTO record_tags (record_id, tag_id) VALUES ('rec-guess', ?1)",
            params![tag],
        )
        .expect("tag record");

        set_record_category(&conn, "rec-guess", "cat_food").expect("set category");

        let record = get_record_by_id(&conn, "rec-guess")
            .expect("read record")
            .expect("record exists");
        assert_eq!(record.category_id.as_deref(), Some("cat_food"));
        // The guess only files the record; it never verifies the slip for the person.
        assert_eq!(record.parse_status, "needs_review");
        assert!(!record.is_reviewed);
        assert!(
            record.category_confirmed,
            "a tapped guess is a person's choice"
        );
        assert_eq!(record.amount_satang, 42500);
        assert_eq!(record.tag_ids, vec![tag]);
        assert_eq!(
            record.note.as_deref(),
            Some("E-slip has no QR code (OCR fallback)")
        );

        // The next record from this payee arrives already categorized, like `save_record`.
        let pattern: String = conn
            .query_row(
                "SELECT pattern FROM payee_rules WHERE category_id = 'cat_food' AND pattern = 'guess cafe'",
                [],
                |row| row.get(0),
            )
            .expect("learned payee rule");
        assert_eq!(pattern, "guess cafe");
        cleanup(&path);
    }

    fn plain_record(category_id: Option<&str>) -> RecordInput {
        RecordInput {
            out_of_budget: false,
            id: None,
            kind: "spending".to_string(),
            amount_satang: 12_000,
            local_date: "2026-01-05".to_string(),
            local_time: None,
            account_id: Some("cash".to_string()),
            category_id: category_id.map(str::to_string),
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
            debts: None,
            payback: None,
            legs: None,
        }
    }

    #[test]
    fn saving_a_record_marks_a_chosen_category_confirmed() {
        let (conn, path) = temp_db();
        let saved =
            upsert_record(&conn, &plain_record(Some("cat_food"))).expect("save categorized");
        assert!(saved.category_confirmed);

        let cleared = upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
                id: Some(saved.id.clone()),
                category_id: None,
                ..plain_record(None)
            },
        )
        .expect("edit without a category");
        assert!(!cleared.category_confirmed);

        // The backup export is the serialized record, and a backup written before the field
        // existed still loads: it reads as unconfirmed.
        let mut backup = serde_json::to_value(&saved).expect("serialize record");
        assert_eq!(backup["categoryConfirmed"], serde_json::json!(true));
        backup
            .as_object_mut()
            .expect("record object")
            .remove("categoryConfirmed");
        let old: RecordItem = serde_json::from_value(backup).expect("old backup record");
        assert!(!old.category_confirmed);
        cleanup(&path);
    }

    #[test]
    fn the_category_confirmed_migration_backfills_once() {
        let (conn, path) = temp_db();
        // Simulate a database written before `category_confirmed` existed.
        crate::sync::store::drop_triggers(&conn).expect("drop sync triggers");
        conn.execute_batch("ALTER TABLE records DROP COLUMN category_confirmed")
            .expect("drop new column");
        let insert = |id: &str,
                      category: Option<&str>,
                      source: &str,
                      is_reviewed: i32,
                      created_at: &str,
                      updated_at: &str| {
            conn.execute(
                "INSERT INTO records (id, kind, amount_satang, currency, local_date, category_id,
                                      source, is_reviewed, created_at, updated_at)
                 VALUES (?1, 'spending', 10000, 'THB', '2026-01-01', ?2, ?3, ?4, ?5, ?6)",
                params![id, category, source, is_reviewed, created_at, updated_at],
            )
            .unwrap();
        };
        let t = "2026-01-01T00:00:00+07:00";
        let edited = "2026-02-01T00:00:00+07:00";
        insert("rec-manual", Some("cat_food"), "manual", 1, t, t);
        insert("rec-statement", Some("cat_food"), "pdf_statement", 1, t, t);
        insert(
            "rec-edited",
            Some("cat_food"),
            "pdf_statement",
            1,
            t,
            edited,
        );
        insert("rec-uncategorized", None, "manual", 1, t, t);
        insert("rec-unreviewed", Some("cat_food"), "slip_auto", 0, t, t);
        drop(conn);

        let conn = init_db(&path).expect("reopen db");
        let confirmed = |id: &str| -> i32 {
            conn.query_row(
                "SELECT category_confirmed FROM records WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .unwrap()
        };
        assert_eq!(
            confirmed("rec-manual"),
            1,
            "a reviewed manual record counts"
        );
        assert_eq!(
            confirmed("rec-statement"),
            0,
            "an untouched statement line is a rule match, not a choice"
        );
        assert_eq!(
            confirmed("rec-edited"),
            1,
            "a statement line the person edited counts"
        );
        assert_eq!(confirmed("rec-uncategorized"), 0);
        assert_eq!(confirmed("rec-unreviewed"), 0);

        // A second start must not backfill again: keep one flag cleared and see it stay cleared.
        conn.execute(
            "UPDATE records SET category_confirmed = 0 WHERE id = 'rec-manual'",
            [],
        )
        .unwrap();
        drop(conn);
        let conn = init_db(&path).expect("reopen db again");
        let manual: i32 = conn
            .query_row(
                "SELECT category_confirmed FROM records WHERE id = 'rec-manual'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(manual, 0, "the backfill runs only when the column is added");
        cleanup(&path);
    }

    fn wallet_sides_input(kind: &str, amount: i64, date: &str) -> RecordInput {
        RecordInput {
            out_of_budget: false,
            id: None,
            kind: kind.to_string(),
            amount_satang: amount,
            local_date: date.to_string(),
            local_time: None,
            account_id: Some("kbank".to_string()),
            category_id: None,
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
        }
    }

    #[test]
    fn recurring_rules_keep_their_wallet_sides_and_income_flag() {
        let (conn, path) = temp_db();
        conn.execute(
            "INSERT INTO pockets (id, account_id, name, sort_order, archived, created_at)
             VALUES ('p_save', 'kbank', 'Savings', 1, 0, '2026-01-01T00:00:00+07:00')",
            [],
        )
        .unwrap();
        for (pocket, balance) in [(None, 100_000i64), (Some("p_save"), 0)] {
            conn.execute(
                "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
                 VALUES (?1, 'kbank', ?2, ?3, '2026-01-01', '2026-01-01T10:00:00+07:00')",
                params![format!("anchor-{}", pocket.unwrap_or("main")), pocket, balance],
            )
            .unwrap();
        }

        let mut transfer = wallet_sides_input("transfer", 40_000, "2026-01-02");
        transfer.to_account_id = Some("kbank".to_string());
        transfer.to_pocket_id = Some("p_save".to_string());
        let transfer = upsert_record(&conn, &transfer).expect("save transfer rule");
        let mut payback = wallet_sides_input("income", 5_000, "2026-01-03");
        payback.counts_as_income = false;
        let payback = upsert_record(&conn, &payback).expect("save income rule");

        let before = crate::wallet::build_wallets(&conn)
            .unwrap()
            .total_assets_satang;
        assert_eq!(
            post_due_recurring(&conn, ymd("2026-02-03")).expect("post due"),
            2
        );
        let after = crate::wallet::build_wallets(&conn)
            .unwrap()
            .total_assets_satang;
        assert_eq!(
            after,
            before + 5_000,
            "the posted transfer moves nothing between the wallet's own slots, and only the payback raises it"
        );

        let transfer_rule = transfer.recurring_rule_id.clone().expect("transfer rule");
        let posted = posted_records(&conn, &transfer_rule);
        assert_eq!(posted.len(), 1);
        assert_eq!(posted[0].pocket_id, None);
        assert_eq!(posted[0].to_account_id.as_deref(), Some("kbank"));
        assert_eq!(posted[0].to_pocket_id.as_deref(), Some("p_save"));
        assert!(posted[0].counts_as_income);

        let payback_rule = payback.recurring_rule_id.clone().expect("income rule");
        let posted = posted_records(&conn, &payback_rule);
        assert_eq!(posted.len(), 1);
        assert!(!posted[0].counts_as_income);
        let rule: (Option<String>, Option<String>, Option<String>, i32) = conn
            .query_row(
                "SELECT pocket_id, to_account_id, to_pocket_id, counts_as_income
                 FROM recurring_rules WHERE id = ?1",
                params![payback_rule],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .unwrap();
        assert_eq!(rule, (None, None, None, 0));
        cleanup(&path);
    }

    #[test]
    fn setting_a_category_refuses_archived_income_and_missing_targets() {
        let (conn, path) = temp_db();
        conn.execute(
            "INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
             VALUES ('cat_old', 'Old', 'Old', 'spending', 'circle', '#000000', 0, 100, 1)",
            [],
        )
        .expect("insert archived category");
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, category_id, created_at, updated_at)
             VALUES ('rec-plain', 'spending', 10000, 'THB', '2026-11-20', NULL, 'now', 'now')",
            [],
        )
        .expect("insert spending record");
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, category_id, created_at, updated_at)
             VALUES ('rec-income', 'income', 10000, 'THB', '2026-11-20', NULL, 'now', 'now')",
            [],
        )
        .expect("insert income record");

        assert!(set_record_category(&conn, "rec-plain", "cat_old").is_err());
        assert!(set_record_category(&conn, "rec-plain", "cat_salary").is_err());
        assert!(set_record_category(&conn, "rec-plain", "cat_missing").is_err());
        assert!(set_record_category(&conn, "rec-missing", "cat_food").is_err());
        assert!(set_record_category(&conn, "rec-income", "cat_food").is_err());

        // A record that already has a category is refused, not overwritten.
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, category_id, created_at, updated_at)
             VALUES ('rec-done', 'spending', 10000, 'THB', '2026-11-20', 'cat_food', 'now', 'now')",
            [],
        )
        .expect("insert categorized record");
        assert!(set_record_category(&conn, "rec-done", "cat_transport").is_err());
        let done = get_record_by_id(&conn, "rec-done")
            .expect("read record")
            .expect("record exists");
        assert_eq!(done.category_id.as_deref(), Some("cat_food"));

        let plain = get_record_by_id(&conn, "rec-plain")
            .expect("read record")
            .expect("record exists");
        assert!(plain.category_id.is_none(), "a refused call writes nothing");
        assert!(!plain.category_confirmed);
        cleanup(&path);
    }

    #[test]
    fn a_transfer_with_no_source_account_keeps_null_on_edit() {
        let (conn, path) = temp_db();
        let mut input = wallet_sides_input("transfer", 2_000, "2026-01-02");
        input.recurring_frequency = None;
        input.to_account_id = Some("kbank".to_string());
        input.account_id = None;
        let saved = upsert_record(&conn, &input).expect("a transfer from outside saves");
        assert_eq!(saved.account_id, None);

        let edited = upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
                id: Some(saved.id.clone()),
                amount_satang: 3_000,
                ..input
            },
        )
        .expect("editing keeps the missing source account");
        assert_eq!(edited.account_id, None);
        assert_eq!(edited.amount_satang, 3_000);

        let outside = upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
                id: None,
                local_date: "2026-01-03".to_string(),
                account_id: None,
                to_account_id: None,
                recurring_frequency: None,
                ..wallet_sides_input("transfer", 1_000, "2026-01-03")
            },
        )
        .expect("a transfer with neither side set saves");
        assert_eq!(outside.account_id, None);
        assert_eq!(outside.to_account_id, None);
        cleanup(&path);
    }

    #[test]
    fn the_scan_bookkeeping_lists_and_dedups_what_was_scanned() {
        let (conn, path) = temp_db();
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, source,
                                  parse_status, is_reviewed, created_at, updated_at)
             VALUES ('rec-media', 'spending', 42000, 'THB', '2026-12-02', 'slip_auto', 'ok', 1, 'now', 'now')",
            [],
        )
        .expect("insert a slip record");
        conn.execute(
            "INSERT INTO slips (id, record_id, media_store_id, content_sha256, parsed_at)
             VALUES ('slip-media', 'rec-media', 'media-9', 'sha-media', 'now')",
            [],
        )
        .expect("insert a slip with its media id");
        // A slip with no media id, and the same id also remembered as scanned.
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, source,
                                  parse_status, is_reviewed, created_at, updated_at)
             VALUES ('rec-no-media', 'spending', 42000, 'THB', '2026-12-02', 'slip_auto', 'ok', 1, 'now', 'now')",
            [],
        )
        .expect("insert the second record");
        conn.execute(
            "INSERT INTO slips (id, record_id, content_sha256, parsed_at)
             VALUES ('slip-no-media', 'rec-no-media', 'sha-no-media', 'now')",
            [],
        )
        .expect("insert a slip without a media id");

        remember_scanned_media(
            &conn,
            &[
                " media-2 ".to_string(),
                String::new(),
                "media-9".to_string(),
            ],
        )
        .expect("remember media");
        assert_eq!(
            list_known_media_ids(&conn).expect("known ids"),
            ["media-2".to_string(), "media-9".to_string()]
        );
        cleanup(&path);
    }

    #[test]
    fn scanned_months_keep_only_well_formed_ones_newest_first() {
        let (conn, path) = temp_db();
        remember_scanned_months(
            &conn,
            &[
                "2026-11".to_string(),
                "2026-1".to_string(),
                "2026-111".to_string(),
                " 2026-12 ".to_string(),
                "2026-11".to_string(),
            ],
        )
        .expect("remember months");
        assert_eq!(
            list_scanned_months(&conn).expect("months"),
            ["2026-12".to_string(), "2026-11".to_string()]
        );
        cleanup(&path);
    }

    #[test]
    fn a_payee_rule_answers_exact_then_partial_and_never_for_an_empty_payee() {
        let (conn, path) = temp_db();
        conn.execute(
            "INSERT INTO payee_rules (id, pattern, category_id, hit_count)
             VALUES ('rule-mart', 'testmart', 'cat_travel', 3),
                    ('rule-mart-express', 'testmart express', 'cat_food', 1)",
            [],
        )
        .expect("insert rules");

        assert_eq!(
            guess_category_for_payee(&conn, "TESTMART EXPRESS").as_deref(),
            Some("cat_food")
        );
        // No exact rule: the most used containing pattern answers.
        assert_eq!(
            guess_category_for_payee(&conn, "Testmart corner shop").as_deref(),
            Some("cat_travel")
        );
        assert_eq!(guess_category_for_payee(&conn, "   "), None);
        assert_eq!(guess_category_for_payee(&conn, "Zzz shop"), None);

        // A one-character payee never becomes a rule of its own.
        learn_payee_category(&conn, " x ", "cat_food");
        let learned: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM payee_rules WHERE pattern = 'x'",
                [],
                |row| row.get(0),
            )
            .expect("count the learned rule");
        assert_eq!(learned, 0);
        cleanup(&path);
    }

    #[test]
    fn a_sync_marks_the_day_and_never_counts_zero() {
        let (conn, path) = temp_db();
        record_activity_synced(&conn, 0);
        record_activity_synced(&conn, 3);
        let (slips, categorized): (i32, i32) = conn
            .query_row(
                "SELECT slips_synced, records_categorized FROM activity_log",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .expect("read activity");
        assert_eq!((slips, categorized), (4, 0));
        cleanup(&path);
    }

    #[test]
    fn a_missing_record_and_lost_tag_read_as_empty() {
        let (conn, path) = temp_db();
        assert!(default_true());
        assert!(fetch_tags_for_record(&conn, "no-such-record").is_empty());
        assert!(get_record_by_id(&conn, "no-such-record").unwrap().is_none());
        cleanup(&path);
    }

    #[test]
    fn a_rule_with_an_impossible_next_date_is_never_posted() {
        let (conn, path) = temp_db();
        conn.execute(
            "INSERT INTO recurring_rules (id, kind, amount_satang, frequency, next_run_date, active)
             VALUES ('rule-bad', 'spending', 1000, 'monthly', '2026-02-30', 1)",
            [],
        )
        .expect("insert the impossible rule");
        assert_eq!(post_due_recurring(&conn, ymd("2026-03-01")).unwrap(), 0);
        let rows: i64 = conn
            .query_row("SELECT COUNT(*) FROM records", [], |row| row.get(0))
            .unwrap();
        assert_eq!(rows, 0);
        cleanup(&path);
    }

    /// A line the importer filed on a bank before cards existed (ADR 0020 section 8).
    fn old_line(
        conn: &Connection,
        id: &str,
        kind: &str,
        amount: i64,
        local_date: &str,
        account: Option<&str>,
        to: Option<&str>,
        payee: &str,
        note: &str,
    ) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, account_id, to_account_id,
                                  payee_raw, payee_normalized, note, source, parse_status, is_reviewed,
                                  created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'pdf_statement', 'ok', 1,
                     '2026-10-20T10:00:00+07:00', '2026-10-20T10:00:00+07:00')",
            params![
                id,
                kind,
                amount,
                local_date,
                account,
                to,
                payee,
                normalize_payee(payee),
                note
            ],
        )
        .expect("insert old statement line");
    }

    /// Runs the migration as an upgrade does. It has already run once on this database, so its
    /// key is cleared first.
    fn run_migration(conn: &Connection) {
        conn.execute("DELETE FROM app_settings WHERE key = 'cards_migrated'", [])
            .unwrap();
        migrate_statement_lines_to_cards(conn).expect("migrate statement lines");
    }

    fn account_of(conn: &Connection, id: &str) -> Option<String> {
        conn.query_row(
            "SELECT account_id FROM records WHERE id = ?1",
            params![id],
            |r| r.get(0),
        )
        .unwrap()
    }

    #[test]
    fn migration_moves_ktc_lines_from_krungthai_to_the_ktc_card() {
        let (conn, path) = temp_db();
        old_line(
            &conn,
            "ktc",
            "spending",
            12_900,
            &day(-3),
            Some("ktb"),
            None,
            "SPOTIFY",
            "KTC · stmt:f1",
        );
        run_migration(&conn);
        assert_eq!(account_of(&conn, "ktc").as_deref(), Some("card_ktc"));
        assert_eq!(
            count_rows(
                &conn,
                "SELECT pocket_id IS NULL FROM records WHERE id = 'ktc'"
            ),
            1
        );
        cleanup(&path);
    }

    #[test]
    fn migration_moves_aeon_lines_from_no_account_to_the_aeon_card() {
        let (conn, path) = temp_db();
        old_line(
            &conn,
            "aeon",
            "spending",
            15_000,
            &day(-3),
            None,
            None,
            "SHOPEE",
            "AEON · stmt:f2",
        );
        run_migration(&conn);
        assert_eq!(account_of(&conn, "aeon").as_deref(), Some("card_aeon"));
        cleanup(&path);
    }

    #[test]
    fn migration_turns_old_credit_lines_into_placeholders_and_refunds() {
        let (conn, path) = temp_db();
        old_line(
            &conn,
            "pay",
            "transfer",
            500_000,
            &day(-60),
            Some("ktb"),
            None,
            "PAYMENT THANK YOU",
            "KTC · stmt:f3",
        );
        old_line(
            &conn,
            "refund",
            "transfer",
            2_500,
            &day(-60),
            Some("ktb"),
            None,
            "REFUND FROM SHOP",
            "KTC · stmt:f4",
        );
        run_migration(&conn);

        let (kind, account, to): (String, Option<String>, Option<String>) = conn
            .query_row(
                "SELECT kind, account_id, to_account_id FROM records WHERE id = 'pay'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .unwrap();
        assert_eq!(
            (kind.as_str(), account, to.as_deref()),
            ("transfer", None, Some("card_ktc"))
        );

        let (kind, account, to, counts, category): (String, Option<String>, Option<String>, i64, Option<String>) = conn
            .query_row(
                "SELECT kind, account_id, to_account_id, counts_as_income, category_id FROM records WHERE id = 'refund'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
            )
            .unwrap();
        assert_eq!(kind, "income");
        assert_eq!(account.as_deref(), Some("card_ktc"));
        assert_eq!(to, None);
        assert_eq!(counts, 0);
        assert_eq!(category, None);
        cleanup(&path);
    }

    #[test]
    fn migration_marks_only_recent_placeholders_for_review() {
        let (conn, path) = temp_db();
        old_line(
            &conn,
            "recent",
            "transfer",
            100_000,
            &day(-5),
            Some("ktb"),
            None,
            "PAYMENT",
            "KTC · stmt:f5",
        );
        old_line(
            &conn,
            "old",
            "transfer",
            200_000,
            &day(-60),
            Some("ktb"),
            None,
            "PAYMENT",
            "KTC · stmt:f6",
        );
        run_migration(&conn);

        let status = |id: &str| -> (String, i64) {
            conn.query_row(
                "SELECT parse_status, is_reviewed FROM records WHERE id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap()
        };
        assert_eq!(status("recent"), ("needs_review".to_string(), 0));
        assert_eq!(status("old"), ("ok".to_string(), 1));
        cleanup(&path);
    }

    #[test]
    fn migration_moves_a_statement_buy_onto_the_card() {
        let (conn, path) = temp_db();
        old_line(
            &conn,
            "buy",
            "transfer",
            300_000,
            &day(-3),
            Some("ktb"),
            Some("kbank"),
            "FUND BUY",
            "KTC · stmt:f7",
        );
        conn.execute(
            "UPDATE records SET to_holding_id = 'holding-1' WHERE id = 'buy'",
            [],
        )
        .unwrap();
        run_migration(&conn);
        assert_eq!(account_of(&conn, "buy").as_deref(), Some("card_ktc"));
        assert_eq!(
            count_rows(
                &conn,
                "SELECT COUNT(*) FROM records WHERE id = 'buy' AND to_account_id = 'kbank' AND to_holding_id = 'holding-1'"
            ),
            1,
            "the holding side is kept"
        );
        cleanup(&path);
    }

    #[test]
    fn migration_leaves_lines_the_person_moved_elsewhere() {
        let (conn, path) = temp_db();
        old_line(
            &conn,
            "moved",
            "spending",
            10_000,
            &day(-3),
            Some("bbl"),
            None,
            "SHOP",
            "KTC · stmt:f8",
        );
        old_line(
            &conn,
            "pointed",
            "transfer",
            5_000,
            &day(-3),
            Some("ktb"),
            Some("kbank"),
            "KBANK",
            "KTC · stmt:f9",
        );
        run_migration(&conn);
        assert_eq!(account_of(&conn, "moved").as_deref(), Some("bbl"));
        assert_eq!(account_of(&conn, "pointed").as_deref(), Some("ktb"));
        assert_eq!(
            count_rows(
                &conn,
                "SELECT COUNT(*) FROM records WHERE id = 'pointed' AND to_account_id = 'kbank'"
            ),
            1
        );
        cleanup(&path);
    }

    #[test]
    fn migration_keeps_updated_at() {
        let (conn, path) = temp_db();
        old_line(
            &conn,
            "spend",
            "spending",
            10_000,
            &day(-3),
            Some("ktb"),
            None,
            "SHOP",
            "KTC · stmt:f10",
        );
        old_line(
            &conn,
            "placeholder",
            "transfer",
            20_000,
            &day(-3),
            Some("ktb"),
            None,
            "PAYMENT",
            "KTC · stmt:f11",
        );
        conn.execute(
            "UPDATE records SET updated_at = '2026-10-21T11:00:00+07:00' WHERE id IN ('spend', 'placeholder')",
            [],
        )
        .unwrap();
        run_migration(&conn);
        assert_eq!(account_of(&conn, "spend").as_deref(), Some("card_ktc"));
        assert_eq!(
            count_rows(
                &conn,
                "SELECT COUNT(*) FROM records WHERE id IN ('spend', 'placeholder') AND updated_at = '2026-10-21T11:00:00+07:00'"
            ),
            2
        );
        cleanup(&path);
    }

    #[test]
    fn migration_enables_only_cards_that_received_lines() {
        let (conn, path) = temp_db();
        old_line(
            &conn,
            "ktc",
            "spending",
            12_900,
            &day(-3),
            Some("ktb"),
            None,
            "SPOTIFY",
            "KTC · stmt:f12",
        );
        run_migration(&conn);
        assert_eq!(
            count_rows(&conn, "SELECT enabled FROM accounts WHERE id = 'card_ktc'"),
            1
        );
        assert_eq!(
            count_rows(&conn, "SELECT enabled FROM accounts WHERE id = 'card_scb'"),
            0
        );
        assert_eq!(
            count_rows(&conn, "SELECT enabled FROM accounts WHERE id = 'card_aeon'"),
            0
        );
        cleanup(&path);
    }

    #[test]
    fn migration_runs_once_and_is_a_no_op_on_an_empty_database() {
        let (conn, path) = temp_db();
        assert_eq!(
            count_rows(
                &conn,
                "SELECT COUNT(*) FROM app_settings WHERE key = 'cards_migrated' AND value = '1'"
            ),
            1
        );
        assert_eq!(count_rows(&conn, "SELECT COUNT(*) FROM records"), 0);

        // The first start marked the migration done, so a line filed on the bank afterwards stays.
        old_line(
            &conn,
            "ktc",
            "spending",
            12_900,
            &day(-3),
            Some("ktb"),
            None,
            "SPOTIFY",
            "KTC · stmt:f13",
        );
        drop(conn);
        let conn = init_db(&path).expect("second start");
        assert_eq!(account_of(&conn, "ktc").as_deref(), Some("ktb"));

        // A migrated line the person moves back to a bank by hand stays there, through a restart.
        run_migration(&conn);
        assert_eq!(account_of(&conn, "ktc").as_deref(), Some("card_ktc"));
        conn.execute("UPDATE records SET account_id = 'ktb' WHERE id = 'ktc'", [])
            .unwrap();
        drop(conn);
        let conn = init_db(&path).expect("third start");
        assert_eq!(account_of(&conn, "ktc").as_deref(), Some("ktb"));
        drop(conn);
        cleanup(&path);
    }
}

#[cfg(test)]
mod payee_rule_tests {
    use super::*;
    use crate::categorizer::{classify_local, upsert_user_rule};

    fn temp_db() -> (Connection, std::path::PathBuf) {
        let path = std::env::temp_dir().join(format!("moojot-db-{}.sqlite3", Uuid::new_v4()));
        (init_db(&path).expect("init db"), path)
    }

    fn cleanup(path: &Path) {
        let _ = std::fs::remove_file(path);
        for suffix in ["-wal", "-shm"] {
            let mut p = path.as_os_str().to_os_string();
            p.push(suffix);
            let _ = std::fs::remove_file(p);
        }
    }

    #[test]
    fn income_record_does_not_overwrite_a_spending_rule() {
        let (conn, path) = temp_db();
        // The user taught OpenJot that "Test Mart" is food.
        upsert_user_rule(&conn, "test mart", "cat_food").unwrap();

        // Later they get cashback from the same payee.
        upsert_record(
            &conn,
            &RecordInput {
                out_of_budget: false,
                id: None,
                kind: "income".into(),
                amount_satang: 5_000,
                local_date: "2026-11-21".into(),
                local_time: None,
                account_id: None,
                category_id: Some("cat_cashback".into()),
                payee_raw: Some("Test Mart".into()),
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

        // Spending at Test Mart is still food.
        assert_eq!(
            classify_local(&conn, Some("Test Mart"), None, None).as_deref(),
            Some("cat_food")
        );
        cleanup(&path);
    }
}

#[cfg(test)]
mod language_settings_tests {
    use super::*;

    fn temp_db() -> (Connection, std::path::PathBuf) {
        let path = std::env::temp_dir().join(format!("moojot-language-{}.sqlite3", Uuid::new_v4()));
        (init_db(&path).expect("init db"), path)
    }

    fn cleanup(path: &Path) {
        for suffix in ["", "-wal", "-shm"] {
            let mut file = path.as_os_str().to_os_string();
            file.push(suffix);
            let _ = std::fs::remove_file(file);
        }
    }

    #[test]
    fn an_install_that_never_saved_settings_keeps_english_after_upgrade() {
        let (conn, path) = temp_db();
        // Before the shared Language rule, every install opened in English because the Rust
        // default was English. A client-only rule must not flip this stored default on upgrade.
        let settings = load_settings(&conn).expect("load settings");
        assert_eq!(settings.language, "en");
        cleanup(&path);
    }

    #[test]
    fn a_saved_language_survives_a_reload() {
        let (conn, path) = temp_db();
        let mut settings = load_settings(&conn).expect("load settings");
        settings.language = "th".to_string();
        save_settings(&conn, &settings).expect("save settings");
        assert_eq!(
            load_settings(&conn).expect("reload settings").language,
            "th"
        );
        cleanup(&path);
    }
}

#[cfg(test)]
mod reminder_settings_tests {
    use super::*;

    #[test]
    fn reminder_is_off_at_eight_pm_by_default() {
        let s = AppSettings::default();
        assert!(!s.reminder_enabled);
        assert_eq!(s.reminder_time, "20:00");
    }

    #[test]
    fn a_frontend_without_reminder_fields_keeps_the_defaults() {
        let json = r#"{"language":"th","monthStartDay":25,"weekStartDay":1,"defaultView":"monthly",
            "allowSharedAlbum":false,"ownerNames":[],"aksonOcrApiKey":"","aksonOcrModel":"m",
            "englishOcrEngine":"mlkit_latin"}"#;
        let s: AppSettings = serde_json::from_str(json).expect("older settings still parse");
        assert!(!s.reminder_enabled);
        assert_eq!(s.reminder_time, "20:00");
    }

    #[test]
    fn reminder_time_must_be_a_real_time() {
        assert_eq!(valid_reminder_time("07:05").as_deref(), Some("07:05"));
        assert_eq!(valid_reminder_time("23:59").as_deref(), Some("23:59"));
        for bad in [
            "24:00", "12:60", "7:05", "07:5", "", "noon", "07-05", "-1:00", "07:05:00",
        ] {
            assert_eq!(valid_reminder_time(bad), None, "{bad}");
        }
    }

    #[test]
    fn reminder_settings_round_trip_and_bad_times_fall_back() {
        let path = std::env::temp_dir().join(format!("moojot-reminder-{}.sqlite3", Uuid::new_v4()));
        let conn = init_db(&path).expect("init db");
        let mut s = load_settings(&conn).expect("load");
        s.reminder_enabled = true;
        s.reminder_time = "21:30".to_string();
        save_settings(&conn, &s).expect("save");
        let back = load_settings(&conn).expect("reload");
        assert!(back.reminder_enabled);
        assert_eq!(back.reminder_time, "21:30");

        s.reminder_time = "99:99".to_string();
        save_settings(&conn, &s).expect("save bad time");
        assert_eq!(load_settings(&conn).expect("reload").reminder_time, "20:00");

        drop(conn);
        for suffix in ["", "-wal", "-shm"] {
            let mut file = path.as_os_str().to_os_string();
            file.push(suffix);
            let _ = std::fs::remove_file(file);
        }
    }
}

#[cfg(test)]
mod slip_feedback_tests {
    use super::*;

    fn temp_db() -> (Connection, std::path::PathBuf) {
        let path = std::env::temp_dir().join(format!("moojot-slips-{}.sqlite3", Uuid::new_v4()));
        (init_db(&path).expect("init db"), path)
    }

    fn cleanup(path: &Path) {
        for suffix in ["", "-wal", "-shm"] {
            let mut file = path.as_os_str().to_os_string();
            file.push(suffix);
            let _ = std::fs::remove_file(file);
        }
    }

    /// An unreviewed slip record the parser filed in `detected`, as an import writes it.
    fn slip_record(conn: &Connection, record_id: &str, detected: Option<&str>) {
        slip_record_of_kind(conn, record_id, detected, "spending");
    }

    fn slip_record_of_kind(conn: &Connection, record_id: &str, detected: Option<&str>, kind: &str) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, account_id,
                                  source, parse_status, is_reviewed, created_at, updated_at)
             VALUES (?1, ?2, 42000, 'THB', '2026-12-02', ?3, 'slip_auto', 'ok', 0, 'now', 'now')",
            params![record_id, kind, detected],
        )
        .expect("insert slip record");
        conn.execute(
            "INSERT INTO slips (id, record_id, content_sha256, detected_bank, parsed_at)
             VALUES (?1, ?2, ?3, ?4, '2026-12-02T18:57:00+07:00')",
            params![
                format!("slip-{record_id}"),
                record_id,
                format!("sha-{record_id}"),
                detected
            ],
        )
        .expect("insert slip");
    }

    /// Saves the record again with another wallet, as the record sheet does.
    fn save_wallet(conn: &Connection, record_id: &str, account_id: &str) {
        save_wallet_as(conn, record_id, "spending", account_id);
    }

    fn save_wallet_as(conn: &Connection, record_id: &str, kind: &str, account_id: &str) {
        upsert_record(
            conn,
            &RecordInput {
                out_of_budget: false,
                id: Some(record_id.to_string()),
                kind: kind.into(),
                amount_satang: 42_000,
                local_date: "2026-12-02".into(),
                local_time: Some("18:57".into()),
                account_id: Some(account_id.into()),
                category_id: None,
                payee_raw: Some("GOODSHOP PHARMACY".into()),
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
        .expect("save record");
    }

    fn correction(conn: &Connection, record_id: &str) -> Option<(String, String, String)> {
        conn.query_row(
            "SELECT detected_bank, corrected_to, corrected_at FROM slip_corrections
             WHERE record_id = ?1",
            params![record_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .expect("read correction")
    }

    fn set_corrected_at(conn: &Connection, record_id: &str, at: &str) {
        conn.execute(
            "UPDATE slip_corrections SET corrected_at = ?2 WHERE record_id = ?1",
            params![record_id, at],
        )
        .expect("set corrected_at");
    }

    #[test]
    fn moving_a_slip_to_another_wallet_records_and_undoes_a_correction() {
        let (conn, path) = temp_db();
        slip_record(&conn, "rec-make", Some("kbank"));
        assert_eq!(correction(&conn, "rec-make"), None);

        save_wallet(&conn, "rec-make", "make");
        let (detected, corrected_to, corrected_at) =
            correction(&conn, "rec-make").expect("correction recorded");
        assert_eq!(detected, "kbank");
        assert_eq!(corrected_to, "make");
        assert!(corrected_at.contains('T'), "stored an RFC 3339 instant");

        // Back on the wallet the parser chose: the correction is gone.
        save_wallet(&conn, "rec-make", "kbank");
        assert_eq!(correction(&conn, "rec-make"), None);

        // A slip written before `detected_bank` existed never records one.
        slip_record(&conn, "rec-old", None);
        save_wallet(&conn, "rec-old", "scb");
        assert_eq!(correction(&conn, "rec-old"), None);
        cleanup(&path);
    }

    #[test]
    fn the_card_ignores_a_correction_made_in_this_session() {
        let (conn, path) = temp_db();
        let started = "2026-12-03T09:00:00.000Z";
        slip_record(&conn, "rec-now", Some("kbank"));
        save_wallet(&conn, "rec-now", "make");
        set_corrected_at(&conn, "rec-now", "2026-12-03T09:30:00.000Z");

        let this_session = slip_feedback_prompt(&conn, started).expect("prompt");
        assert!(!this_session.show);
        assert_eq!(this_session.count, 0);

        set_corrected_at(&conn, "rec-now", "2026-12-01T09:30:00.000Z");
        let next_launch = slip_feedback_prompt(&conn, started).expect("prompt");
        assert!(next_launch.show);
        assert_eq!(next_launch.count, 1);
        cleanup(&path);
    }

    #[test]
    fn saving_the_same_correction_again_keeps_its_time() {
        let (conn, path) = temp_db();
        slip_record(&conn, "rec-make", Some("kbank"));
        save_wallet(&conn, "rec-make", "make");
        set_corrected_at(&conn, "rec-make", "2026-12-02T18:57:00.000Z");

        // Saving the record again with the same wallet changes nothing, so the
        // correction is not made to look newer than the card's dismissal.
        save_wallet(&conn, "rec-make", "make");
        let (_, corrected_to, corrected_at) =
            correction(&conn, "rec-make").expect("correction kept");
        assert_eq!(corrected_to, "make");
        assert_eq!(corrected_at, "2026-12-02T18:57:00.000Z");
        cleanup(&path);
    }

    #[test]
    fn an_income_slip_is_never_a_correction() {
        let (conn, path) = temp_db();
        slip_record(&conn, "rec-income", Some("kbank"));
        save_wallet(&conn, "rec-income", "make");
        assert!(correction(&conn, "rec-income").is_some());

        // The person marks it income: the money arrived in their wallet, so the
        // sender's bank differing is expected, and the earlier correction clears.
        save_wallet_as(&conn, "rec-income", "income", "make");
        assert_eq!(correction(&conn, "rec-income"), None);

        // A slip saved as income from the start never records one at all.
        slip_record_of_kind(&conn, "rec-fresh", Some("kbank"), "income");
        save_wallet_as(&conn, "rec-fresh", "income", "make");
        assert_eq!(correction(&conn, "rec-fresh"), None);
        cleanup(&path);
    }

    #[test]
    fn dismiss_hides_the_card_until_a_newer_correction() {
        let (conn, path) = temp_db();
        let started = "2026-12-03T09:00:00.000Z";
        save_setting(
            &conn,
            "slip_feedback_dismissed_at",
            "2026-12-02T09:00:00.000Z",
        )
        .expect("dismiss");

        // A correction after the dismissal but before this launch asks once more.
        slip_record(&conn, "rec-between", Some("kbank"));
        save_wallet(&conn, "rec-between", "make");
        set_corrected_at(&conn, "rec-between", "2026-12-02T12:00:00.000Z");
        let after_dismiss = slip_feedback_prompt(&conn, started).expect("prompt");
        assert!(after_dismiss.show);
        assert_eq!(after_dismiss.count, 1);

        // A correction made after this launch started counts for nothing, so on
        // its own it never brings the card back.
        set_corrected_at(&conn, "rec-between", "2026-12-03T09:30:00.000Z");
        let this_session = slip_feedback_prompt(&conn, started).expect("prompt");
        assert!(!this_session.show);
        assert_eq!(this_session.count, 0);
        cleanup(&path);
    }

    #[test]
    fn send_hides_the_card_for_good() {
        let (conn, path) = temp_db();
        let started = "2026-12-03T09:00:00.000Z";
        slip_record(&conn, "rec-old", Some("kbank"));
        save_wallet(&conn, "rec-old", "make");
        set_corrected_at(&conn, "rec-old", "2026-12-01T09:30:00.000Z");

        slip_feedback_answer(&conn, "send").expect("send");
        assert!(
            setting_value(&conn, "slip_feedback_consent_at")
                .expect("setting")
                .is_some()
        );
        assert!(
            setting_value(&conn, "slip_feedback_dismissed_at")
                .expect("setting")
                .is_none()
        );
        assert!(!slip_feedback_prompt(&conn, started).expect("prompt").show);

        // Even a newer correction never asks again once consent is given.
        slip_record(&conn, "rec-new", Some("kbank"));
        save_wallet(&conn, "rec-new", "make");
        set_corrected_at(&conn, "rec-new", "2026-12-02T09:30:00.000Z");
        assert!(!slip_feedback_prompt(&conn, started).expect("prompt").show);

        assert_eq!(
            slip_feedback_answer(&conn, "later"),
            Err("unknown_slip_feedback_choice".to_string())
        );
        cleanup(&path);
    }

    fn holding_in_kbank(conn: &Connection) -> String {
        crate::holdings::add_holding(
            conn,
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
        .expect("add holding")
    }

    fn buy_input(holding_id: &str, units: &str) -> RecordInput {
        RecordInput {
            out_of_budget: false,
            id: None,
            kind: "transfer".to_string(),
            amount_satang: 30_000,
            local_date: "2026-03-02".to_string(),
            local_time: None,
            account_id: Some("kbank".to_string()),
            category_id: None,
            payee_raw: None,
            note: None,
            tag_ids: Vec::new(),
            recurring_frequency: None,
            pocket_id: None,
            // The backend must ignore both of these and use the holding's Wallet.
            to_account_id: Some("scb".to_string()),
            to_pocket_id: Some("p_client".to_string()),
            to_holding_id: Some(holding_id.to_string()),
            units: Some(units.to_string()),
            counts_as_income: true,
            debts: None,
            payback: None,
            legs: None,
        }
    }

    #[test]
    fn a_buy_is_a_transfer_into_a_holding_and_the_backend_owns_its_target() {
        let (conn, path) = temp_db();
        let holding = holding_in_kbank(&conn);
        let saved = upsert_record(&conn, &buy_input(&holding, "0.5")).expect("save buy");
        assert_eq!(saved.kind, "transfer");
        assert_eq!(saved.to_holding_id.as_deref(), Some(holding.as_str()));
        assert_eq!(saved.units.as_deref(), Some("0.5"));
        assert_eq!(
            saved.to_account_id.as_deref(),
            Some("kbank"),
            "the holding's Wallet is the target"
        );
        assert_eq!(saved.to_pocket_id, None, "the client's pocket is ignored");

        let mut edit = buy_input(&holding, "2");
        edit.id = Some(saved.id.clone());
        let edited = upsert_record(&conn, &edit).expect("edit buy");
        assert_eq!(edited.id, saved.id);
        assert_eq!(edited.units.as_deref(), Some("2"));

        // Units without a target holding are dropped, so a plain transfer stores NULL.
        let mut plain = buy_input(&holding, "1");
        plain.to_holding_id = None;
        plain.to_account_id = Some("scb".to_string());
        plain.to_pocket_id = None;
        plain.kind = "transfer".to_string();
        let plain = upsert_record(&conn, &plain).expect("save plain transfer");
        assert_eq!(plain.to_holding_id, None);
        assert_eq!(plain.units, None);
        cleanup(&path);
    }

    #[test]
    fn buy_validation_codes_are_stable() {
        let (conn, path) = temp_db();
        let holding = holding_in_kbank(&conn);

        let mut input = buy_input(&holding, "0.5");
        input.kind = "spending".to_string();
        assert_eq!(
            upsert_record(&conn, &input).unwrap_err(),
            "buy_kind_invalid"
        );

        assert_eq!(
            upsert_record(&conn, &buy_input("missing", "0.5")).unwrap_err(),
            "unknown_holding"
        );

        for units in ["0", "abc", "", "1,000"] {
            assert_eq!(
                upsert_record(&conn, &buy_input(&holding, units)).unwrap_err(),
                "units_invalid",
                "{units} is not a buy"
            );
        }

        let mut input = buy_input(&holding, "1");
        input.recurring_frequency = Some("monthly".to_string());
        assert_eq!(
            upsert_record(&conn, &input).unwrap_err(),
            "buy_not_recurring"
        );
        cleanup(&path);
    }

    #[test]
    fn a_buy_from_the_holdings_own_wallet_cash_is_not_the_same_slot() {
        let (conn, path) = temp_db();
        let holding = crate::holdings::add_holding(
            &conn,
            &crate::holdings::AddHoldingInput {
                account_id: "bitkub".to_string(),
                asset_class: "crypto".to_string(),
                market: None,
                name: "BTC".to_string(),
                units: "1".to_string(),
                value_satang: Some(10_000),
                cost_satang: None,
            },
        )
        .expect("add holding");
        let mut input = buy_input(&holding, "0.01");
        input.account_id = Some("bitkub".to_string());
        let saved = upsert_record(&conn, &input).expect("buy from the wallet's cash");
        assert_eq!(saved.to_account_id.as_deref(), Some("bitkub"));

        // A plain transfer from a slot to itself is still refused.
        let mut plain = buy_input(&holding, "1");
        plain.to_holding_id = None;
        plain.units = None;
        plain.account_id = Some("kbank".to_string());
        plain.to_account_id = Some("kbank".to_string());
        plain.to_pocket_id = None;
        assert_eq!(
            upsert_record(&conn, &plain).unwrap_err(),
            "transfer_same_slot"
        );
        cleanup(&path);
    }
}
