//! A transaction's ledger fields: its `legs`, its `tags` and claims, and its date, time, memo and payee
//! (`sync-mapper.md`, "ledger.transaction" and "Legs"). The legs are built from the record's wallet, its
//! main category and its record_legs (parts or salary deductions), in `legs.rs`'s `ledger_legs` order
//! (ADR 0022 decision 3). The decoder reads them back, and what it cannot place is held.

use std::collections::BTreeMap;

use super::account::{Lookup, NO_INCOME, NO_SPENDING, NO_WALLET, deduction_account};
use super::amount::{AmountError, from_decimal, to_decimal};
use super::columns::{Clocks, Snapshot};
use super::write::Writes;
use super::{
    Field, Hold, UNPUSHABLE_AMOUNT, UNPUSHABLE_CURRENCY, UNPUSHABLE_KIND, UNPUSHABLE_PART,
    UNPUSHABLE_TRANSFER, ZERO_CLOCK,
};
use crate::legs::{DEDUCTION_KINDS, RecordLeg, ledger_legs};
use crate::sync::core::jcs::{JsonValue, MAX_SAFE_INTEGER};
use crate::sync::core::ledger::minor_digits;
use crate::sync::core::merge::RecordState;
use rusqlite::types::Value;

/// The hint keys a leg carries beside `account`, `amount` and `currency`. The shared validator ignores them.
const ROLE: &str = "openjot.role";
const KIND: &str = "openjot.kind";
const WALLET: &str = "openjot.wallet";
const CATEGORY: &str = "openjot.category";
const LABEL: &str = "openjot.label";

/// A transaction's own columns, as the legs are built from and decoded into.
#[derive(Clone, Debug, PartialEq)]
pub struct TxLegs {
    pub kind: String,
    pub amount: i64,
    pub currency: String,
    pub account_id: Option<String>,
    pub pocket_id: Option<String>,
    pub to_account_id: Option<String>,
    pub to_pocket_id: Option<String>,
    pub category_id: Option<String>,
    pub parts: Vec<RecordLeg>,
}

/// One leg as it reads: its account, its amount in minor units, and the hints the mapper uses.
#[derive(Clone, Debug, Default)]
struct LegIn {
    account: String,
    amount: i64,
    role: Option<String>,
    kind: Option<String>,
    wallet: Option<String>,
    category: Option<String>,
    label: Option<String>,
}

/// A leg as JSON, with its keys sorted, so a leg read from a stored shadow and one built fresh are equal.
fn leg(account: &str, amount: &str, currency: &str, hints: Vec<(&str, JsonValue)>) -> JsonValue {
    let mut members: Vec<(String, JsonValue)> = vec![
        ("account".to_string(), JsonValue::Str(account.to_string())),
        ("amount".to_string(), JsonValue::Str(amount.to_string())),
        ("currency".to_string(), JsonValue::Str(currency.to_string())),
    ];
    members.extend(
        hints
            .into_iter()
            .map(|(key, value)| (key.to_string(), value)),
    );
    members.sort_by(|a, b| a.0.cmp(&b.0));
    JsonValue::Object(members)
}

fn text(value: &str) -> JsonValue {
    JsonValue::Str(value.to_string())
}

/// The wallet side's account: the pocket, else the wallet, else the no-wallet virtual account.
fn wallet_side(pocket: Option<&String>, account: Option<&String>) -> String {
    match (pocket, account) {
        (Some(pocket), _) => pocket.clone(),
        (None, Some(account)) => account.clone(),
        (None, None) => NO_WALLET.to_string(),
    }
}

