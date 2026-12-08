//! The sync mapper's refusal paths (`sync-mapper.md`, "Listing" and "Apply rules"). Each test gives the mapper one bad
//! record from a peer, or one bad local row, and asserts what it does with it: the record is held under a reason, flagged
//! under Needs review, skipped in `Listed.skipped` with its code, refused as a value with no canonical form, or a database
//! fault that rolls the page back. A refused record must also leave every synced row as it was (`written_state`).

use rusqlite::{Connection, params};

use super::{
    apply_to, clock, count, empty, field, held_reasons, listed_records, one, sample, state, text,
    with_field,
};
use crate::sync::core::jcs::{JsonValue, MAX_SAFE_INTEGER};
use crate::sync::core::merge::RecordState;
use crate::sync::mapper::columns::columns_of;
use crate::sync::mapper::side;
use crate::sync::mapper::{
    ApplyReport, Skipped, UNPUSHABLE_AMOUNT, UNPUSHABLE_CURRENCY, UNPUSHABLE_PART,
    UNPUSHABLE_TRANSFER, account, adopt_extras, apply, list_records, retry_held,
};
use crate::sync::store;
use crate::sync::tables::SYNCED;

/// Milliseconds after every clock the sample's rows carry, so an incoming field at this clock wins a merge.
const LATER_MS: u64 = 9_000_000_000_000;
/// The `now` the apply tests pass.
const NOW_MS: u64 = 1_800_000_000_000;

/// A clock at `counter` after every clock the sample carries.
fn later(counter: u64) -> String {
    clock(LATER_MS, counter)
}

fn object(members: Vec<(&str, JsonValue)>) -> JsonValue {
    JsonValue::Object(
        members
            .into_iter()
            .map(|(name, value)| (name.to_string(), value))
            .collect(),
    )
}

/// A record of `record_type` and `id` whose fields each carry a clock after the sample's, so each incoming field wins.
fn incoming(record_type: &str, id: &str, fields: Vec<(&str, JsonValue)>) -> RecordState {
    RecordState {
        record_type: record_type.to_string(),
        id: id.to_string(),
        fields: fields
            .into_iter()
            .enumerate()
            .map(|(i, (name, value))| (name.to_string(), (value, later(i as u64 + 1))))
            .collect(),
    }
}

/// A leg of `account_id` for `amount` (THB, as text), with the hint keys given as (key, value) pairs.
fn leg(account_id: &str, amount: &str, hints: &[(&str, &str)]) -> JsonValue {
    let mut members: Vec<(&str, JsonValue)> = vec![
        ("account", text(account_id)),
        ("amount", text(amount)),
        ("currency", text("THB")),
    ];
    members.extend(hints.iter().map(|&(name, value)| (name, text(value))));
    object(members)
}

fn wallet_leg(account_id: &str, amount: &str, kind: &str) -> JsonValue {
    leg(
        account_id,
        amount,
        &[("openjot.role", "wallet"), ("openjot.kind", kind)],
    )
}

fn main_leg(category_id: &str, amount: &str) -> JsonValue {
    leg(category_id, amount, &[("openjot.role", "main")])
}

fn to_leg(account_id: &str, amount: &str) -> JsonValue {
    leg(account_id, amount, &[("openjot.role", "to")])
}

/// The legs of 120.00 spent from bank_test on cat_test: the balanced shape that every refusal starts from.
fn spending_legs() -> JsonValue {
    JsonValue::Array(vec![
        wallet_leg("bank_test", "-120.00", "spending"),
        main_leg("cat_test", "120.00"),
    ])
}

/// A transaction `id` with `legs`, dated and timed correctly, so that only the field a test changes can be wrong.
fn transaction(id: &str, legs: JsonValue) -> RecordState {
    incoming(
        "ledger.transaction",
        id,
        vec![
            ("date", text("2026-01-02")),
            ("time", text("12:30")),
            ("memo", text("lunch")),
            ("payee", text("Shop")),
            ("legs", legs),
            ("tags", JsonValue::Array(Vec::new())),
            ("openjot.claims", JsonValue::Array(Vec::new())),
            ("deleted", JsonValue::Bool(false)),
        ],
    )
}

fn without(mut record: RecordState, name: &str) -> RecordState {
    record.fields.remove(name);
    record
}

/// An empty database holding the sample's accounts, categories, pockets and tags, and no transaction. A transaction
/// built by these tests finds the accounts its legs name.
fn with_accounts() -> Connection {
    let source = sample();
    let mut conn = empty();
    let base: Vec<RecordState> = listed_records(&source)
        .unwrap()
        .into_iter()
        .filter(|record| {
            matches!(record.record_type.as_str(), "ledger.account" | "ledger.tag")
                && !account::is_virtual(&record.id)
        })
        .collect();
    apply_to(&mut conn, &base);
    conn
}

/// Every row of the synced tables and of the sync state, as text. Held records and Needs review flags are left out,
/// because a refusal is meant to change those.
fn written_state(conn: &Connection) -> Vec<(String, Vec<String>)> {
    let mut tables: Vec<String> = SYNCED
        .iter()
        .map(|synced| synced.table.to_string())
        .collect();
    tables.extend(["sync_rows", "sync_field_clocks", "sync_extra_fields"].map(str::to_string));
    tables
        .into_iter()
        .map(|table| {
            let columns: Vec<String> = columns_of(conn, &table)
                .unwrap()
                .into_iter()
                .map(|column| format!("quote(\"{}\")", column.name))
                .collect();
            let sql = format!(
                "SELECT {} FROM \"{table}\" ORDER BY 1",
                columns.join(" || '|' || ")
            );
            let mut stmt = conn.prepare(&sql).unwrap();
            let rows: Vec<String> = stmt
                .query_map([], |row| row.get::<_, String>(0))
                .unwrap()
                .map(Result::unwrap)
                .collect();
            (table, rows)
        })
        .collect()
}

