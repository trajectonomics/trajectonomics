//! The ledger's accounts, categories, pockets and tags (ADR 0006, decisions 2 and 3; `sync-mapper.md`,
//! "ledger.account" and "ledger.tag"). A row of `accounts`, `categories` or `pockets` is one `ledger.account`
//! record, and a row of `tags` is one `ledger.tag` record. This file also has the seven virtual accounts
//! that a transaction's legs name, and the [`Lookup`] that gives the validator and the leg decoder the
//! accounts a set of ids names.

use std::collections::BTreeMap;

use rusqlite::{Connection, OptionalExtension, params};

use super::columns::{Clocks, Snapshot, sql_json};
use super::write::Writes;
use super::{Field, Hold, ZERO_CLOCK};
use crate::legs::{DEDUCTION_KINDS, SALARY_CATEGORY};
use crate::sync::core::clock::compare_clocks;
use crate::sync::core::jcs::{JsonValue, object};
use crate::sync::core::ledger::{AccountIndex, AccountInfo};
use crate::sync::core::merge::RecordState;
use rusqlite::types::Value;

/// The virtual accounts a transaction's legs name when a side has no wallet or no category (ADR 0022). Each
/// is a `ledger.account` record that is never a row, with every field at the zero clock.
pub const NO_WALLET: &str = "openjot-no-wallet";
pub const NO_SPENDING: &str = "openjot-no-spending-category";
pub const NO_INCOME: &str = "openjot-no-income-category";
const DEDUCTION_PREFIX: &str = "openjot-deduction-";

/// The account id a deduction kind's leg names (`openjot-deduction-<kind>`).
pub fn deduction_account(kind: &str) -> String {
    format!("{DEDUCTION_PREFIX}{kind}")
}

/// A virtual account's name, type and (for a deduction) kind, or `None` for any other id.
pub fn virtual_info(id: &str) -> Option<(&'static str, &'static str, Option<&'static str>)> {
    match id {
        NO_WALLET => Some(("No wallet", "asset", None)),
        NO_SPENDING => Some(("No spending category", "expense", None)),
        NO_INCOME => Some(("No income category", "income", None)),
        _ => DEDUCTION_KINDS.iter().find_map(|kind| {
            (deduction_account(kind) == id).then(|| (deduction_label(kind), "expense", Some(*kind)))
        }),
    }
}

fn deduction_label(kind: &str) -> &'static str {
    match kind {
        "tax-withheld" => "Tax withheld",
        "social-security" => "Social security",
        "provident-fund" => "Provident fund",
        _ => "Other deduction",
    }
}

/// True for the seven virtual account ids. Their records are emitted, never written as rows.
pub fn is_virtual(id: &str) -> bool {
    virtual_info(id).is_some()
}

/// The seven virtual accounts as records, every field at the zero clock, so every phone emits the same
/// bytes (`sync-mapper.md`). A deduction account carries its kind, so the salary shape can recognise it
/// (ADR 0006, decision 4).
pub fn virtual_accounts() -> Vec<RecordState> {
    let ids: Vec<String> = [NO_WALLET, NO_SPENDING, NO_INCOME]
        .iter()
        .map(|id| id.to_string())
        .chain(DEDUCTION_KINDS.iter().map(|kind| deduction_account(kind)))
        .collect();
    ids.into_iter()
        .filter_map(|id| {
            let (name, account_type, kind) = virtual_info(&id)?;
            let mut fields = vec![
                ("name", JsonValue::Str(name.to_string())),
                ("type", JsonValue::Str(account_type.to_string())),
                ("currency", JsonValue::Str("THB".to_string())),
                ("deleted", JsonValue::Bool(false)),
            ];
            if let Some(kind) = kind {
                fields.push(("kind", JsonValue::Str(kind.to_string())));
            }
            Some(RecordState {
                record_type: "ledger.account".to_string(),
                id,
                fields: fields
                    .into_iter()
                    .map(|(name, value)| (name.to_string(), (value, ZERO_CLOCK.to_string())))
                    .collect(),
            })
        })
        .collect()
}