/// The legs of a transaction (`sync-mapper.md`, "Legs"). `parents` gives each pocket's wallet. `Err` with the reason
/// code when a leg cannot be written: an unknown kind, a currency without digits, a magnitude over 2^53 − 1 minor
/// units, a transfer with parts, or a part with no category. Such a record is not pushed.
pub fn encode_legs(
    row: &TxLegs,
    parents: &BTreeMap<String, String>,
) -> Result<Vec<JsonValue>, &'static str> {
    if !matches!(row.kind.as_str(), "spending" | "income" | "transfer") {
        return Err(UNPUSHABLE_KIND);
    }
    let currency = row.currency.as_str();
    if minor_digits(currency).is_err() {
        return Err(UNPUSHABLE_CURRENCY);
    }
    // Checked before any sum or negation: `ledger_legs` does plain arithmetic on these amounts.
    let in_range = |minor: i64| minor.unsigned_abs() <= MAX_SAFE_INTEGER.unsigned_abs();
    if !in_range(row.amount) || !row.parts.iter().all(|part| in_range(part.amount_satang)) {
        return Err(UNPUSHABLE_AMOUNT);
    }
    let text_amount = |minor: i64| {
        to_decimal(minor, currency).map_err(|error| match error {
            AmountError::UnknownCurrency => UNPUSHABLE_CURRENCY,
            AmountError::OutOfRange | AmountError::Malformed => UNPUSHABLE_AMOUNT,
        })
    };
    let parent_of = |pocket: &Option<String>, account: &Option<String>| -> Option<String> {
        pocket.as_ref().map(|p| {
            parents
                .get(p)
                .cloned()
                .or_else(|| account.clone())
                .unwrap_or_default()
        })
    };
    let wallet_amount = if row.kind == "income" {
        row.amount
    } else {
        -row.amount
    };
    let wallet_account = wallet_side(row.pocket_id.as_ref(), row.account_id.as_ref());
    let mut wallet_hints = vec![(ROLE, text("wallet")), (KIND, text(&row.kind))];
    if let Some(parent) = parent_of(&row.pocket_id, &row.account_id) {
        wallet_hints.push((WALLET, text(&parent)));
    }
    if row.kind == "transfer" {
        if let Some(category) = &row.category_id {
            wallet_hints.push((CATEGORY, text(category)));
        }
    }
    let mut legs = vec![leg(
        &wallet_account,
        &text_amount(wallet_amount)?,
        currency,
        wallet_hints,
    )];

    if row.kind == "transfer" {
        if !row.parts.is_empty() {
            return Err(UNPUSHABLE_TRANSFER);
        }
        let to_account = wallet_side(row.to_pocket_id.as_ref(), row.to_account_id.as_ref());
        let mut to_hints = vec![(ROLE, text("to"))];
        if let Some(parent) = parent_of(&row.to_pocket_id, &row.to_account_id) {
            to_hints.push((WALLET, text(&parent)));
        }
        legs.push(leg(
            &to_account,
            &text_amount(-wallet_amount)?,
            currency,
            to_hints,
        ));
        return Ok(legs);
    }

    let stored = ledger_legs(&row.kind, row.amount, &row.parts);
    let main_account = match &row.category_id {
        Some(category) => category.clone(),
        None if row.kind == "income" => NO_INCOME.to_string(),
        None => NO_SPENDING.to_string(),
    };
    let main_amount = *stored.get(1).ok_or(UNPUSHABLE_KIND)?;
    legs.push(leg(
        &main_account,
        &text_amount(main_amount)?,
        currency,
        vec![(ROLE, text("main"))],
    ));
    for (part, amount) in row.parts.iter().zip(stored.iter().skip(2)) {
        let amount_text = text_amount(*amount)?;
        if part.kind == "category" {
            let category = part.category_id.as_ref().ok_or(UNPUSHABLE_PART)?;
            legs.push(leg(
                category,
                &amount_text,
                currency,
                vec![(ROLE, text("part"))],
            ));
        } else if DEDUCTION_KINDS.contains(&part.kind.as_str()) {
            let mut hints = vec![(ROLE, text(&part.kind))];
            if let Some(label) = &part.label {
                hints.push((LABEL, text(label)));
            }
            legs.push(leg(
                &deduction_account(&part.kind),
                &amount_text,
                currency,
                hints,
            ));
        } else {
            return Err(UNPUSHABLE_PART);
        }
    }
    Ok(legs)
}

/// Reads one leg: its account, its amount in THB minor units, and its hints. A leg that is not an object
/// with text fields, an amount that is not THB's, or a currency other than THB is held.
fn read_leg(leg: &JsonValue) -> Result<LegIn, Hold> {
    let text_member = |key: &str| -> Result<Option<String>, Hold> {
        match leg.get(key) {
            None | Some(JsonValue::Null) => Ok(None),
            Some(JsonValue::Str(text)) => Ok(Some(text.clone())),
            Some(_) => Err(Hold::new("bad-leg")),
        }
    };
    let account = text_member("account")?.ok_or_else(|| Hold::new("bad-leg"))?;
    let currency = text_member("currency")?.ok_or_else(|| Hold::new("bad-leg"))?;
    if currency != "THB" {
        return Err(Hold::new("currency"));
    }
    let amount_text = text_member("amount")?.ok_or_else(|| Hold::new("bad-leg"))?;
    let amount = from_decimal(&amount_text, "THB").map_err(|_| Hold::new("bad-amount"))?;
    Ok(LegIn {
        account,
        amount,
        role: text_member(ROLE)?,
        kind: text_member(KIND)?,
        wallet: text_member(WALLET)?,
        category: text_member(CATEGORY)?,
        label: text_member(LABEL)?,
    })
}