/// Applies `record` to a database from `with_accounts`, and asserts that it is held under `reason`: its held copy and
/// its Needs review flag name the reason, and no synced row changes.
fn assert_held(label: &str, record: RecordState, reason: &str) {
    let (record_type, id) = (record.record_type.clone(), record.id.clone());
    let mut conn = with_accounts();
    let before = written_state(&conn);
    let report = apply_to(&mut conn, &[record]);
    assert_eq!(
        (report.held, report.written, report.skipped),
        (1, 0, 0),
        "{label}: {report:?}"
    );
    assert_eq!(
        held_reasons(&conn),
        vec![format!("{record_type} {id} {reason}")],
        "{label}"
    );
    let flags = side::review_of(&conn, &record_type, &id).unwrap();
    assert!(
        flags.iter().any(|flag| flag == reason),
        "{label}: the flags are {flags:?}"
    );
    assert_eq!(
        written_state(&conn),
        before,
        "{label}: a held record writes no row"
    );
}

// ---------------------------------------------------------------------------------------------------------
// 1. Transactions whose legs cannot be read are held, and the reason names the check that failed.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn a_transaction_whose_legs_cannot_be_read_is_held_with_the_reason_it_fails_on() {
    let cases: Vec<(&str, JsonValue, &str)> = vec![
        (
            "a leg that is not an object",
            JsonValue::Array(vec![text("not a leg"), main_leg("cat_test", "120.00")]),
            "bad-leg",
        ),
        (
            "a leg whose amount is a number",
            JsonValue::Array(vec![
                object(vec![
                    ("account", text("bank_test")),
                    ("amount", JsonValue::Int(-12_000)),
                    ("currency", text("THB")),
                    ("openjot.role", text("wallet")),
                    ("openjot.kind", text("spending")),
                ]),
                main_leg("cat_test", "120.00"),
            ]),
            "bad-leg",
        ),
        (
            "a leg with no currency",
            JsonValue::Array(vec![
                object(vec![
                    ("account", text("bank_test")),
                    ("amount", text("-120.00")),
                    ("openjot.role", text("wallet")),
                    ("openjot.kind", text("spending")),
                ]),
                main_leg("cat_test", "120.00"),
            ]),
            "bad-leg",
        ),
        (
            "a leg in USD",
            JsonValue::Array(vec![
                object(vec![
                    ("account", text("bank_test")),
                    ("amount", text("-120.00")),
                    ("currency", text("USD")),
                    ("openjot.role", text("wallet")),
                    ("openjot.kind", text("spending")),
                ]),
                main_leg("cat_test", "120.00"),
            ]),
            "currency",
        ),
        (
            "an amount with one decimal place",
            JsonValue::Array(vec![
                wallet_leg("bank_test", "-120.5", "spending"),
                main_leg("cat_test", "120.50"),
            ]),
            "bad-amount",
        ),
        (
            "a negative zero",
            JsonValue::Array(vec![
                wallet_leg("bank_test", "-0.00", "spending"),
                main_leg("cat_test", "0.00"),
            ]),
            "bad-amount",
        ),
        (
            "three legs with no roles",
            JsonValue::Array(vec![
                leg("bank_test", "-120.00", &[]),
                leg("cat_test", "120.00", &[]),
                leg("cat_test", "0.00", &[]),
            ]),
            "hintless-legs",
        ),
        (
            "two wallet legs",
            JsonValue::Array(vec![
                wallet_leg("bank_test", "-120.00", "spending"),
                wallet_leg("bank_test", "-120.00", "spending"),
                main_leg("cat_test", "120.00"),
            ]),
            "bad-legs",
        ),
        (
            "no wallet leg",
            JsonValue::Array(vec![
                main_leg("cat_test", "120.00"),
                main_leg("cat_test", "0.00"),
            ]),
            "bad-legs",
        ),
        (
            "a wallet leg with no kind",
            JsonValue::Array(vec![
                leg("bank_test", "-120.00", &[("openjot.role", "wallet")]),
                main_leg("cat_test", "120.00"),
            ]),
            "bad-legs",
        ),
        (
            "a wallet leg of kind refund",
            JsonValue::Array(vec![
                wallet_leg("bank_test", "-120.00", "refund"),
                main_leg("cat_test", "120.00"),
            ]),
            "bad-legs",
        ),
        (
            "a spending wallet leg with a positive amount",
            JsonValue::Array(vec![
                wallet_leg("bank_test", "120.00", "spending"),
                main_leg("cat_test", "-120.00"),
            ]),
            "bad-sign",
        ),
        (
            "a role the mapper does not know",
            JsonValue::Array(vec![
                wallet_leg("bank_test", "-120.00", "spending"),
                main_leg("cat_test", "120.00"),
                leg("cat_test", "0.00", &[("openjot.role", "mystery")]),
            ]),
            "bad-role",
        ),
        (
            "a transfer with no to leg",
            JsonValue::Array(vec![wallet_leg("bank_test", "-120.00", "transfer")]),
            "bad-legs",
        ),
        (
            // It has its `to` leg, so only the main leg can make it refused (review of #1481).
            "a transfer with a main leg",
            JsonValue::Array(vec![
                wallet_leg("bank_test", "-120.00", "transfer"),
                to_leg("pocket_two", "120.00"),
                main_leg("cat_test", "0.00"),
            ]),
            "bad-legs",
        ),
        (
            "a spending with two main legs",
            JsonValue::Array(vec![
                wallet_leg("bank_test", "-120.00", "spending"),
                main_leg("cat_test", "60.00"),
                main_leg("cat_test", "60.00"),
            ]),
            "bad-legs",
        ),
        (
            "a transfer with two to legs",
            JsonValue::Array(vec![
                wallet_leg("bank_test", "-120.00", "transfer"),
                to_leg("pocket_two", "120.00"),
                to_leg("pocket_two", "0.00"),
            ]),
            "bad-legs",
        ),
        (
            "two hint-less wallets, both positive",
            JsonValue::Array(vec![
                leg("bank_test", "10.00", &[]),
                leg("pocket_test", "20.00", &[]),
            ]),
            "bad-sign",
        ),
        (
            "two hint-less categories",
            JsonValue::Array(vec![
                leg("cat_test", "-120.00", &[]),
                leg("cat_test", "120.00", &[]),
            ]),
            "bad-legs",
        ),
        ("legs that are not a list", text("bank_test"), "bad-legs"),
    ];
    for (label, legs, reason) in cases {
        assert_held(label, transaction("rec_bad", legs), reason);
    }
}

