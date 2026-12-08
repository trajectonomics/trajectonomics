//! Writes the frozen 1.12.0 database fixture (`fixtures/openjot-1.12.0.sql`).
//!
//! The committed fixture was written at commit e157ff478 (OpenJot 1.12.0) and is frozen: a later
//! schema gets a new fixture file, never an overwrite. Run it only to regenerate that file:
//! `OPENJOT_FIXTURE_OUT=<scratch db path> cargo test --lib write_database_fixture -- --ignored`,
//! then dump the database with `python3 -I -c "import sqlite3,sys; c=sqlite3.connect(sys.argv[1]);
//! print('\n'.join(c.iterdump()))" <db>`. All data is synthetic.

use std::path::PathBuf;

use crate::db::init_db;

const BANK_1_QUERY: &str =
    "SELECT id FROM accounts WHERE kind NOT IN ('cash','invest','card') ORDER BY id LIMIT 1";
const BANK_2_QUERY: &str = "SELECT id FROM accounts WHERE kind NOT IN ('cash','invest','card') ORDER BY id LIMIT 1 OFFSET 1";
const INVEST_QUERY: &str = "SELECT id FROM accounts WHERE kind = 'invest' ORDER BY id LIMIT 1";
const CARD_QUERY: &str = "SELECT id FROM accounts WHERE kind = 'card' ORDER BY id LIMIT 1";

#[test]
#[ignore = "writes the frozen fixture; run by hand, see the module docs"]
fn write_database_fixture() {
    let out = PathBuf::from(
        std::env::var("OPENJOT_FIXTURE_OUT").expect("set OPENJOT_FIXTURE_OUT to a scratch db path"),
    );
    let _ = std::fs::remove_file(&out);
    let conn = init_db(&out).expect("init_db on the scratch database");
    let bank1: String = conn.query_row(BANK_1_QUERY, [], |r| r.get(0)).unwrap();
    let bank2: String = conn.query_row(BANK_2_QUERY, [], |r| r.get(0)).unwrap();
    let invest: String = conn.query_row(INVEST_QUERY, [], |r| r.get(0)).unwrap();
    let card: String = conn.query_row(CARD_QUERY, [], |r| r.get(0)).unwrap();
    let sql = FIXTURE_SQL
        .replace("{BANK1}", &bank1)
        .replace("{BANK2}", &bank2)
        .replace("{INVEST}", &invest)
        .replace("{CARD}", &card);
    conn.execute_batch(&sql).expect("fixture rows");
}

const FIXTURE_SQL: &str = r#"
UPDATE accounts SET enabled = 1 WHERE id = '{CARD}';

INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
  VALUES ('cat_custom_0a1b2c3d', 'Pets', 'สัตว์เลี้ยง', 'spending', 'paw', '#abcdef', 0, 16, 0);
INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
  VALUES ('cat_custom_old', 'Old hobby', 'งานอดิเรกเก่า', 'spending', 'star', '#123456', 0, 17, 1);

INSERT INTO tags (id, name, color, disabled, sort_order) VALUES
  ('tag_trip', 'Trip', '#3b82f6', 0, 1),
  ('tag_gift', 'Gift', '#ec4899', 0, 2),
  ('tag_rent', 'ค่าเช่า', '#14b8a6', 0, 3);

INSERT INTO pockets (id, account_id, name, sort_order, archived, created_at, icon, color) VALUES
  ('pocket_emergency', '{BANK1}', 'ออมฉุกเฉิน', 1, 0, '2026-10-01T08:00:00Z', 'piggy-bank', '#22c55e'),
  ('pocket_old', '{BANK1}', 'Old pocket', 2, 1, '2026-09-01T08:00:00Z', NULL, NULL);

INSERT INTO recurring_rules (id, kind, amount_satang, category_id, account_id, note, payee_raw, tag_ids,
    frequency, day_of_month, next_run_date, active, pocket_id, to_account_id, to_pocket_id, counts_as_income)
  VALUES ('rule_rent', 'spending', 800000, 'cat_home', '{BANK1}', 'ค่าเช่า', 'เจ้าของห้อง', '["tag_rent"]',
    'monthly', 1, '2026-12-01', 1, NULL, NULL, NULL, 1);

INSERT INTO records (id, kind, amount_satang, currency, local_date, local_time, account_id, category_id,
    payee_raw, payee_normalized, note, source, parse_status, is_reviewed, category_confirmed,
    recurring_rule_id, created_at, updated_at, adjusts_since, pocket_id, to_account_id, to_pocket_id,
    counts_as_income, out_of_budget, sender_acct_last4, receiver_acct_last4, to_holding_id, units)