/// The ledger's kind of an OpenJot account kind (`accounts.kind`): a wallet is an `ewallet`, an investment
/// app an `investment`. The others keep their names.
pub fn ledger_kind(kind: &str) -> &str {
    match kind {
        "wallet" => "ewallet",
        "invest" => "investment",
        other => other,
    }
}

/// OpenJot's account kind for a ledger kind, or `None` for a kind OpenJot does not have.
pub fn openjot_kind(kind: &str) -> Option<&'static str> {
    match kind {
        "bank" => Some("bank"),
        "ewallet" => Some("wallet"),
        "cash" => Some("cash"),
        "investment" => Some("invest"),
        "card" => Some("card"),
        _ => None,
    }
}

/// The ledger type of an account: `liability` for a card, `asset` for the rest (ADR 0020).
pub fn type_of_kind(kind: &str) -> &'static str {
    if kind == "card" { "liability" } else { "asset" }
}

/// The accounts a set of ids names, read from the live rows. This is what the validator and the leg decoder
/// read: an account's type and currency, a pocket's parent, and nothing for a deleted or unknown id.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Lookup {
    /// The listed accounts, virtual ones included.
    pub accounts: AccountIndex,
    /// The parent account of each listed pocket.
    pub pockets: BTreeMap<String, String>,
}

impl Lookup {
    /// Reads the accounts the ids name.
    pub fn of<'a>(
        conn: &Connection,
        ids: impl IntoIterator<Item = &'a str>,
    ) -> Result<Lookup, String> {
        let mut lookup = Lookup::default();
        for id in ids {
            if let Some((_, account_type, kind)) = virtual_info(id) {
                lookup
                    .accounts
                    .insert(id.to_string(), info(account_type, kind));
                continue;
            }
            if let Some(kind) = live_text(conn, "SELECT kind FROM accounts WHERE id = ?1", id)? {
                lookup.accounts.insert(
                    id.to_string(),
                    info(type_of_kind(&kind), Some(ledger_kind(&kind))),
                );
                continue;
            }
            if let Some(kind) = live_text(conn, "SELECT kind FROM categories WHERE id = ?1", id)? {
                let account_type = if kind == "spending" {
                    "expense"
                } else {
                    "income"
                };
                let salary = (id == SALARY_CATEGORY).then_some("salary");
                lookup
                    .accounts
                    .insert(id.to_string(), info(account_type, salary));
                continue;
            }
            if let Some(parent) =
                live_text(conn, "SELECT account_id FROM pockets WHERE id = ?1", id)?
            {
                let parent_kind =
                    live_text(conn, "SELECT kind FROM accounts WHERE id = ?1", &parent)?;
                let account_type = parent_kind.as_deref().map_or("asset", type_of_kind);
                lookup
                    .accounts
                    .insert(id.to_string(), info(account_type, None));
                lookup.pockets.insert(id.to_string(), parent);
            }
        }
        Ok(lookup)
    }
}

/// An account's info: its type, the THB currency every OpenJot account has, and its kind.
fn info(account_type: &str, kind: Option<&str>) -> AccountInfo {
    AccountInfo {
        account_type: Some(account_type.to_string()),
        currency: Some("THB".to_string()),
        kind: kind.map(str::to_string),
    }
}

fn live_text(conn: &Connection, sql: &str, id: &str) -> Result<Option<String>, String> {
    conn.query_row(sql, params![id], |r| r.get::<_, Option<String>>(0))
        .optional()
        .map(|found| found.flatten())
        .map_err(|e| format!("read an account: {e}"))
}

/// The text of a column, or `None` for NULL.
fn text_of(snapshot: &Snapshot, column: &str) -> Option<String> {
    match snapshot.columns.get(column) {
        Some(Value::Text(text)) => Some(text.clone()),
        Some(Value::Integer(integer)) => Some(integer.to_string()),
        _ => None,
    }
}

fn int_of(snapshot: &Snapshot, column: &str) -> i64 {
    match snapshot.columns.get(column) {
        Some(Value::Integer(integer)) => *integer,
        _ => 0,
    }
}

fn text_json(text: Option<String>) -> JsonValue {
    text.map_or(JsonValue::Null, JsonValue::Str)
}

/// The later of two clocks, as text.
fn later(a: &str, b: &str) -> String {
    if compare_clocks(a, b) == std::cmp::Ordering::Less {
        b.to_string()
    } else {
        a.to_string()
    }
}