#[test]
fn a_transaction_with_a_bad_field_or_legs_that_do_not_balance_is_held_with_the_reason_it_fails_on()
{
    let good = transaction("rec_bad", spending_legs());
    let cases: Vec<(&str, RecordState, &str)> = vec![
        (
            "no legs field",
            without(good.clone(), "legs"),
            "missing:legs",
        ),
        ("no date", without(good.clone(), "date"), "missing:date"),
        (
            "a date that is not a date",
            with_field(&good, "date", text("2026-13-40"), &later(20)),
            "bad-date",
        ),
        (
            "a time that is not a time",
            with_field(&good, "time", text("25:61"), &later(21)),
            "bad-time",
        ),
        (
            "a memo that is a number",
            with_field(&good, "memo", JsonValue::Int(5), &later(22)),
            "bad-field:memo",
        ),
        (
            "a tag that is a number",
            with_field(
                &good,
                "tags",
                JsonValue::Array(vec![JsonValue::Int(1)]),
                &later(23),
            ),
            "bad-tags",
        ),
        (
            "a claim with no amount",
            with_field(
                &good,
                "openjot.claims",
                JsonValue::Array(vec![object(vec![("key", text("stmt-1"))])]),
                &later(24),
            ),
            "bad-claims",
        ),
        (
            "an app field that is a list",
            with_field(
                &good,
                "openjot.payee_normalized",
                JsonValue::Array(vec![text("x")]),
                &later(25),
            ),
            "bad-field:payee_normalized",
        ),
        (
            "legs that do not balance",
            transaction(
                "rec_bad",
                JsonValue::Array(vec![
                    wallet_leg("bank_test", "-120.00", "spending"),
                    main_leg("cat_test", "999.00"),
                ]),
            ),
            "unbalanced",
        ),
    ];
    for (label, record, reason) in cases {
        assert_held(label, record, reason);
    }
}

// ---------------------------------------------------------------------------------------------------------
// 2. Accounts, categories, pockets and tags that cannot be decoded are held, and nothing else changes.
// ---------------------------------------------------------------------------------------------------------

fn bank_fields() -> Vec<(&'static str, JsonValue)> {
    vec![
        ("name", text("New bank")),
        (
            "names",
            object(vec![("en", text("New bank")), ("th", text("ธนาคารใหม่"))]),
        ),
        ("kind", text("bank")),
        ("type", text("asset")),
        ("display", object(vec![("color", text("#abcdef"))])),
        ("currency", text("THB")),
        ("deleted", JsonValue::Bool(false)),
    ]
}