/// The account and pocket a leg's account names: a pocket gives its parent wallet, read from the pocket row
/// or, when the pocket row is absent, from the leg's `openjot.wallet` hint.
fn place(
    account: &str,
    hint: &Option<String>,
    lookup: &Lookup,
) -> (Option<String>, Option<String>) {
    if account == NO_WALLET {
        return (None, None);
    }
    if let Some(parent) = lookup.pockets.get(account) {
        return (Some(parent.clone()), Some(account.to_string()));
    }
    if let Some(parent) = hint {
        return (Some(parent.clone()), Some(account.to_string()));
    }
    (Some(account.to_string()), None)
}

/// The category a leg names, or `None` for a virtual category account.
fn category_of(account: &str) -> Option<String> {
    if account == NO_SPENDING || account == NO_INCOME {
        None
    } else {
        Some(account.to_string())
    }
}

/// Decodes a transaction's legs into its columns and its record_legs. A leg with hints is decoded by its
/// role; a leg list with no hints is decoded by account type (two legs only). Anything else is held.
pub fn decode_legs(legs: &[JsonValue], lookup: &Lookup) -> Result<TxLegs, Hold> {
    let items: Vec<LegIn> = legs.iter().map(read_leg).collect::<Result<_, _>>()?;
    if items.iter().any(|item| item.role.is_some()) {
        decode_hinted(&items, lookup)
    } else {
        decode_plain(&items, lookup)
    }
}

fn decode_hinted(items: &[LegIn], lookup: &Lookup) -> Result<TxLegs, Hold> {
    let wallets: Vec<&LegIn> = items
        .iter()
        .filter(|i| i.role.as_deref() == Some("wallet"))
        .collect();
    let [wallet] = wallets.as_slice() else {
        return Err(Hold::new("bad-legs"));
    };
    let kind = wallet.kind.clone().ok_or_else(|| Hold::new("bad-legs"))?;
    if !matches!(kind.as_str(), "spending" | "income" | "transfer") {
        return Err(Hold::new("bad-legs"));
    }
    let (account_id, pocket_id) = place(&wallet.account, &wallet.wallet, lookup);
    let amount = if kind == "income" {
        wallet.amount
    } else {
        -wallet.amount
    };
    if amount < 0 {
        return Err(Hold::new("bad-sign"));
    }
    let mut row = TxLegs {
        kind: kind.clone(),
        amount,
        currency: "THB".to_string(),
        account_id,
        pocket_id,
        to_account_id: None,
        to_pocket_id: None,
        category_id: wallet.category.as_deref().and_then(category_of),
        parts: Vec::new(),
    };
    let mut seen_to = false;
    let mut seen_main = false;
    for item in items {
        match item.role.as_deref() {
            Some("wallet") => {}
            Some("to") => {
                if seen_to {
                    return Err(Hold::new("bad-legs"));
                }
                seen_to = true;
                let (account, pocket) = place(&item.account, &item.wallet, lookup);
                row.to_account_id = account;
                row.to_pocket_id = pocket;
            }
            Some("main") => {
                if seen_main || kind == "transfer" {
                    return Err(Hold::new("bad-legs"));
                }
                seen_main = true;
                row.category_id = category_of(&item.account);
            }
            Some("part") => row.parts.push(RecordLeg {
                kind: "category".to_string(),
                category_id: Some(item.account.clone()),
                label: None,
                amount_satang: item.amount,
            }),
            Some(role) if DEDUCTION_KINDS.contains(&role) => row.parts.push(RecordLeg {
                kind: role.to_string(),
                category_id: None,
                label: item.label.clone(),
                amount_satang: item.amount,
            }),
            _ => return Err(Hold::new("bad-role")),
        }
    }
    if kind == "transfer" && !seen_to {
        return Err(Hold::new("bad-legs"));
    }
    Ok(row)
}