VALUES
  ('rec_spend_1', 'spending', 15000, 'THB', '2026-11-03', '10:05', '{BANK1}', 'cat_food',
    'Starbucks สยาม', 'starbucks', NULL, 'slip', 'ok', 1, 1,
    NULL, '2026-11-03T03:05:00Z', '2026-11-03T03:05:00Z', NULL, NULL, NULL, NULL, 1, 0, '4321', NULL, NULL, NULL),
  ('rec_income_1', 'income', 3500000, 'THB', '2026-11-01', NULL, '{BANK1}', 'cat_salary',
    'นายจ้าง', NULL, 'เงินเดือนพฤศจิกายน', 'manual', 'ok', 1, 1,
    NULL, '2026-11-01T02:00:00Z', '2026-11-01T02:00:00Z', NULL, NULL, NULL, NULL, 1, 0, NULL, NULL, NULL, NULL),
  ('rec_transfer_1', 'transfer', 200000, 'THB', '2026-11-05', NULL, '{BANK1}', NULL,
    NULL, NULL, 'ย้ายไปบัญชีอื่น', 'manual', 'ok', 1, 0,
    NULL, '2026-11-05T04:00:00Z', '2026-11-05T04:00:00Z', NULL, NULL, '{BANK2}', NULL, 1, 0, NULL, NULL, NULL, NULL),
  ('rec_buy_1', 'transfer', 1050000, 'THB', '2026-11-10', NULL, '{BANK1}', NULL,
    NULL, NULL, NULL, 'manual', 'ok', 1, 0,
    NULL, '2026-11-10T05:00:00Z', '2026-11-10T05:00:00Z', NULL, NULL, NULL, NULL, 1, 0, NULL, NULL, 'hold_index', '10.5'),
  ('rec_adj_1', 'income', 5000, 'THB', '2026-10-31', NULL, '{BANK1}', NULL,
    NULL, NULL, 'Balance adjustment', 'balance_check', 'ok', 1, 0,
    NULL, '2026-10-31T16:00:00Z', '2026-10-31T16:00:00Z', '2026-10-01', NULL, NULL, NULL, 1, 0, NULL, NULL, NULL, NULL),
  ('rec_rent_posting', 'spending', 800000, 'THB', '2026-11-01', NULL, '{BANK1}', 'cat_home',
    'เจ้าของห้อง', 'เจ้าของห้อง', 'ค่าเช่า', 'recurring', 'ok', 1, 1,
    'rule_rent', '2026-11-01T01:00:00Z', '2026-11-01T01:00:00Z', NULL, NULL, NULL, NULL, 1, 0, NULL, NULL, NULL, NULL),
  ('rec_pocket_1', 'spending', 20000, 'THB', '2026-11-12', '18:30', '{BANK1}', 'cat_other_spend',
    NULL, NULL, NULL, 'pdf_statement', 'ok', 0, 0,
    NULL, '2026-11-12T11:30:00Z', '2026-11-12T11:45:00Z', NULL, 'pocket_emergency', NULL, NULL, 1, 0, '9876', NULL, NULL, NULL),
  ('rec_lent', 'spending', 50000, 'THB', '2026-11-08', NULL, '{BANK1}', 'cat_other_spend',
    'ยืมเพื่อน', NULL, NULL, 'manual', 'ok', 1, 0,
    NULL, '2026-11-08T06:00:00Z', '2026-11-08T06:00:00Z', NULL, NULL, NULL, NULL, 1, 0, NULL, NULL, NULL, NULL),
  ('rec_reimb', 'income', 30000, 'THB', '2026-11-09', NULL, '{BANK1}', 'cat_other_in',
    'คืนเงิน', NULL, NULL, 'manual', 'ok', 1, 0,
    NULL, '2026-11-09T06:00:00Z', '2026-11-09T06:00:00Z', NULL, NULL, NULL, NULL, 1, 0, NULL, NULL, NULL, NULL),
  ('rec_borrowed', 'income', 100000, 'THB', '2026-11-15', NULL, '{BANK1}', 'cat_other_in',
    'ยืมจากเพื่อน', NULL, NULL, 'manual', 'ok', 1, 0,
    NULL, '2026-11-15T06:00:00Z', '2026-11-15T06:00:00Z', NULL, NULL, NULL, NULL, 1, 0, NULL, NULL, NULL, NULL),
  ('rec_pay_1', 'income', 20000, 'THB', '2026-11-20', NULL, '{BANK1}', NULL,
    NULL, NULL, NULL, 'manual', 'ok', 1, 0,
    NULL, '2026-11-20T06:00:00Z', '2026-11-20T06:00:00Z', NULL, NULL, NULL, NULL, 1, 0, NULL, NULL, NULL, NULL),
  ('rec_pay_2', 'spending', 40000, 'THB', '2026-11-25', NULL, '{BANK1}', NULL,
    NULL, NULL, NULL, 'manual', 'ok', 1, 0,
    NULL, '2026-11-25T06:00:00Z', '2026-11-25T06:00:00Z', NULL, NULL, NULL, NULL, 1, 0, NULL, NULL, NULL, NULL);

INSERT INTO record_tags (record_id, tag_id) VALUES
  ('rec_spend_1', 'tag_trip'),
  ('rec_spend_1', 'tag_gift'),
  ('rec_rent_posting', 'tag_rent');