/// `fields` with `name` set to `value`, replacing it when it is there.
fn set(
    mut fields: Vec<(&'static str, JsonValue)>,
    name: &'static str,
    value: JsonValue,
) -> Vec<(&'static str, JsonValue)> {
    fields.retain(|(key, _)| *key != name);
    fields.push((name, value));
    fields
}

fn drop_field(
    mut fields: Vec<(&'static str, JsonValue)>,
    name: &'static str,
) -> Vec<(&'static str, JsonValue)> {
    fields.retain(|(key, _)| *key != name);
    fields
}

#[test]
fn a_transaction_field_of_the_wrong_shape_is_held_with_the_field_it_names() {
    let good = transaction("rec_bad", spending_legs());
    let cases: Vec<(&str, RecordState, &str)> = vec![
        (
            "tags that are not a list",
            with_field(&good, "tags", text("tag_test"), &later(70)),
            "bad-tags",
        ),
        (
            "claims that are not a list",
            with_field(&good, "openjot.claims", text("stmt-1"), &later(71)),
            "bad-claims",
        ),
        (
            "a time that is a number",
            with_field(&good, "time", JsonValue::Int(1230), &later(72)),
            "bad-field:time",
        ),
        (
            "a payee that is a number",
            with_field(&good, "payee", JsonValue::Int(7), &later(73)),
            "bad-field:payee",
        ),
    ];
    for (label, record, reason) in cases {
        assert_held(label, record, reason);
    }
}

#[test]
fn an_account_category_or_pocket_or_tag_that_cannot_be_decoded_is_held_with_the_reason_it_fails_on()
{
    let cases: Vec<(&str, RecordState, &str)> = vec![
        (
            "an account with no kind",
            incoming(
                "ledger.account",
                "acct_new",
                drop_field(bank_fields(), "kind"),
            ),
            "missing:kind",
        ),
        (
            "an account of kind crypto",
            incoming(
                "ledger.account",
                "acct_new",
                set(bank_fields(), "kind", text("crypto")),
            ),
            "bad-kind",
        ),
        (
            "a bank with a liability type",
            incoming(
                "ledger.account",
                "acct_new",
                set(bank_fields(), "type", text("liability")),
            ),
            "bad-type",
        ),
        (
            "an account with no colour",
            incoming(
                "ledger.account",
                "acct_new",
                set(bank_fields(), "display", object(Vec::new())),
            ),
            "missing:color",
        ),
        (
            "an account whose display is text",
            incoming(
                "ledger.account",
                "acct_new",
                set(bank_fields(), "display", text("red")),
            ),
            "bad-display",
        ),
        (
            "an account in USD",
            incoming(
                "ledger.account",
                "acct_new",
                set(bank_fields(), "currency", text("USD")),
            ),
            "currency",
        ),
        (
            "an account with no name",
            incoming(
                "ledger.account",
                "acct_new",
                drop_field(drop_field(bank_fields(), "name"), "names"),
            ),
            "missing:name",
        ),
        (
            "a category of type transfer",
            incoming(
                "ledger.account",
                "cat_test",
                vec![("type", text("transfer"))],
            ),
            "bad-type",
        ),
        (
            "a category with no icon",
            incoming(
                "ledger.account",
                "cat_test",
                vec![("display", object(vec![("color", text("#222222"))]))],
            ),
            "missing:icon",
        ),
        (
            "a pocket with no name",
            incoming(
                "ledger.account",
                "pocket_new",
                vec![
                    ("parent", text("bank_test")),
                    ("type", text("asset")),
                    ("currency", text("THB")),
                    ("deleted", JsonValue::Bool(false)),
                ],
            ),
            "missing:name",
        ),
        (
            "a pocket whose archived flag is a number",
            incoming(
                "ledger.account",
                "pocket_test",
                vec![("archived", JsonValue::Int(1))],
            ),
            "bad-field:archived",
        ),
        (
            "a tag whose display is text",
            incoming("ledger.tag", "tag_test", vec![("display", text("red"))]),
            "bad-display",
        ),
        (
            "a tag with no name",
            incoming(
                "ledger.tag",
                "tag_new",
                vec![("display", object(vec![("color", text("#000000"))]))],
            ),
            "missing:name",
        ),
    ];
    for (label, record, reason) in cases {
        assert_held(label, record, reason);
    }
}

#[test]
fn a_category_whose_colour_or_archived_flag_is_wrong_is_held() {
    let cases: Vec<(&str, RecordState, &str)> = vec![
        (
            "a category with no colour",
            incoming(
                "ledger.account",
                "cat_test",
                vec![("display", object(vec![("icon", text("star"))]))],
            ),
            "missing:color",
        ),
        (
            "a category whose archived flag is a number",
            incoming(
                "ledger.account",
                "cat_test",
                vec![("archived", JsonValue::Int(1))],
            ),
            "bad-field:archived",
        ),
    ];
    for (label, record, reason) in cases {
        assert_held(label, record, reason);
    }
}

#[test]
fn an_own_bank_account_or_a_person_the_mapper_cannot_place_is_held_under_its_own_reason() {
    let stamp = text("2026-01-01T00:00:00.000Z");
    assert_held(
        "an own bank account whose key is not a list",
        incoming(
            "openjot.account-number",
            "not-a-list",
            vec![
                ("openjot.first_seen_at", stamp.clone()),
                ("deleted", JsonValue::Bool(false)),
            ],
        ),
        "bad-id",
    );
    assert_held(
        "an own bank account whose key has one part",
        incoming(
            "openjot.account-number",
            "[\"bank_test\"]",
            vec![
                ("openjot.first_seen_at", stamp.clone()),
                ("deleted", JsonValue::Bool(false)),
            ],
        ),
        "bad-id",
    );
    assert_held(
        "a person with no name",
        incoming(
            "openjot.person",
            "person_new",
            vec![
                ("openjot.created_at", stamp),
                ("deleted", JsonValue::Bool(false)),
            ],
        ),
        "missing:name",
    );
}

#[test]
fn a_record_the_database_refuses_is_held_with_the_constraint_message() {
    // `records.source` is NOT NULL with a default, so an explicit null is a value the table refuses.
    let refused = with_field(
        &transaction("rec_bad", spending_legs()),
        "openjot.source",
        JsonValue::Null,
        &later(33),
    );
    let mut conn = with_accounts();
    let before = written_state(&conn);
    let report = apply_to(&mut conn, &[refused]);
    assert_eq!((report.held, report.written), (1, 0), "{report:?}");
    let held = side::held_records(&conn).unwrap();
    assert_eq!(held.len(), 1, "the record is held once");
    assert!(
        held[0]
            .reason
            .starts_with("constraint: NOT NULL constraint failed"),
        "the reason is {}",
        held[0].reason
    );
    assert_eq!(
        written_state(&conn),
        before,
        "the refused row wrote nothing"
    );
}

#[test]
fn a_child_write_the_database_refuses_rolls_the_row_back_to_its_savepoint() {
    // The row's upsert succeeds and its claim insert fails, so only the savepoint can undo the row.
    let claimed = with_field(
        &transaction("rec_claimed", spending_legs()),
        "openjot.claims",
        JsonValue::Array(vec![object(vec![
            ("amount", JsonValue::Int(500)),
            ("key", text("stmt-1")),
        ])]),
        &later(34),
    );
    let mut conn = with_accounts();
    conn.execute_batch(
        "CREATE TRIGGER refuse_claims BEFORE INSERT ON record_claims
           BEGIN SELECT RAISE(ABORT, 'probe'); END;",
    )
    .unwrap();
    let before = written_state(&conn);
    let report = apply_to(&mut conn, &[claimed]);
    assert_eq!((report.held, report.written), (1, 0), "{report:?}");
    let held = side::held_records(&conn).unwrap();
    assert_eq!(held.len(), 1, "the record is held once");
    assert!(
        held[0].reason.starts_with("constraint: probe"),
        "the reason is {}",
        held[0].reason
    );
    assert_eq!(
        written_state(&conn),
        before,
        "the savepoint rolled the row back with its failed claim"
    );
}

// ---------------------------------------------------------------------------------------------------------
// 3. Values with no canonical form and clocks out of format are refused as invalid (`sync-mapper.md`, "Apply rules").
// ---------------------------------------------------------------------------------------------------------

#[test]
fn a_value_with_no_canonical_form_or_a_clock_out_of_format_is_refused_as_invalid() {
    let base = transaction("rec_bad", spending_legs());
    let cases: Vec<(&str, RecordState)> = vec![
        (
            "a lone surrogate in the memo",
            with_field(
                &base,
                "memo",
                JsonValue::IllFormed(vec![0x68, 0xD800]),
                &later(30),
            ),
        ),
        (
            "a float in the memo",
            with_field(&base, "memo", JsonValue::Float(1.5), &later(31)),
        ),
        (
            "an integer one past the safe range",
            with_field(
                &base,
                "openjot.payee_normalized",
                JsonValue::Int(MAX_SAFE_INTEGER + 1),
                &later(32),
            ),
        ),
        (
            "a clock out of format",
            with_field(&base, "memo", text("lunch"), "not-a-clock"),
        ),
    ];
    for (label, record) in cases {
        let mut conn = with_accounts();
        let before = written_state(&conn);
        let report = apply_to(&mut conn, &[record]);
        assert_eq!(
            (report.skipped, report.held, report.written),
            (1, 0, 0),
            "{label}: {report:?}"
        );
        assert_eq!(
            side::review_of(&conn, "ledger.transaction", "rec_bad").unwrap(),
            vec!["invalid".to_string()],
            "{label}: the record is flagged invalid"
        );
        assert!(
            side::held_records(&conn).unwrap().is_empty(),
            "{label}: nothing is held"
        );
        assert_eq!(written_state(&conn), before, "{label}: nothing is written");
    }
}

#[test]
fn the_safe_integer_range_is_exactly_plus_or_minus_two_to_the_53_minus_one() {
    let memo = |value: JsonValue| RecordState {
        record_type: "ledger.transaction".to_string(),
        id: "rec".to_string(),
        fields: [("memo".to_string(), (value, later(1)))]
            .into_iter()
            .collect(),
    };
    assert!(side::has_canonical_form(&memo(JsonValue::Int(
        MAX_SAFE_INTEGER
    ))));
    assert!(side::has_canonical_form(&memo(JsonValue::Int(
        -MAX_SAFE_INTEGER
    ))));
    assert!(!side::has_canonical_form(&memo(JsonValue::Int(
        MAX_SAFE_INTEGER + 1
    ))));
    assert!(!side::has_canonical_form(&memo(JsonValue::Int(
        -MAX_SAFE_INTEGER - 1
    ))));
    assert!(!side::has_canonical_form(&memo(JsonValue::Float(0.5))));
    assert!(!side::has_canonical_form(&memo(JsonValue::Array(vec![
        JsonValue::Float(0.5)
    ]))));
    assert!(!side::has_canonical_form(&memo(JsonValue::IllFormed(
        vec![0xD800]
    ))));
    assert!(side::has_canonical_form(&memo(JsonValue::Str(
        "ok".to_string()
    ))));
}

#[test]
fn a_garbled_version_leaves_the_held_copy_and_the_row_as_they_were() {
    let mut conn = with_accounts();
    let hintless = JsonValue::Array(vec![
        leg("bank_test", "-120.00", &[]),
        leg("cat_test", "120.00", &[]),
        leg("cat_test", "0.00", &[]),
    ]);
    let held_copy = transaction("rec_hold", hintless);
    apply_to(
        &mut conn,
        &[held_copy.clone(), transaction("rec_spend", spending_legs())],
    );
    assert_eq!(
        held_reasons(&conn),
        vec!["ledger.transaction rec_hold hintless-legs".to_string()]
    );
    let held_before = side::held_records(&conn).unwrap();
    let rows_before = written_state(&conn);

    let garbled = vec![
        with_field(&held_copy, "memo", text("changed"), "not-a-clock"),
        with_field(
            &transaction("rec_spend", spending_legs()),
            "memo",
            text("changed"),
            "not-a-clock",
        ),
    ];
    let report = apply_to(&mut conn, &garbled);
    assert_eq!(report.skipped, 2, "{report:?}");
    assert_eq!(
        side::held_records(&conn).unwrap(),
        held_before,
        "the held copy stays as it was"
    );
    assert_eq!(written_state(&conn), rows_before, "the row stays as it was");
    for id in ["rec_hold", "rec_spend"] {
        assert!(
            side::review_of(&conn, "ledger.transaction", id)
                .unwrap()
                .contains(&"invalid".to_string()),
            "{id} is flagged invalid"
        );
    }
}

// ---------------------------------------------------------------------------------------------------------
// 4. Clashes, unmapped records and virtual accounts.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn an_equal_clock_clash_keeps_the_greater_value_and_flags_the_field() {
    let records = listed_records(&sample()).unwrap();
    let spend = one(&records, "ledger.transaction", "rec_spend");
    // The clash is on the clock the sample gave the memo, so the incoming memo carries that same clock.
    let memo_clock = field(&spend, "memo").1.clone();
    let mut conn = empty();
    apply_to(&mut conn, &records);
    let memo = |conn: &Connection| {
        field(&state(conn, "ledger.transaction", "rec_spend"), "memo")
            .0
            .clone()
    };
    let flags =
        |conn: &Connection| side::review_of(conn, "ledger.transaction", "rec_spend").unwrap();

    // "zebra" sorts after "lunch", so it wins the clash, and the clash is flagged.
    apply_to(
        &mut conn,
        &[with_field(&spend, "memo", text("zebra"), &memo_clock)],
    );
    assert_eq!(memo(&conn), text("zebra"));
    assert_eq!(flags(&conn), vec!["same-clock:memo".to_string()]);

    // "Alpha" sorts before "zebra", so the stored value stays, and the clash is flagged again.
    apply_to(
        &mut conn,
        &[with_field(&spend, "memo", text("Alpha"), &memo_clock)],
    );
    assert_eq!(memo(&conn), text("zebra"));
    assert_eq!(flags(&conn), vec!["same-clock:memo".to_string()]);
}

#[test]
fn a_zero_amount_transaction_is_written_and_flagged_zero_leg() {
    let mut conn = with_accounts();
    let legs = JsonValue::Array(vec![
        wallet_leg("bank_test", "0.00", "spending"),
        main_leg("cat_test", "0.00"),
    ]);
    let report = apply_to(&mut conn, &[transaction("rec_zero", legs)]);
    assert_eq!((report.written, report.held), (1, 0), "{report:?}");
    assert_eq!(
        count(&conn, "records"),
        1,
        "the zero transaction is written"
    );
    assert_eq!(
        side::review_of(&conn, "ledger.transaction", "rec_zero").unwrap(),
        vec!["zero-leg".to_string()]
    );
}

#[test]
fn an_account_of_a_type_the_mapper_does_not_map_is_held_unmapped_and_sent_back_whole() {
    let equity = incoming(
        "ledger.account",
        "acct_equity",
        vec![
            ("name", text("Equity")),
            ("type", text("equity")),
            ("currency", text("THB")),
            ("deleted", JsonValue::Bool(false)),
        ],
    );
    let mut conn = with_accounts();
    let before = written_state(&conn);
    let report = apply_to(&mut conn, std::slice::from_ref(&equity));
    assert_eq!(report.held, 1, "{report:?}");
    assert_eq!(
        held_reasons(&conn),
        vec!["ledger.account acct_equity unmapped".to_string()]
    );
    assert_eq!(written_state(&conn), before, "no account row is written");
    assert_eq!(
        one(
            &listed_records(&conn).unwrap(),
            "ledger.account",
            "acct_equity"
        ),
        equity,
        "the held record is sent back as it was pulled"
    );
}

#[test]
fn a_peer_cannot_overwrite_a_virtual_account() {
    let mut conn = with_accounts();
    let before = written_state(&conn);
    let fake = incoming(
        "ledger.account",
        account::NO_WALLET,
        vec![
            ("name", text("Hacked")),
            ("type", text("asset")),
            ("currency", text("THB")),
            ("deleted", JsonValue::Bool(false)),
        ],
    );
    let report = apply_to(&mut conn, &[fake]);
    assert_eq!(
        report,
        ApplyReport::default(),
        "a virtual account is never written, held or flagged"
    );
    assert_eq!(written_state(&conn), before, "no row changes");
    assert_eq!(held_reasons(&conn), Vec::<String>::new());
    let listed = listed_records(&conn).unwrap();
    assert_eq!(
        field(&one(&listed, "ledger.account", account::NO_WALLET), "name").0,
        text("No wallet"),
        "the listing still names the virtual account as the mapper does"
    );
}

#[test]
fn a_local_row_that_cannot_be_listed_is_overwritten_by_the_pulled_version() {
    let mut conn = sample();
    conn.execute_batch(
        "INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('rec_huge', 'spending', 9007199254740992, '2026-01-10', 'bank_test', 'cat_test', 'x', 'x');",
    )
    .unwrap();
    let listed = list_records(&conn).unwrap();
    assert!(
        listed.skipped.iter().any(|skip| skip.id == "rec_huge"),
        "the local row cannot be listed: {:?}",
        listed.skipped
    );
    let report = apply_to(&mut conn, &[transaction("rec_huge", spending_legs())]);
    assert_eq!(report.written, 1, "{report:?}");
    let amount: i64 = conn
        .query_row(
            "SELECT amount_satang FROM records WHERE id = 'rec_huge'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(
        amount, 12_000,
        "the pulled amount replaces the local one, which was never pushed"
    );
    assert_eq!(held_reasons(&conn), Vec::<String>::new());
}

// ---------------------------------------------------------------------------------------------------------
// 5. Deletes, waiting records and database faults.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn a_delete_whose_legs_cannot_be_read_is_still_written_as_a_tombstone() {
    let hintless = JsonValue::Array(vec![
        leg("bank_test", "-120.00", &[]),
        leg("cat_test", "120.00", &[]),
        leg("cat_test", "0.00", &[]),
    ]);
    let deleted = with_field(
        &transaction("rec_gone", hintless),
        "deleted",
        JsonValue::Bool(true),
        &later(60),
    );
    let mut conn = with_accounts();
    let report = apply_to(&mut conn, &[deleted]);
    assert_eq!((report.written, report.held), (1, 0), "{report:?}");
    assert_eq!(held_reasons(&conn), Vec::<String>::new(), "nothing is held");
    assert_eq!(count(&conn, "records"), 0, "no live row is written");
    let tombstones: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_rows WHERE tbl = 'records' AND row_id = 'rec_gone' AND deleted = 1",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(tombstones, 1, "the delete is kept as a tombstone");
}