fn names_json(en: Option<String>, th: Option<String>) -> JsonValue {
    object(vec![("en", text_json(en)), ("th", text_json(th))])
}

fn display_json(members: &[(&str, Option<String>)]) -> JsonValue {
    object(
        members
            .iter()
            .map(|(key, value)| (*key, text_json(value.clone())))
            .collect(),
    )
}

/// The ledger fields of an `accounts`, `categories` or `pockets` row (`sync-mapper.md`, "ledger.account"),
/// each with its clock. The owned columns are the ones these fields carry; `mod.rs` adds the rest as
/// `openjot.*`. `parent_kind` is the kind of a pocket's parent account, which the pocket's type takes.
pub fn encode_account(
    table: &str,
    snapshot: &Snapshot,
    clocks: &Clocks,
    parent_kind: Option<&str>,
) -> Vec<Field> {
    let mut fields: Vec<Field> = Vec::new();
    match table {
        "accounts" => {
            let (en, th) = (text_of(snapshot, "name_en"), text_of(snapshot, "name_th"));
            let kind = text_of(snapshot, "kind").unwrap_or_default();
            let lang = later(&clocks.of("name_en"), &clocks.of("name_th"));
            fields.push(("name".into(), text_json(en.clone()), lang.clone()));
            fields.push(("names".into(), names_json(en, th), lang));
            fields.push((
                "kind".into(),
                JsonValue::Str(ledger_kind(&kind).to_string()),
                clocks.of("kind"),
            ));
            fields.push((
                "type".into(),
                JsonValue::Str(type_of_kind(&kind).to_string()),
                clocks.of("kind"),
            ));
            fields.push((
                "display".into(),
                display_json(&[("color", text_of(snapshot, "color"))]),
                clocks.of("color"),
            ));
            fields.push((
                "currency".into(),
                JsonValue::Str("THB".into()),
                ZERO_CLOCK.into(),
            ));
        }
        "categories" => {
            let (en, th) = (text_of(snapshot, "name_en"), text_of(snapshot, "name_th"));
            let kind = text_of(snapshot, "kind").unwrap_or_default();
            let lang = later(&clocks.of("name_en"), &clocks.of("name_th"));
            fields.push(("name".into(), text_json(en.clone()), lang.clone()));
            fields.push(("names".into(), names_json(en, th), lang));
            let ledger_type = if kind == "spending" {
                "expense"
            } else {
                "income"
            };
            fields.push((
                "type".into(),
                JsonValue::Str(ledger_type.into()),
                clocks.of("kind"),
            ));
            if snapshot_is_salary(snapshot) {
                fields.push((
                    "kind".into(),
                    JsonValue::Str("salary".into()),
                    clocks.of("kind"),
                ));
            }
            fields.push((
                "display".into(),
                display_json(&[
                    ("color", text_of(snapshot, "color")),
                    ("icon", text_of(snapshot, "icon")),
                ]),
                later(&clocks.of("color"), &clocks.of("icon")),
            ));
            fields.push((
                "archived".into(),
                JsonValue::Bool(int_of(snapshot, "archived") != 0),
                clocks.of("archived"),
            ));
            fields.push((
                "currency".into(),
                JsonValue::Str("THB".into()),
                ZERO_CLOCK.into(),
            ));
        }
        "pockets" => {
            let parent = text_of(snapshot, "account_id");
            let parent_type = parent_kind.map_or("asset", type_of_kind);
            fields.push((
                "name".into(),
                text_json(text_of(snapshot, "name")),
                clocks.of("name"),
            ));
            fields.push(("parent".into(), text_json(parent), clocks.of("account_id")));
            fields.push((
                "type".into(),
                JsonValue::Str(parent_type.into()),
                clocks.of("account_id"),
            ));
            fields.push((
                "display".into(),
                display_json(&[
                    ("color", text_of(snapshot, "color")),
                    ("icon", text_of(snapshot, "icon")),
                ]),
                later(&clocks.of("color"), &clocks.of("icon")),
            ));
            fields.push((
                "archived".into(),
                JsonValue::Bool(int_of(snapshot, "archived") != 0),
                clocks.of("archived"),
            ));
            fields.push((
                "currency".into(),
                JsonValue::Str("THB".into()),
                ZERO_CLOCK.into(),
            ));
        }
        _ => {}
    }
    fields
}