INSERT INTO slips (id, record_id, media_store_id, content_sha256, sending_bank, trans_ref, qr_raw, ocr_text,
    image_path, album_name, detected_bank, parsed_at) VALUES
  ('slip_1', 'rec_spend_1', 'media_1', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    'kbank', 'REF0001', NULL, 'ocr sample', 'slips/slip_1.jpg', 'OpenJot', 'kbank', '2026-11-03T03:06:00Z');

INSERT INTO slip_corrections (record_id, detected_bank, corrected_to, corrected_at)
  VALUES ('rec_spend_1', 'scb', 'kbank', '2026-11-04T03:00:00Z');

INSERT INTO record_claims (claim_key, record_id, amount_satang) VALUES
  ('card:kbank:line-7', 'rec_pocket_1', 20000);

INSERT INTO payee_rules (id, pattern, category_id, kind_override, hit_count) VALUES
  ('pr_thai', 'เซเว่น', 'cat_food', NULL, 2),
  ('pr_custom', 'pet shop', 'cat_custom_0a1b2c3d', NULL, 1);

INSERT INTO budgets (id, scope_type, scope_id, period_type, limit_satang, alert_threshold_pct, active) VALUES
  ('bud_overall', 'overall', NULL, 'monthly', 1500000, 80, 1),
  ('bud_food', 'category', 'cat_food', 'monthly', 400000, 80, 1);

INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at, kept) VALUES
  ('anchor_1', '{BANK1}', NULL, 12345600, '2026-10-31', '2026-10-31T16:30:00Z', 0),
  ('anchor_kept', '{BANK2}', NULL, 500000, '2026-11-01', '2026-11-01T03:00:00Z', 1);

INSERT INTO own_bank_accounts (account_id, last4, pocket_id, seen_count, first_seen_at, taught_by_hand) VALUES
  ('{BANK1}', '4321', NULL, 3, '2026-10-01T08:00:00Z', 0),
  ('{BANK1}', '9876', 'pocket_emergency', 1, '2026-11-12T11:30:00Z', 1);

INSERT INTO holdings (id, account_id, asset_class, market, name, symbol, created_at)
  VALUES ('hold_index', '{INVEST}', 'fund', NULL, 'กองทุนดัชนี', 'IDX', '2026-11-10T05:00:00Z');
INSERT INTO holding_checks (id, holding_id, units, value_satang, cost_satang, local_date, set_at) VALUES
  ('hcheck_1', 'hold_index', '10.5', 1100000, 1000000, '2026-11-10', '2026-11-10T05:00:00Z'),
  ('hcheck_2', 'hold_index', '11', 1150000, NULL, '2026-11-30', '2026-11-30T09:00:00Z');
INSERT INTO instrument_prices (instrument_key, price_thb, price_as_of, fetched_at)
  VALUES ('fund:IDX', '104.50', '2026-11-30', '2026-11-30T09:00:00Z');
INSERT INTO price_feed_files (asset_class, checked_at, body) VALUES ('fund', '2026-11-30T09:00:00Z', '{}');

INSERT INTO people (id, name, contact_key, phone, note, photo_path, archived, created_at) VALUES
  ('person_friend', 'สมชาย ใจดี', 'contact-key-1', '0812345678', 'เพื่อนร่วมงาน', NULL, 0, '2026-11-08T06:00:00Z'),
  ('person_old', 'Alex', NULL, NULL, NULL, 'people/alex.jpg', 1, '2026-09-01T06:00:00Z');

INSERT INTO debts (id, record_id, person_id, kind, amount_satang, forgiven_at, photo_path, created_at) VALUES
  ('debt_lent', 'rec_lent', 'person_friend', 'lent', 50000, NULL, NULL, '2026-11-08T06:00:00Z'),
  ('debt_reimb', 'rec_reimb', 'person_friend', 'reimbursement', 30000, NULL, NULL, '2026-11-09T06:00:00Z'),
  ('debt_borrowed', 'rec_borrowed', 'person_old', 'borrowed', 100000, '2026-11-20T06:00:00Z', 'debts/borrowed.jpg', '2026-11-15T06:00:00Z');
INSERT INTO debt_payments (id, debt_id, record_id, amount_satang, created_at) VALUES
  ('dpay_1', 'debt_lent', 'rec_pay_1', 20000, '2026-11-20T06:00:00Z'),
  ('dpay_2', 'debt_borrowed', 'rec_pay_2', 40000, '2026-11-25T06:00:00Z');

INSERT INTO app_settings (key, value) VALUES
  ('language', 'th'),
  ('ocr_api_key', 'synthetic-test-key');
INSERT INTO activity_log (local_date, slips_synced, records_categorized) VALUES ('2026-11-03', 2, 1);
INSERT INTO scanned_media (media_store_id, scanned_at) VALUES ('media_1', '2026-11-03T03:00:00Z');
INSERT INTO scanned_months (year_month) VALUES ('2026-11');
INSERT INTO intake_receipts (id, secret, kind, record_id, with_image, sent_on, expires_on)
  VALUES ('receipt_1', 'synthetic-secret', 'feedback', NULL, 0, '2026-11-01', '2027-05-01');
"#;