/// The mapper writes this tombstone from the delete's merged values, but the legs it could not read leave the tombstone's
/// kind and amount null, so the ledger fields cannot be encoded. `list_records` still lists the tombstone, with the fields it
/// can encode, and never skips it. `apply` treats the tombstone as present, so an older live copy pulled afterwards merges
/// into it and the record stays deleted (`sync-mapper.md`, "Listing" and "Apply rules").
#[test]
fn a_tombstone_written_for_an_unreadable_delete_is_listed_as_a_tombstone() {
    let hintless = JsonValue::Array(vec![
        leg("bank_test", "-120.00", &[]),
        leg("cat_test", "120.00", &[]),
        leg("cat_test", "0.00", &[]),
    ]);
    let deleted = with_field(
        &transaction("rec_gone", hintless),
        "deleted",
        JsonValue::Bool(true),
        &later(60),
    );
    let mut conn = with_accounts();
    apply_to(&mut conn, &[deleted]);
    let listed = list_records(&conn).unwrap();
    assert!(
        !listed.skipped.iter().any(|skip| skip.id == "rec_gone"),
        "the tombstone is skipped: {:?}",
        listed.skipped
    );
    let gone = one(&listed.records, "ledger.transaction", "rec_gone");
    assert_eq!(field(&gone, "deleted").0, JsonValue::Bool(true));

    // A copy the phone had before the delete, with readable legs and an older clock, is pulled afterwards. The tombstone
    // is present to `apply`, so the merge keeps the delete and no live row comes back.
    let readable = JsonValue::Array(vec![
        leg("bank_test", "-120.00", &[]),
        leg("cat_test", "120.00", &[]),
    ]);
    let older_live = with_field(
        &transaction("rec_gone", readable),
        "deleted",
        JsonValue::Bool(false),
        &later(1),
    );
    apply_to(&mut conn, &[older_live]);
    let live_rows: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM records WHERE id = 'rec_gone'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(
        live_rows, 0,
        "the older live copy does not bring the row back"
    );
    let relisted = listed_records(&conn).unwrap();
    let still_gone = one(&relisted, "ledger.transaction", "rec_gone");
    assert_eq!(
        field(&still_gone, "deleted").0,
        JsonValue::Bool(true),
        "the record stays deleted"
    );
}