/// A category row is the salary category by its id, which the snapshot does not hold, so the caller sets
/// the `kind` mark. The row's own id is checked by `mod.rs`, which passes only the salary's snapshot here.
fn snapshot_is_salary(snapshot: &Snapshot) -> bool {
    snapshot.columns.get("id") == Some(&Value::Text(SALARY_CATEGORY.to_string()))
}

/// The ledger fields of a `tags` row: its name and its colour (`sync-mapper.md`, "ledger.tag").
pub fn encode_tag(snapshot: &Snapshot, clocks: &Clocks) -> Vec<Field> {
    vec![
        (
            "name".into(),
            text_json(text_of(snapshot, "name")),
            clocks.of("name"),
        ),
        (
            "display".into(),
            display_json(&[("color", text_of(snapshot, "color"))]),
            clocks.of("color"),
        ),
    ]
}

/// A field that is text, with its clock. A field of any other value is `None`.
fn text_field<'a>(record: &'a RecordState, name: &str) -> Option<(&'a str, &'a str)> {
    match record.fields.get(name) {
        Some((JsonValue::Str(text), clock)) => Some((text.as_str(), clock.as_str())),
        _ => None,
    }
}

/// The clock of the record's `display` field, or the zero clock when the record does not carry it.
fn display_clock(record: &RecordState) -> String {
    record
        .fields
        .get("display")
        .map_or(ZERO_CLOCK.to_string(), |(_, clock)| clock.clone())
}

/// A member of the `display` object that is text, `None` when it is absent or null. A `display` that is
/// not an object, or a member that is not text, is held.
fn display_member(record: &RecordState, key: &str) -> Result<Option<String>, Hold> {
    match record.fields.get("display") {
        None => Ok(None),
        Some((JsonValue::Object(_), _)) => {
            let value = record
                .fields
                .get("display")
                .and_then(|(value, _)| value.get(key));
            match value {
                None | Some(JsonValue::Null) => Ok(None),
                Some(JsonValue::Str(text)) => Ok(Some(text.clone())),
                Some(_) => Err(Hold::new("bad-display")),
            }
        }
        Some(_) => Err(Hold::new("bad-display")),
    }
}

/// The two Language names and the clock they carry. `name` wins only when it is strictly newer than
/// `names`; a `name` alone renames both Languages (`sync-mapper.md`, "ledger.account").
fn languages(record: &RecordState) -> Result<(String, String, String), Hold> {
    let name = text_field(record, "name");
    let names = record
        .fields
        .get("names")
        .and_then(|(value, clock)| names_pair(value).map(|pair| (pair, clock.as_str())));
    match (name, names) {
        (Some((name, name_clock)), Some(((_, _), names_clock)))
            if compare_clocks(name_clock, names_clock) == std::cmp::Ordering::Greater =>
        {
            Ok((name.to_string(), name.to_string(), name_clock.to_string()))
        }
        (_, Some(((en, th), names_clock))) => Ok((en, th, names_clock.to_string())),
        (Some((name, name_clock)), None) => {
            Ok((name.to_string(), name.to_string(), name_clock.to_string()))
        }
        (None, None) => Err(Hold::new("missing:name")),
    }
}

/// The `en` and `th` of a `names` object, when both are text.
fn names_pair(value: &JsonValue) -> Option<(String, String)> {
    match (value.get("en"), value.get("th")) {
        (Some(JsonValue::Str(en)), Some(JsonValue::Str(th))) => Some((en.clone(), th.clone())),
        _ => None,
    }
}

/// The ledger's THB: an OpenJot account has no other currency, so a record that names one is held.
fn check_currency(record: &RecordState) -> Result<(), Hold> {
    match record.fields.get("currency") {
        None => Ok(()),
        Some((JsonValue::Str(code), _)) if code == "THB" => Ok(()),
        Some(_) => Err(Hold::new("currency")),
    }
}