fn decode_plain(items: &[LegIn], lookup: &Lookup) -> Result<TxLegs, Hold> {
    let [first, second] = items else {
        return Err(Hold::new("hintless-legs"));
    };
    let type_of = |item: &LegIn| -> Result<&'static str, Hold> {
        match lookup.accounts.get(&item.account) {
            None => Err(Hold::waiting("missing-account", item.account.clone())),
            Some(info) => match info.account_type.as_deref() {
                Some("asset") => Ok("wallet"),
                Some("liability") => Ok("wallet"),
                Some("income") | Some("expense") => Ok("category"),
                _ => Err(Hold::new("equity-leg")),
            },
        }
    };
    let (first_type, second_type) = (type_of(first)?, type_of(second)?);
    match (first_type, second_type) {
        ("wallet", "category") | ("category", "wallet") => {
            let (wallet, category) = if first_type == "wallet" {
                (first, second)
            } else {
                (second, first)
            };
            let kind = if wallet.amount < 0 {
                "spending"
            } else {
                "income"
            };
            let (account_id, pocket_id) = place(&wallet.account, &None, lookup);
            Ok(TxLegs {
                kind: kind.to_string(),
                amount: wallet.amount.abs(),
                currency: "THB".to_string(),
                account_id,
                pocket_id,
                to_account_id: None,
                to_pocket_id: None,
                category_id: category_of(&category.account),
                parts: Vec::new(),
            })
        }
        ("wallet", "wallet") => {
            let (source, target) = if first.amount < second.amount {
                (first, second)
            } else {
                (second, first)
            };
            if source.amount >= 0 {
                return Err(Hold::new("bad-sign"));
            }
            let (account_id, pocket_id) = place(&source.account, &None, lookup);
            let (to_account_id, to_pocket_id) = place(&target.account, &None, lookup);
            Ok(TxLegs {
                kind: "transfer".to_string(),
                amount: -source.amount,
                currency: "THB".to_string(),
                account_id,
                pocket_id,
                to_account_id,
                to_pocket_id,
                category_id: None,
                parts: Vec::new(),
            })
        }
        _ => Err(Hold::new("bad-legs")),
    }
}

/// The accounts the legs of a merged transaction name, for the lookup the decoder and the validator need.
pub fn leg_accounts(record: &RecordState) -> Vec<String> {
    match record.fields.get("legs") {
        Some((JsonValue::Array(items), _)) => items
            .iter()
            .filter_map(|item| match item.get("account") {
                Some(JsonValue::Str(account)) => Some(account.clone()),
                _ => None,
            })
            .collect(),
        _ => Vec::new(),
    }
}

/// The largest of several clocks.
fn latest(clocks: &[&str]) -> String {
    clocks
        .iter()
        .copied()
        .max_by(|a, b| crate::sync::core::clock::compare_clocks(a, b))
        .unwrap_or(ZERO_CLOCK)
        .to_string()
}

/// The ledger fields of a transaction row, each with its clock (`sync-mapper.md`, "ledger.transaction"). The
/// `legs` clock is the largest of its source columns' clocks and `_legs`. `Err` with the reason code when the legs
/// cannot be written (`encode_legs`).
pub fn encode_tx(
    snapshot: &Snapshot,
    clocks: &Clocks,
    parents: &BTreeMap<String, String>,
) -> Result<Vec<Field>, &'static str> {
    let text = |column: &str| -> Option<String> {
        match snapshot.columns.get(column) {
            Some(Value::Text(text)) => Some(text.clone()),
            _ => None,
        }
    };
    let amount = match snapshot.columns.get("amount_satang") {
        Some(Value::Integer(amount)) => *amount,
        _ => 0,
    };
    let row = TxLegs {
        kind: text("kind").unwrap_or_default(),
        amount,
        currency: text("currency").unwrap_or_else(|| "THB".to_string()),
        account_id: text("account_id"),
        pocket_id: text("pocket_id"),
        to_account_id: text("to_account_id"),
        to_pocket_id: text("to_pocket_id"),
        category_id: text("category_id"),
        parts: snapshot.legs.clone(),
    };
    let legs = encode_legs(&row, parents)?;
    let source_clocks = [
        clocks.of("kind"),
        clocks.of("amount_satang"),
        clocks.of("currency"),
        clocks.of("account_id"),
        clocks.of("pocket_id"),
        clocks.of("to_account_id"),
        clocks.of("to_pocket_id"),
        clocks.of("category_id"),
        clocks.of("_legs"),
    ];
    let legs_clock = latest(&source_clocks.iter().map(String::as_str).collect::<Vec<_>>());
    let optional = |value: Option<String>| value.map_or(JsonValue::Null, JsonValue::Str);
    let mut tags: Vec<String> = snapshot.tags.clone();
    tags.sort();
    let mut sorted_claims = snapshot.claims.clone();
    sorted_claims.sort();
    let claims = sorted_claims
        .iter()
        .map(|(key, amount)| {
            JsonValue::Object(vec![
                ("amount".to_string(), JsonValue::Int(*amount)),
                ("key".to_string(), JsonValue::Str(key.clone())),
            ])
        })
        .collect();
    Ok(vec![
        (
            "date".into(),
            optional(text("local_date")),
            clocks.of("local_date"),
        ),
        (
            "time".into(),
            optional(text("local_time")),
            clocks.of("local_time"),
        ),
        ("memo".into(), optional(text("note")), clocks.of("note")),
        (
            "payee".into(),
            optional(text("payee_raw")),
            clocks.of("payee_raw"),
        ),
        ("legs".into(), JsonValue::Array(legs), legs_clock),
        (
            "tags".into(),
            JsonValue::Array(tags.into_iter().map(JsonValue::Str).collect()),
            clocks.of("_tags"),
        ),
        (
            "openjot.claims".into(),
            JsonValue::Array(claims),
            clocks.of("_claims"),
        ),
    ])
}