#[test]
fn a_transaction_waiting_on_a_category_is_written_once_that_category_arrives() {
    let mut conn = with_accounts();
    let waiting = JsonValue::Array(vec![
        leg("bank_test", "-120.00", &[]),
        leg("cat_ghost", "120.00", &[]),
    ]);
    let report = apply_to(&mut conn, &[transaction("rec_wait", waiting)]);
    assert_eq!(report.held, 1, "{report:?}");
    let (reason, waiting_on): (String, Option<String>) = conn
        .query_row(
            "SELECT reason, waiting_on FROM sync_held_records WHERE record_id = 'rec_wait'",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();
    assert_eq!(reason, "missing-account");
    assert_eq!(
        waiting_on.as_deref(),
        Some("cat_ghost"),
        "it waits on the category"
    );

    // The category arrives under its id: a copy of cat_test.
    let source = one(
        &listed_records(&sample()).unwrap(),
        "ledger.account",
        "cat_test",
    );
    let cat_ghost = RecordState {
        id: "cat_ghost".to_string(),
        ..source
    };
    apply_to(&mut conn, &[cat_ghost]);

    let tx = conn.transaction().unwrap();
    let retried = retry_held(&tx, NOW_MS).unwrap();
    tx.commit().unwrap();
    assert_eq!((retried.written, retried.held), (1, 0), "{retried:?}");
    let category: String = conn
        .query_row(
            "SELECT category_id FROM records WHERE id = 'rec_wait'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(category, "cat_ghost");
    assert_eq!(held_reasons(&conn), Vec::<String>::new());
}

#[test]
fn a_transaction_naming_a_tag_this_phone_lacks_is_written_without_it_and_sent_back_whole() {
    let mut conn = with_accounts();
    let tags = JsonValue::Array(vec![text("tag_test"), text("tag_ghost")]);
    let tagged = with_field(
        &transaction("rec_tagged", spending_legs()),
        "tags",
        tags.clone(),
        &later(70),
    );
    let report = apply_to(&mut conn, &[tagged]);
    assert_eq!((report.written, report.held), (1, 0), "{report:?}");
    let rows: Vec<String> = conn
        .prepare("SELECT tag_id FROM record_tags WHERE record_id = 'rec_tagged' ORDER BY tag_id")
        .unwrap()
        .query_map([], |row| row.get::<_, String>(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(
        rows,
        ["tag_test"],
        "the tag this phone does not hold is left out of the rows"
    );
    let listed = listed_records(&conn).unwrap();
    assert_eq!(
        field(&one(&listed, "ledger.transaction", "rec_tagged"), "tags").0,
        tags,
        "its tags shadow keeps the whole list, so the record goes back out with both tags"
    );
}

#[test]
fn a_database_fault_fails_the_page_and_its_writes_roll_back() {
    let records = listed_records(&sample()).unwrap();
    let mut conn = empty();
    apply_to(&mut conn, &records);
    let before = written_state(&conn);
    let spend = one(&records, "ledger.transaction", "rec_spend");
    let edited = with_field(&spend, "memo", text("changed"), &later(50));

    // Without its review table the mapper cannot flag anything: a fault, not a refusal.
    conn.execute_batch("DROP TABLE sync_review").unwrap();
    let tx = conn.transaction().unwrap();
    let error = apply(&tx, &[edited], NOW_MS).unwrap_err();
    let memo: Option<String> = tx
        .query_row(
            "SELECT note FROM records WHERE id = 'rec_spend'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(
        memo.as_deref(),
        Some("changed"),
        "the memo was written before the fault"
    );
    drop(tx);
    assert!(
        error.contains("sync_review"),
        "the fault names its table: {error}"
    );
    assert_eq!(
        written_state(&conn),
        before,
        "the memo written before the fault rolled back with the page"
    );
}

// ---------------------------------------------------------------------------------------------------------
// 6. Listing skips the rows it cannot write, and corrupt local state fails loudly.
// ---------------------------------------------------------------------------------------------------------

#[test]
fn list_records_skips_each_row_whose_currency_transfer_or_parts_cannot_be_written() {
    let conn = sample();
    conn.execute_batch(
        "INSERT INTO records (id, kind, amount_satang, currency, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('rec_cur', 'spending', 500, 'XYZ', '2026-01-10', 'bank_test', 'cat_test', 'x', 'x');
         INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('rec_xfer', 'transfer', 500, '2026-01-10', 'bank_test', 'cat_test', 'x', 'x');
         INSERT INTO record_legs (record_id, position, kind, category_id, amount_satang)
           VALUES ('rec_xfer', 0, 'category', 'cat_test', 100);
         INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('rec_nocat', 'spending', 500, '2026-01-10', 'bank_test', 'cat_test', 'x', 'x');
         INSERT INTO record_legs (record_id, position, kind, category_id, amount_satang)
           VALUES ('rec_nocat', 0, 'category', NULL, 100);
         INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('rec_badpart', 'spending', 500, '2026-01-10', 'bank_test', 'cat_test', 'x', 'x');
         INSERT INTO record_legs (record_id, position, kind, category_id, amount_satang)
           VALUES ('rec_badpart', 0, 'mystery', NULL, 100);
         INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('rec_bigpart', 'spending', 500, '2026-01-10', 'bank_test', 'cat_test', 'x', 'x');
         INSERT INTO record_legs (record_id, position, kind, category_id, amount_satang)
           VALUES ('rec_bigpart', 0, 'category', 'cat_test', 9007199254740992);",
    )
    .unwrap();
    let listed = list_records(&conn).unwrap();
    let skip = |id: &str, reason: &'static str| Skipped {
        table: "records",
        id: id.to_string(),
        reason,
    };
    let mut skipped = listed.skipped.clone();
    skipped.sort_by(|a, b| a.id.cmp(&b.id));
    assert_eq!(
        skipped,
        vec![
            skip("rec_badpart", UNPUSHABLE_PART),
            skip("rec_bigpart", UNPUSHABLE_AMOUNT),
            skip("rec_cur", UNPUSHABLE_CURRENCY),
            skip("rec_nocat", UNPUSHABLE_PART),
            skip("rec_xfer", UNPUSHABLE_TRANSFER),
        ],
        "each row names the check it fails"
    );
    assert!(
        !listed
            .records
            .iter()
            .any(|r| skipped.iter().any(|s| s.id == r.id)),
        "no skipped row is pushed"
    );
    assert!(
        listed.records.iter().any(|r| r.id == "rec_spend"),
        "the other rows are still listed"
    );
}

#[test]
fn an_extra_whose_value_has_no_sql_form_is_not_adopted_and_is_flagged() {
    let mut conn = sample();
    conn.execute_batch(
        "ALTER TABLE records ADD COLUMN reviewer_list TEXT;
         ALTER TABLE records ADD COLUMN reviewer_map TEXT;",
    )
    .unwrap();
    store::install(&conn).unwrap();
    let extras = [
        ("openjot.reviewer_list", "[\"a\"]"),
        ("openjot.reviewer_map", "{\"a\":1}"),
    ];
    for (i, (name, value)) in extras.into_iter().enumerate() {
        conn.execute(
            "INSERT INTO sync_extra_fields (record_type, record_id, field, value, hlc)
             VALUES ('ledger.transaction', 'rec_spend', ?1, ?2, ?3)",
            params![name, value, clock(LATER_MS, 80 + i as u64)],
        )
        .unwrap();
    }
    let tx = conn.transaction().unwrap();
    assert_eq!(
        adopt_extras(&tx).unwrap(),
        0,
        "a list and a map have no column value"
    );
    tx.commit().unwrap();
    let kept: Vec<String> = conn
        .prepare(
            "SELECT field FROM sync_extra_fields WHERE record_id = 'rec_spend' AND field LIKE 'openjot.reviewer%' ORDER BY field",
        )
        .unwrap()
        .query_map([], |row| row.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(kept, ["openjot.reviewer_list", "openjot.reviewer_map"]);
    assert_eq!(
        side::review_of(&conn, "ledger.transaction", "rec_spend").unwrap(),
        vec!["adopt-failed".to_string()]
    );
    let list: Option<String> = conn
        .query_row(
            "SELECT reviewer_list FROM records WHERE id = 'rec_spend'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(list, None, "the column stays empty");
}

#[test]
fn an_extra_on_a_row_that_is_gone_is_not_adopted_and_is_not_flagged() {
    let mut conn = sample();
    conn.execute_batch("ALTER TABLE records ADD COLUMN reviewer_seen TEXT;")
        .unwrap();
    store::install(&conn).unwrap();
    conn.execute_batch(
        "INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('rec_gone', 'spending', 100, '2026-01-10', 'bank_test', 'cat_test', 'x', 'x');
         DELETE FROM records WHERE id = 'rec_gone';",
    )
    .unwrap();
    conn.execute(
        "INSERT INTO sync_extra_fields (record_type, record_id, field, value, hlc)
         VALUES ('ledger.transaction', 'rec_gone', 'openjot.reviewer_seen', '\"yes\"', ?1)",
        params![clock(LATER_MS, 95)],
    )
    .unwrap();
    let tx = conn.transaction().unwrap();
    assert_eq!(
        adopt_extras(&tx).unwrap(),
        0,
        "a deleted row adopts nothing"
    );
    tx.commit().unwrap();
    let kept: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_extra_fields WHERE record_id = 'rec_gone'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(kept, 1, "the value stays an extra");
    assert_eq!(
        side::review_of(&conn, "ledger.transaction", "rec_gone").unwrap(),
        Vec::<String>::new(),
        "and nothing is flagged"
    );
}

#[test]
fn a_corrupt_extra_field_fails_the_listing_rather_than_dropping_the_field() {
    let conn = sample();
    conn.execute(
        "INSERT INTO sync_extra_fields (record_type, record_id, field, value, hlc)
         VALUES ('ledger.transaction', 'rec_spend', 'x-future', 'not json', ?1)",
        params![clock(LATER_MS, 90)],
    )
    .unwrap();
    let error = list_records(&conn).unwrap_err();
    assert!(
        error.contains("an extra field x-future of ledger.transaction rec_spend is not JSON"),
        "{error}"
    );
}

#[test]
fn a_corrupt_held_record_fails_the_listing() {
    let conn = sample();
    conn.execute(
        "INSERT INTO sync_held_records (record_type, record_id, state, reason, waiting_on)
         VALUES ('ledger.transaction', 'rec_bad', 'not json', 'unbalanced', NULL)",
        [],
    )
    .unwrap();
    let error = list_records(&conn).unwrap_err();
    assert!(error.contains("a held record is not JSON"), "{error}");
}

#[test]
fn a_held_record_that_is_not_a_record_fails_the_listing() {
    let conn = sample();
    conn.execute(
        "INSERT INTO sync_held_records (record_type, record_id, state, reason, waiting_on)
         VALUES ('ledger.transaction', 'rec_bad', '{}', 'unbalanced', NULL)",
        [],
    )
    .unwrap();
    let error = list_records(&conn).unwrap_err();
    assert!(error.contains("a held record is malformed"), "{error}");
}

#[test]
fn a_corrupt_tombstone_fails_the_listing() {
    let conn = sample();
    conn.execute_batch(
        "INSERT INTO records (id, kind, amount_satang, local_date, account_id, category_id, created_at, updated_at)
           VALUES ('rec_tomb', 'spending', 100, '2026-01-10', 'bank_test', 'cat_test', 'x', 'x');
         DELETE FROM records WHERE id = 'rec_tomb';",
    )
    .unwrap();
    conn.execute(
        "UPDATE sync_rows SET tombstone = '[1]' WHERE tbl = 'records' AND row_id = 'rec_tomb'",
        [],
    )
    .unwrap();
    let error = list_records(&conn).unwrap_err();
    assert!(
        error.contains("the tombstone of records rec_tomb is not an object"),
        "{error}"
    );
    conn.execute(
        "UPDATE sync_rows SET tombstone = '{\"kind\":[1]}' WHERE tbl = 'records' AND row_id = 'rec_tomb'",
        [],
    )
    .unwrap();
    let error = list_records(&conn).unwrap_err();
    assert!(
        error.contains("tombstone column kind holds a nested value"),
        "{error}"
    );
}

#[test]
fn an_extra_for_a_column_the_table_does_not_have_yet_stays_an_extra_without_a_flag() {
    let mut conn = sample();
    conn.execute(
        "INSERT INTO sync_extra_fields (record_type, record_id, field, value, hlc)
         VALUES ('ledger.transaction', 'rec_spend', 'openjot.not_yet_a_column', '\"x\"', ?1)",
        params![clock(LATER_MS, 96)],
    )
    .unwrap();
    let tx = conn.transaction().unwrap();
    assert_eq!(adopt_extras(&tx).unwrap(), 0, "no column holds it yet");
    tx.commit().unwrap();
    let kept: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_extra_fields WHERE field = 'openjot.not_yet_a_column'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(kept, 1, "the value stays an extra");
    assert_eq!(
        side::review_of(&conn, "ledger.transaction", "rec_spend").unwrap(),
        Vec::<String>::new(),
        "and nothing is flagged"
    );
}