/// The writes of an `accounts`, `categories` or `pockets` row from its merged ledger fields. The caller
/// adds the record's `openjot.*` fields.
pub fn decode_account(table: &str, record: &RecordState) -> Result<Writes, Hold> {
    let (en, th, lang_clock) = languages(record)?;
    let mut writes = Writes::default();
    check_currency(record)?;
    match table {
        "accounts" => {
            let (kind_text, kind_clock) =
                text_field(record, "kind").ok_or_else(|| Hold::new("missing:kind"))?;
            let kind = openjot_kind(kind_text).ok_or_else(|| Hold::new("bad-kind"))?;
            let (type_text, _) =
                text_field(record, "type").ok_or_else(|| Hold::new("missing:type"))?;
            if type_text != type_of_kind(kind_text) {
                return Err(Hold::new("bad-type"));
            }
            let color =
                display_member(record, "color")?.ok_or_else(|| Hold::new("missing:color"))?;
            writes.set("name_en", Value::Text(en), &lang_clock);
            writes.set("name_th", Value::Text(th), &lang_clock);
            writes.set("kind", Value::Text(kind.to_string()), kind_clock);
            writes.set("color", Value::Text(color), &display_clock(record));
        }
        "categories" => {
            let (type_text, type_clock) =
                text_field(record, "type").ok_or_else(|| Hold::new("missing:type"))?;
            let kind = match type_text {
                "expense" => "spending",
                "income" => "income",
                _ => return Err(Hold::new("bad-type")),
            };
            let color =
                display_member(record, "color")?.ok_or_else(|| Hold::new("missing:color"))?;
            let icon = display_member(record, "icon")?.ok_or_else(|| Hold::new("missing:icon"))?;
            writes.set("name_en", Value::Text(en), &lang_clock);
            writes.set("name_th", Value::Text(th), &lang_clock);
            writes.set("kind", Value::Text(kind.to_string()), type_clock);
            writes.set("color", Value::Text(color), &display_clock(record));
            writes.set("icon", Value::Text(icon), &display_clock(record));
            if let Some((flag, clock)) = archived_of(record)? {
                writes.set("archived", Value::Integer(flag), &clock);
            }
        }
        "pockets" => {
            let (name, name_clock) =
                text_field(record, "name").ok_or_else(|| Hold::new("missing:name"))?;
            let (parent, parent_clock) =
                text_field(record, "parent").ok_or_else(|| Hold::new("missing:parent"))?;
            writes.set("name", Value::Text(name.to_string()), name_clock);
            writes.set("account_id", Value::Text(parent.to_string()), parent_clock);
            if let Some(color) = display_member(record, "color")? {
                writes.set("color", Value::Text(color), &display_clock(record));
            }
            if let Some(icon) = display_member(record, "icon")? {
                writes.set("icon", Value::Text(icon), &display_clock(record));
            }
            if let Some((flag, clock)) = archived_of(record)? {
                writes.set("archived", Value::Integer(flag), &clock);
            }
        }
        other => return Err(Hold::new(format!("not an account table: {other}"))),
    }
    Ok(writes)
}

/// A record's `archived` as SQLite's 0 or 1, with its clock, when the record carries it.
fn archived_of(record: &RecordState) -> Result<Option<(i64, String)>, Hold> {
    match record.fields.get("archived") {
        None => Ok(None),
        Some((JsonValue::Bool(flag), clock)) => Ok(Some((i64::from(*flag), clock.clone()))),
        Some(_) => Err(Hold::new("bad-field:archived")),
    }
}

/// The writes of a `tags` row from its merged ledger fields: its name, and its colour when it has one.
pub fn decode_tag(record: &RecordState) -> Result<Writes, Hold> {
    let (name, name_clock) = text_field(record, "name").ok_or_else(|| Hold::new("missing:name"))?;
    let mut writes = Writes::default();
    writes.set("name", Value::Text(name.to_string()), name_clock);
    if let Some(color) = display_member(record, "color")? {
        writes.set("color", Value::Text(color), &display_clock(record));
    }
    Ok(writes)
}

/// The SQL value of a snapshot column as a JSON value, or null when the snapshot holds none.
pub fn column_json(snapshot: &Snapshot, column: &str) -> Result<JsonValue, String> {
    match snapshot.columns.get(column) {
        Some(value) => sql_json(value),
        None => Ok(JsonValue::Null),
    }
}