/// The writes of a transaction's ledger fields from its merged record: its columns from `legs` (each carries
/// the legs clock), `date`, `time`, `memo`, `payee`, `tags` and `openjot.claims`. The caller adds the other
/// `openjot.*` fields.
pub fn decode_tx(record: &RecordState, lookup: &Lookup) -> Result<Writes, Hold> {
    let (legs_items, legs_clock) = match record.fields.get("legs") {
        Some((JsonValue::Array(items), clock)) => (items, clock.as_str()),
        Some(_) => return Err(Hold::new("bad-legs")),
        None => return Err(Hold::new("missing:legs")),
    };
    let tx = decode_legs(legs_items, lookup)?;
    let mut writes = Writes::default();
    writes.set("kind", Value::Text(tx.kind.clone()), legs_clock);
    writes.set("amount_satang", Value::Integer(tx.amount), legs_clock);
    writes.set("currency", Value::Text(tx.currency.clone()), legs_clock);
    for (column, value) in [
        ("account_id", &tx.account_id),
        ("pocket_id", &tx.pocket_id),
        ("to_account_id", &tx.to_account_id),
        ("to_pocket_id", &tx.to_pocket_id),
        ("category_id", &tx.category_id),
    ] {
        writes.set(
            column,
            value.clone().map_or(Value::Null, Value::Text),
            legs_clock,
        );
    }
    writes.legs = Some(tx.parts);
    writes
        .stamps
        .push(("_legs".to_string(), legs_clock.to_string()));

    let text_field = |name: &str| -> Result<Option<(String, String)>, Hold> {
        match record.fields.get(name) {
            None | Some((JsonValue::Null, _)) => Ok(None),
            Some((JsonValue::Str(text), clock)) => Ok(Some((text.clone(), clock.clone()))),
            Some(_) => Err(Hold::new(format!("bad-field:{name}"))),
        }
    };
    let date = text_field("date")?.ok_or_else(|| Hold::new("missing:date"))?;
    writes.set("local_date", Value::Text(date.0), &date.1);
    for (name, column) in [
        ("time", "local_time"),
        ("memo", "note"),
        ("payee", "payee_raw"),
    ] {
        match text_field(name)? {
            Some((value, clock)) => writes.set(column, Value::Text(value), &clock),
            None => writes.put(column, Value::Null),
        }
    }

    match record.fields.get("tags") {
        None => writes.tags = Some(Vec::new()),
        Some((JsonValue::Array(items), clock)) => {
            let mut tags = Vec::new();
            for item in items {
                match item {
                    JsonValue::Str(tag) => tags.push(tag.clone()),
                    _ => return Err(Hold::new("bad-tags")),
                }
            }
            tags.sort();
            writes.tags = Some(tags);
            writes.stamps.push(("_tags".to_string(), clock.clone()));
        }
        Some(_) => return Err(Hold::new("bad-tags")),
    }

    match record.fields.get("openjot.claims") {
        None => writes.claims = Some(Vec::new()),
        Some((JsonValue::Array(items), clock)) => {
            let mut claims = Vec::new();
            for item in items {
                match (item.get("key"), item.get("amount")) {
                    (Some(JsonValue::Str(key)), Some(JsonValue::Int(amount))) => {
                        claims.push((key.clone(), *amount));
                    }
                    _ => return Err(Hold::new("bad-claims")),
                }
            }
            claims.sort();
            writes.claims = Some(claims);
            writes.stamps.push(("_claims".to_string(), clock.clone()));
        }
        Some(_) => return Err(Hold::new("bad-claims")),
    }
    Ok(writes)
}
