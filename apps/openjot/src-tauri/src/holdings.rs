//! Holdings: one asset in one Wallet, valued from its newest price.
//!
//! A Holding is one asset (a fund, stock, crypto or gold) inside a Wallet. Its value is
//! never stored: at read time it comes from the holding's latest check (`L`), scaled from an
//! older check when the latest one has no value, or from the platform's newest price for the
//! same instrument when that price is newer than the latest check. Units and prices are exact
//! decimals held as text; arithmetic uses `i128` at 8 decimal places and rounds half up.
//!
//! See docs/adr/0014-investments-are-holdings-valued-from-their-newest-price.md.

use chrono::{DateTime, Local};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// A units string has at most 13 integer digits and 18 fraction digits, and is at most
/// 1,000,000,000,000 units.
const MAX_UNITS_INTEGER_DIGITS: usize = 13;
const MAX_UNITS_FRACTION_DIGITS: usize = 18;
const MAX_UNITS: i128 = 1_000_000_000_000;
/// A platform price is at most 1,000,000,000 baht per unit, with at most 8 fraction digits.
const MAX_PRICE_INTEGER_DIGITS: usize = 10;
const MAX_PRICE_FRACTION_DIGITS: usize = 8;
const MAX_PRICE: i128 = 1_000_000_000;
/// The largest whole-satang amount a holding's value or cost may carry.
const MAX_AMOUNT_SATANG: i64 = 100_000_000_000_000;

/// Every decimal here is read as an integer at this many decimal places.
const UNITS_SCALE: u32 = 8;
const UNITS_SCALE_FACTOR: i128 = 100_000_000;
/// units8 × price8 is baht at 16 decimal places; satang are 100 per baht and units are 1e8,
/// so dividing by 1e14 lands on whole satang.
const PRICE_DENOMINATOR: i128 = 100_000_000_000_000;

pub const ASSET_CLASSES: &[&str] = &["fund", "stock", "crypto", "gold"];

pub fn is_asset_class(asset_class: &str) -> bool {
    ASSET_CLASSES.contains(&asset_class)
}

/// One holding as the Wallet tab reads it, with its value worked out at read time.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HoldingItem {
    pub id: String,
    pub account_id: String,
    pub asset_class: String,
    pub market: Option<String>,
    pub name: String,
    pub symbol: String,
    /// Canonical decimal text, e.g. `"0.0425"`.
    pub units: String,
    pub value_satang: Option<i64>,
    /// The instant of the check or platform price that produced the value.
    pub value_as_of: Option<String>,
    /// `"check"` or `"feed"`, or `None` when the value is unknown.
    pub price_source: Option<String>,
    pub cost_satang: Option<i64>,
    pub gain_satang: Option<i64>,
    /// The holding's latest check, or its creation stamp when it has none.
    pub checked_at: String,
}

/// One holding row for the backup JSON.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HoldingExport {
    pub id: String,
    pub account_id: String,
    pub asset_class: String,
    pub market: Option<String>,
    pub name: String,
    pub symbol: String,
    pub created_at: String,
}

/// One holding check row for the backup JSON. Checks are append-only.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HoldingCheckExport {
    pub id: String,
    pub holding_id: String,
    pub units: String,
    pub value_satang: Option<i64>,
    pub cost_satang: Option<i64>,
    pub local_date: String,
    pub set_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddHoldingInput {
    pub account_id: String,
    pub asset_class: String,
    pub market: Option<String>,
    pub name: String,
    pub units: String,
    pub value_satang: Option<i64>,
    pub cost_satang: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateHoldingInput {
    pub holding_id: String,
    pub name: String,
    pub units: String,
    pub value_satang: Option<i64>,
    pub cost_satang: Option<i64>,
}

/// One row of a platform price file, before it is stored.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceRow {
    pub symbol: String,
    /// `th` or `us` for a stock, absent otherwise.
    pub market: Option<String>,
    /// Baht per unit as a decimal string.
    pub price_thb: String,
    pub price_as_of: String,
}

/// One check, reduced to what the value rule needs.
#[derive(Debug, Clone, PartialEq)]
pub struct ValueCheck {
    pub units: String,
    pub value_satang: Option<i64>,
    pub set_at: String,
}

/// The platform's price for one instrument.
#[derive(Debug, Clone, PartialEq)]
pub struct PriceQuote {
    pub price_thb: String,
    pub price_as_of: String,
}

/// A holding's value and where it came from.
#[derive(Debug, Clone, PartialEq)]
pub struct HoldingValue {
    pub value_satang: Option<i64>,
    pub value_as_of: Option<String>,
    pub price_source: Option<String>,
}

/// Parses a decimal into its canonical text and its value at 8 decimal places, truncating
/// anything past the 8th fraction digit. The grammar is `^[0-9]+(\.[0-9]+)?$`.
fn parse_decimal(
    text: &str,
    max_integer_digits: usize,
    max_fraction_digits: usize,
    max_value: i128,
    error: &str,
) -> Result<(String, i128), String> {
    let invalid = || error.to_string();
    let (int_part, frac_part) = match text.split_once('.') {
        Some((int_part, frac_part)) => (int_part, Some(frac_part)),
        None => (text, None),
    };
    if int_part.is_empty() || !int_part.bytes().all(|b| b.is_ascii_digit()) {
        return Err(invalid());
    }
    if let Some(fraction) = frac_part {
        if fraction.is_empty() || !fraction.bytes().all(|b| b.is_ascii_digit()) {
            return Err(invalid());
        }
        if fraction.len() > max_fraction_digits {
            return Err(invalid());
        }
    }
    // The limit counts the digits typed, leading zeros included, as the ADR states it.
    if int_part.len() > max_integer_digits {
        return Err(invalid());
    }
    let significant = int_part.trim_start_matches('0');
    let whole: i128 = if significant.is_empty() {
        0
    } else {
        significant.parse().map_err(|_| invalid())?
    };
    let mut fraction_digits = [b'0'; UNITS_SCALE as usize];
    if let Some(fraction) = frac_part {
        for (slot, byte) in fraction_digits.iter_mut().zip(fraction.bytes()) {
            *slot = byte;
        }
    }
    let fraction: i128 = std::str::from_utf8(&fraction_digits)
        .map_err(|_| invalid())?
        .parse()
        .map_err(|_| invalid())?;
    let scaled = whole
        .checked_mul(UNITS_SCALE_FACTOR)
        .and_then(|value| value.checked_add(fraction))
        .ok_or_else(invalid)?;
    if scaled > max_value.checked_mul(UNITS_SCALE_FACTOR).ok_or_else(invalid)? {
        return Err(invalid());
    }
    let canonical_integer = if significant.is_empty() {
        "0"
    } else {
        significant
    };
    let canonical_fraction = frac_part.map(|f| f.trim_end_matches('0')).unwrap_or("");
    let canonical = if canonical_fraction.is_empty() {
        canonical_integer.to_string()
    } else {
        format!("{canonical_integer}.{canonical_fraction}")
    };
    Ok((canonical, scaled))
}

/// Parses and canonicalises a units string: `^[0-9]+(\.[0-9]+)?$` after the app has removed
/// commas and spaces, at most 13 integer digits, 18 fraction digits and 1,000,000,000,000
/// units (`units_invalid`). `"007.50"` becomes `"7.5"`; `0` is allowed (a sold-out holding).
pub fn parse_units(text: &str) -> Result<String, String> {
    parse_decimal(
        text,
        MAX_UNITS_INTEGER_DIGITS,
        MAX_UNITS_FRACTION_DIGITS,
        MAX_UNITS,
        "units_invalid",
    )
    .and_then(|(canonical, scaled)| {
        // A non-zero amount below 0.00000001 would be worth 0 at 8 places: refuse it rather
        // than read it as sold out.
        if scaled == 0 && canonical != "0" {
            Err("units_invalid".to_string())
        } else {
            Ok(canonical)
        }
    })
}

fn units_at_scale(text: &str) -> Option<i128> {
    parse_decimal(
        text,
        MAX_UNITS_INTEGER_DIGITS,
        MAX_UNITS_FRACTION_DIGITS,
        MAX_UNITS,
        "units_invalid",
    )
    .ok()
    .map(|(_, scaled)| scaled)
}

/// Parses a platform price: the units grammar, at most 1,000,000,000 baht per unit.
fn parse_price(text: &str) -> Result<(String, i128), String> {
    parse_decimal(
        text,
        MAX_PRICE_INTEGER_DIGITS,
        MAX_PRICE_FRACTION_DIGITS,
        MAX_PRICE,
        "price_invalid",
    )
}

/// The instrument key a price file and a holding both use:
/// `fund:<SYMBOL>`, `crypto:<SYMBOL>`, `gold:<SYMBOL>`, `stock:th:<SYMBOL>` or
/// `stock:us:<SYMBOL>`. The caller validates the asset class and market first.
pub fn instrument_key(asset_class: &str, market: Option<&str>, symbol: &str) -> String {
    match asset_class {
        "stock" => format!("stock:{}:{symbol}", market.unwrap_or("")),
        _ => format!("{asset_class}:{symbol}"),
    }
}

/// A holding name, trimmed, 1 to 40 characters (`holding_name_invalid`), and its symbol:
/// the name upper-cased with inner whitespace runs collapsed to one space.
fn clean_name(name: &str) -> Result<(String, String), String> {
    let trimmed = name.trim();
    let length = trimmed.chars().count();
    if length == 0 || length > 40 {
        return Err("holding_name_invalid".to_string());
    }
    let symbol = trimmed
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_uppercase();
    Ok((trimmed.to_string(), symbol))
}

/// `th` or `us` for a stock and nothing otherwise (`market_invalid`). Empty is absent.
fn clean_market(asset_class: &str, market: Option<&str>) -> Result<Option<String>, String> {
    let market = market.map(str::trim).filter(|value| !value.is_empty());
    match (asset_class, market) {
        ("stock", Some("th" | "us")) => Ok(market.map(str::to_string)),
        ("stock", _) => Err("market_invalid".to_string()),
        (_, None) => Ok(None),
        (_, Some(_)) => Err("market_invalid".to_string()),
    }
}

fn clean_amount(value: Option<i64>) -> Result<Option<i64>, String> {
    match value {
        Some(amount) if !(0..=MAX_AMOUNT_SATANG).contains(&amount) => {
            Err("amount_invalid".to_string())
        }
        other => Ok(other),
    }
}

fn clean_feed_symbol(symbol: &str) -> Option<String> {
    let symbol = symbol
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_uppercase();
    if symbol.is_empty() || symbol.chars().count() > 40 {
        return None;
    }
    Some(symbol)
}

/// The instant of an RFC 3339 stamp, or `None` when it does not parse.
fn instant_of(stamp: &str) -> Option<i64> {
    DateTime::parse_from_rfc3339(stamp)
        .ok()
        .map(|instant| instant.timestamp_micros())
}

/// Rounds `numerator / denominator` half up. Every amount here is non-negative; a negative
/// or non-positive input makes the result unknown.
fn round_half_up(numerator: i128, denominator: i128) -> Option<i128> {
    if numerator < 0 || denominator <= 0 {
        return None;
    }
    let doubled_denominator = denominator.checked_mul(2)?;
    numerator
        .checked_mul(2)?
        .checked_add(denominator)?
        .checked_div(doubled_denominator)
}

/// A computed value in satang, or unknown above the money limit every typed amount keeps,
/// so a wallet's sums cannot wrap and the app's numbers stay exact.
fn in_satang(value: i128) -> Option<i64> {
    i64::try_from(value)
        .ok()
        .filter(|satang| *satang <= MAX_AMOUNT_SATANG)
}

/// A holding's value, exactly ADR 0014's rule:
///
/// - with `L` the latest check by parsed instant, `L.units` of 0 means 0;
/// - otherwise the candidates are the latest check with a value and more than 0 units, and
///   the platform price; the newer instant wins and a tie goes to the check;
/// - the value is `L.value` itself, `round(L.units × C.value ÷ C.units)` for an older check
///   `C`, or `round(L.units × price × 100)` for the platform price; unknown with no candidate.
///
/// An overflow makes the value unknown rather than wrong.
pub fn compute_value(checks: &[ValueCheck], quote: Option<&PriceQuote>) -> HoldingValue {
    let unknown = || HoldingValue {
        value_satang: None,
        value_as_of: None,
        price_source: None,
    };
    let Some((latest_index, latest)) = checks
        .iter()
        .enumerate()
        .max_by_key(|(index, check)| (instant_of(&check.set_at).unwrap_or(i64::MIN), *index))
    else {
        return unknown();
    };
    let Some(latest_units) = units_at_scale(&latest.units) else {
        return unknown();
    };
    if latest_units == 0 {
        return HoldingValue {
            value_satang: Some(0),
            value_as_of: Some(latest.set_at.clone()),
            price_source: Some("check".to_string()),
        };
    }

    let check_candidate = checks
        .iter()
        .enumerate()
        .filter(|(_, check)| check.value_satang.is_some())
        .filter(|(_, check)| units_at_scale(&check.units).is_some_and(|units| units > 0))
        .max_by_key(|(index, check)| (instant_of(&check.set_at).unwrap_or(i64::MIN), *index));

    let feed_candidate = quote.and_then(|quote| {
        let price = parse_price(&quote.price_thb).ok()?.1;
        let instant = instant_of(&quote.price_as_of)?;
        Some((quote, price, instant))
    });

    let feed_wins = match (
        check_candidate.map(|(_, check)| instant_of(&check.set_at).unwrap_or(i64::MIN)),
        feed_candidate.map(|(_, _, instant)| instant),
    ) {
        (None, Some(_)) => true,
        (Some(check), Some(feed)) => feed > check,
        _ => false,
    };

    if feed_wins {
        let Some((feed, price, _)) = feed_candidate else {
            return unknown();
        };
        let Some(value) = latest_units
            .checked_mul(price)
            .and_then(|numerator| round_half_up(numerator, PRICE_DENOMINATOR))
            .and_then(in_satang)
        else {
            return unknown();
        };
        return HoldingValue {
            value_satang: Some(value),
            value_as_of: Some(feed.price_as_of.clone()),
            price_source: Some("feed".to_string()),
        };
    }

    let Some((candidate_index, candidate)) = check_candidate else {
        return unknown();
    };
    if candidate_index == latest_index {
        let Some(value) = latest.value_satang else {
            return unknown();
        };
        return HoldingValue {
            value_satang: Some(value),
            value_as_of: Some(latest.set_at.clone()),
            price_source: Some("check".to_string()),
        };
    }
    let Some(candidate_units) = units_at_scale(&candidate.units) else {
        return unknown();
    };
    let Some(candidate_value) = candidate.value_satang else {
        return unknown();
    };
    let Some(value) = latest_units
        .checked_mul(i128::from(candidate_value))
        .and_then(|numerator| round_half_up(numerator, candidate_units))
        .and_then(in_satang)
    else {
        return unknown();
    };
    HoldingValue {
        value_satang: Some(value),
        value_as_of: Some(candidate.set_at.clone()),
        price_source: Some("check".to_string()),
    }
}

fn account_kind(conn: &Connection, account_id: &str) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT kind FROM accounts WHERE id = ?1",
        params![account_id],
        |row| row.get::<_, String>(0),
    )
    .optional()
    .map_err(|error| format!("query account: {error}"))
}

fn holding_rows(
    conn: &Connection,
    account_id: Option<&str>,
) -> Result<Vec<HoldingExport>, String> {
    let mut rows = Vec::new();
    match account_id {
        Some(account_id) => {
            let mut stmt = conn
                .prepare(
                    "SELECT id, account_id, asset_class, market, name, symbol, created_at
                     FROM holdings WHERE account_id = ?1 ORDER BY created_at, id",
                )
                .map_err(|error| format!("prepare holdings: {error}"))?;
            let mapped = stmt
                .query_map(params![account_id], holding_from_row)
                .map_err(|error| format!("query holdings: {error}"))?;
            for row in mapped {
                rows.push(row.map_err(|error| error.to_string())?);
            }
        }
        None => {
            let mut stmt = conn
                .prepare(
                    "SELECT id, account_id, asset_class, market, name, symbol, created_at
                     FROM holdings ORDER BY account_id, created_at, id",
                )
                .map_err(|error| format!("prepare holdings: {error}"))?;
            let mapped = stmt
                .query_map([], holding_from_row)
                .map_err(|error| format!("query holdings: {error}"))?;
            for row in mapped {
                rows.push(row.map_err(|error| error.to_string())?);
            }
        }
    }
    Ok(rows)
}

fn holding_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<HoldingExport> {
    Ok(HoldingExport {
        id: row.get(0)?,
        account_id: row.get(1)?,
        asset_class: row.get(2)?,
        market: row.get(3)?,
        name: row.get(4)?,
        symbol: row.get(5)?,
        created_at: row.get(6)?,
    })
}

fn holding_by_id(conn: &Connection, id: &str) -> Result<Option<HoldingExport>, String> {
    conn.query_row(
        "SELECT id, account_id, asset_class, market, name, symbol, created_at
         FROM holdings WHERE id = ?1",
        params![id],
        holding_from_row,
    )
    .optional()
    .map_err(|error| format!("query holding: {error}"))
}

fn checks_for_holding(
    conn: &Connection,
    holding_id: &str,
) -> Result<Vec<HoldingCheckExport>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, holding_id, units, value_satang, cost_satang, local_date, set_at
             FROM holding_checks WHERE holding_id = ?1 ORDER BY set_at, id",
        )
        .map_err(|error| format!("prepare holding checks: {error}"))?;
    let rows = stmt
        .query_map(params![holding_id], |row| {
            Ok(HoldingCheckExport {
                id: row.get(0)?,
                holding_id: row.get(1)?,
                units: row.get(2)?,
                value_satang: row.get(3)?,
                cost_satang: row.get(4)?,
                local_date: row.get(5)?,
                set_at: row.get(6)?,
            })
        })
        .map_err(|error| format!("query holding checks: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())
}

fn price_for_key(conn: &Connection, key: &str) -> Result<Option<PriceQuote>, String> {
    conn.query_row(
        "SELECT price_thb, price_as_of FROM instrument_prices WHERE instrument_key = ?1",
        params![key],
        |row| {
            Ok(PriceQuote {
                price_thb: row.get(0)?,
                price_as_of: row.get(1)?,
            })
        },
    )
    .optional()
    .map_err(|error| format!("query instrument price: {error}"))
}

fn value_check(check: &HoldingCheckExport) -> ValueCheck {
    ValueCheck {
        units: check.units.clone(),
        value_satang: check.value_satang,
        set_at: check.set_at.clone(),
    }
}

/// One Wallet's holdings, valued and sorted: known value first, largest first, then by name.
pub fn holdings_for_account(
    conn: &Connection,
    account_id: &str,
) -> Result<Vec<HoldingItem>, String> {
    let mut items = Vec::new();
    for holding in holding_rows(conn, Some(account_id))? {
        let checks = checks_for_holding(conn, &holding.id)?;
        let key = instrument_key(
            &holding.asset_class,
            holding.market.as_deref(),
            &holding.symbol,
        );
        let quote = price_for_key(conn, &key)?;
        let value_checks: Vec<ValueCheck> = checks.iter().map(value_check).collect();
        let value = compute_value(&value_checks, quote.as_ref());
        let latest = checks
            .iter()
            .max_by_key(|check| (instant_of(&check.set_at).unwrap_or(i64::MIN), check.id.clone()));
        let cost_satang = latest.and_then(|check| check.cost_satang);
        let gain_satang = match (value.value_satang, cost_satang) {
            (Some(value), Some(cost)) => i64::try_from(i128::from(value) - i128::from(cost)).ok(),
            _ => None,
        };
        items.push(HoldingItem {
            id: holding.id,
            account_id: holding.account_id,
            asset_class: holding.asset_class,
            market: holding.market,
            name: holding.name,
            symbol: holding.symbol,
            units: latest.map_or_else(
                || {
                    value_checks
                        .last()
                        .map(|check| check.units.clone())
                        .unwrap_or_else(|| "0".to_string())
                },
                |check| check.units.clone(),
            ),
            value_satang: value.value_satang,
            value_as_of: value.value_as_of,
            price_source: value.price_source,
            cost_satang,
            gain_satang,
            checked_at: latest
                .map_or_else(|| holding.created_at.clone(), |check| check.set_at.clone()),
        });
    }
    items.sort_by(|left, right| {
        right
            .value_satang
            .cmp(&left.value_satang)
            .then_with(|| left.name.cmp(&right.name))
            .then_with(|| left.id.cmp(&right.id))
    });
    Ok(items)
}

/// Every holding, for the backup JSON.
pub fn list_all_holdings(conn: &Connection) -> Result<Vec<HoldingExport>, String> {
    holding_rows(conn, None)
}

/// Every holding check, for the backup JSON.
pub fn list_all_holding_checks(conn: &Connection) -> Result<Vec<HoldingCheckExport>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, holding_id, units, value_satang, cost_satang, local_date, set_at
             FROM holding_checks ORDER BY holding_id, set_at, id",
        )
        .map_err(|error| format!("prepare holding checks: {error}"))?;
    let rows = stmt
        .query_map([], |row| {
            Ok(HoldingCheckExport {
                id: row.get(0)?,
                holding_id: row.get(1)?,
                units: row.get(2)?,
                value_satang: row.get(3)?,
                cost_satang: row.get(4)?,
                local_date: row.get(5)?,
                set_at: row.get(6)?,
            })
        })
        .map_err(|error| format!("query holding checks: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())
}

fn ensure_key_free(
    conn: &Connection,
    account_id: &str,
    key: &str,
    exclude_id: Option<&str>,
) -> Result<(), String> {
    let taken = holding_rows(conn, Some(account_id))?.into_iter().any(|holding| {
        Some(holding.id.as_str()) != exclude_id
            && instrument_key(
                &holding.asset_class,
                holding.market.as_deref(),
                &holding.symbol,
            ) == key
    });
    if taken {
        return Err("holding_taken".to_string());
    }
    Ok(())
}

fn insert_check(
    conn: &Connection,
    holding_id: &str,
    units: &str,
    value_satang: Option<i64>,
    cost_satang: Option<i64>,
    local_date: &str,
    set_at: &str,
) -> Result<(), String> {
    conn.execute(
        "INSERT INTO holding_checks (id, holding_id, units, value_satang, cost_satang, local_date, set_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            Uuid::new_v4().to_string(),
            holding_id,
            units,
            value_satang,
            cost_satang,
            local_date,
            set_at
        ],
    )
    .map_err(|error| format!("insert holding check: {error}"))?;
    Ok(())
}

/// Writes a holding, its first check and `accounts.enabled = 1` in one transaction. Returns
/// the new holding's id. The Wallet must be kind `bank`, `wallet` or `invest`, and one Wallet
/// cannot hold the same instrument twice.
pub fn add_holding(conn: &Connection, input: &AddHoldingInput) -> Result<String, String> {
    let kind = account_kind(conn, &input.account_id)?;
    if !kind.is_some_and(|kind| matches!(kind.as_str(), "bank" | "wallet" | "invest")) {
        return Err("unknown_account".to_string());
    }
    if !is_asset_class(&input.asset_class) {
        return Err("asset_class_invalid".to_string());
    }
    let market = clean_market(&input.asset_class, input.market.as_deref())?;
    let (name, symbol) = clean_name(&input.name)?;
    let units = parse_units(&input.units)?;
    let value_satang = clean_amount(input.value_satang)?;
    let cost_satang = clean_amount(input.cost_satang)?;
    let key = instrument_key(&input.asset_class, market.as_deref(), &symbol);

    let now = Local::now();
    let set_at = now.to_rfc3339();
    let local_date = now.format("%Y-%m-%d").to_string();
    let id = Uuid::new_v4().to_string();

    let tx = conn
        .unchecked_transaction()
        .map_err(|error| format!("begin holding insert: {error}"))?;
    ensure_key_free(&tx, &input.account_id, &key, None)?;
    tx.execute(
        "INSERT INTO holdings (id, account_id, asset_class, market, name, symbol, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            id,
            input.account_id,
            input.asset_class,
            market,
            name,
            symbol,
            set_at
        ],
    )
    .map_err(|error| format!("insert holding: {error}"))?;
    insert_check(&tx, &id, &units, value_satang, cost_satang, &local_date, &set_at)?;
    tx.execute(
        "UPDATE accounts SET enabled = 1 WHERE id = ?1",
        params![input.account_id],
    )
    .map_err(|error| format!("enable wallet: {error}"))?;
    tx.commit()
        .map_err(|error| format!("commit holding insert: {error}"))?;
    Ok(id)
}

/// Renames a holding (re-checking its instrument key) and appends a check, in one transaction.
pub fn update_holding(conn: &Connection, input: &UpdateHoldingInput) -> Result<(), String> {
    let holding =
        holding_by_id(conn, &input.holding_id)?.ok_or_else(|| "unknown_holding".to_string())?;
    let (name, symbol) = clean_name(&input.name)?;
    let units = parse_units(&input.units)?;
    let value_satang = clean_amount(input.value_satang)?;
    let cost_satang = clean_amount(input.cost_satang)?;
    let key = instrument_key(
        &holding.asset_class,
        holding.market.as_deref(),
        &symbol,
    );

    let now = Local::now();
    let set_at = now.to_rfc3339();
    let local_date = now.format("%Y-%m-%d").to_string();

    let tx = conn
        .unchecked_transaction()
        .map_err(|error| format!("begin holding update: {error}"))?;
    ensure_key_free(&tx, &holding.account_id, &key, Some(&holding.id))?;
    tx.execute(
        "UPDATE holdings SET name = ?2, symbol = ?3 WHERE id = ?1",
        params![holding.id, name, symbol],
    )
    .map_err(|error| format!("update holding: {error}"))?;
    insert_check(
        &tx,
        &holding.id,
        &units,
        value_satang,
        cost_satang,
        &local_date,
        &set_at,
    )?;
    tx.commit()
        .map_err(|error| format!("commit holding update: {error}"))
}

/// Deletes a holding and its checks in one transaction. Records are never touched.
pub fn remove_holding(conn: &Connection, holding_id: &str) -> Result<(), String> {
    let holding = holding_by_id(conn, holding_id)?.ok_or_else(|| "unknown_holding".to_string())?;
    let tx = conn
        .unchecked_transaction()
        .map_err(|error| format!("begin holding removal: {error}"))?;
    let deleted = tx
        .execute("DELETE FROM holdings WHERE id = ?1", params![holding_id])
        .map_err(|error| format!("delete holding: {error}"))?;
    if deleted == 0 {
        return Err("unknown_holding".to_string());
    }
    tx.execute(
        "DELETE FROM holding_checks WHERE holding_id = ?1",
        params![holding_id],
    )
    .map_err(|error| format!("delete holding checks: {error}"))?;
    // An investment app left with nothing (no holding, check, pocket or record) is hidden
    // again, as it was before it was added, so it leaves every picker (ADR 0014).
    tx.execute(
        "UPDATE accounts SET enabled = 0
         WHERE id = ?1 AND kind = 'invest'
           AND NOT EXISTS (SELECT 1 FROM holdings WHERE account_id = ?1)
           AND NOT EXISTS (SELECT 1 FROM balance_anchors WHERE account_id = ?1)
           AND NOT EXISTS (SELECT 1 FROM pockets WHERE account_id = ?1)
           AND NOT EXISTS (SELECT 1 FROM records WHERE account_id = ?1 OR to_account_id = ?1)",
        params![holding.account_id],
    )
    .map_err(|error| format!("hide unused investment app: {error}"))?;
    tx.commit()
        .map_err(|error| format!("commit holding removal: {error}"))
}

/// Stores the rows of one platform price file whose `priceAsOf` is newer than the stored one,
/// dropping any row that breaks the price grammar or names an invalid instrument. Returns how
/// many rows were stored. Not exposed as a command: the feed client comes later.
pub fn upsert_instrument_prices(
    conn: &Connection,
    asset_class: &str,
    rows: &[PriceRow],
) -> Result<usize, String> {
    if !is_asset_class(asset_class) {
        return Err("asset_class_invalid".to_string());
    }
    let fetched_at = Local::now().to_rfc3339();
    let mut stored = 0usize;
    for row in rows {
        let Ok(market) = clean_market(asset_class, row.market.as_deref()) else {
            continue;
        };
        let Ok((price_thb, _)) = parse_price(&row.price_thb) else {
            continue;
        };
        let Some(instant) = instant_of(&row.price_as_of) else {
            continue;
        };
        let Some(symbol) = clean_feed_symbol(&row.symbol) else {
            continue;
        };
        let key = instrument_key(asset_class, market.as_deref(), &symbol);
        let current: Option<String> = conn
            .query_row(
                "SELECT price_as_of FROM instrument_prices WHERE instrument_key = ?1",
                params![key],
                |result| result.get(0),
            )
            .optional()
            .map_err(|error| format!("query instrument price: {error}"))?;
        if current
            .as_deref()
            .and_then(instant_of)
            .is_some_and(|old| instant <= old)
        {
            continue;
        }
        conn.execute(
            "INSERT INTO instrument_prices (instrument_key, price_thb, price_as_of, fetched_at)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(instrument_key) DO UPDATE SET
               price_thb = excluded.price_thb,
               price_as_of = excluded.price_as_of,
               fetched_at = excluded.fetched_at",
            params![key, price_thb, row.price_as_of, fetched_at],
        )
        .map_err(|error| format!("store instrument price: {error}"))?;
        stored += 1;
    }
    Ok(stored)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::init_db;
    use std::path::{Path, PathBuf};

    fn temp_db() -> (Connection, PathBuf) {
        let path = std::env::temp_dir().join(format!("moojot-holdings-{}.sqlite3", Uuid::new_v4()));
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

    fn check(units: &str, value: Option<i64>, set_at: &str) -> ValueCheck {
        ValueCheck {
            units: units.to_string(),
            value_satang: value,
            set_at: set_at.to_string(),
        }
    }

    fn quote(price: &str, as_of: &str) -> PriceQuote {
        PriceQuote {
            price_thb: price.to_string(),
            price_as_of: as_of.to_string(),
        }
    }

    fn holding_input(account: &str, name: &str, units: &str) -> AddHoldingInput {
        AddHoldingInput {
            account_id: account.to_string(),
            asset_class: "crypto".to_string(),
            market: None,
            name: name.to_string(),
            units: units.to_string(),
            value_satang: Some(10_000),
            cost_satang: None,
        }
    }

    #[test]
    fn units_are_canonical_exact_decimals() {
        assert_eq!(parse_units("007.50").as_deref(), Ok("7.5"));
        assert_eq!(parse_units("0").as_deref(), Ok("0"));
        assert_eq!(parse_units("0.000").as_deref(), Ok("0"));
        assert_eq!(parse_units("999999999999").as_deref(), Ok("999999999999"));
        assert_eq!(
            parse_units("0000000000007").as_deref(),
            Ok("7"),
            "13 integer digits, leading zeros included, are accepted"
        );
        assert_eq!(
            parse_units("00000000000007"),
            Err("units_invalid".to_string()),
            "14 integer digits are refused even when they only pad a small value"
        );
        assert_eq!(
            parse_units("1.000000000000000001").as_deref(),
            Ok("1.000000000000000001"),
            "the stored text keeps the fraction the person typed"
        );
        assert_eq!(
            units_at_scale("1.000000000000000001"),
            Some(100_000_000),
            "arithmetic truncates past the 8th place"
        );
        assert_eq!(parse_units("0.123456789012345678").as_deref(), Ok("0.123456789012345678"));
        assert_eq!(parse_units("1,000"), Err("units_invalid".to_string()));
        assert_eq!(parse_units(" 7.5"), Err("units_invalid".to_string()));
        assert_eq!(parse_units("0.1234567890123456789"), Err("units_invalid".to_string()));
        assert_eq!(parse_units("1000000000001"), Err("units_invalid".to_string()));
        assert_eq!(parse_units("1000000000000.5"), Err("units_invalid".to_string()));
        assert_eq!(parse_units(".5"), Err("units_invalid".to_string()));
        assert_eq!(parse_units("5."), Err("units_invalid".to_string()));
        assert_eq!(parse_units("-1"), Err("units_invalid".to_string()));
        assert_eq!(parse_units("1e3"), Err("units_invalid".to_string()));
    }

    #[test]
    fn zero_units_are_worth_zero() {
        let value = compute_value(&[check("0", None, "2026-03-01T10:00:00+07:00")], None);
        assert_eq!(value.value_satang, Some(0));
        assert_eq!(value.price_source.as_deref(), Some("check"));
    }

    #[test]
    fn the_latest_check_with_a_value_is_exact() {
        let value = compute_value(
            &[check("2", Some(10_000), "2026-03-01T10:00:00+07:00")],
            None,
        );
        assert_eq!(value.value_satang, Some(10_000));
        assert_eq!(
            value.value_as_of.as_deref(),
            Some("2026-03-01T10:00:00+07:00")
        );
        assert_eq!(value.price_source.as_deref(), Some("check"));
    }

    #[test]
    fn a_later_check_without_a_value_scales_the_last_one_seen() {
        let value = compute_value(
            &[
                check("2", Some(10_000), "2026-03-01T10:00:00+07:00"),
                check("3", None, "2026-03-02T10:00:00+07:00"),
            ],
            None,
        );
        assert_eq!(value.value_satang, Some(15_000));
        assert_eq!(
            value.value_as_of.as_deref(),
            Some("2026-03-01T10:00:00+07:00"),
            "the value is as of the check whose price it uses"
        );
    }

    #[test]
    fn a_newer_platform_price_wins_and_multiplies_the_units() {
        let value = compute_value(
            &[check("2", Some(10_000), "2026-03-01T10:00:00+07:00")],
            Some(&quote("55.5", "2026-03-02T10:00:00+07:00")),
        );
        assert_eq!(value.value_satang, Some(11_100));
        assert_eq!(value.price_source.as_deref(), Some("feed"));
        assert_eq!(
            value.value_as_of.as_deref(),
            Some("2026-03-02T10:00:00+07:00")
        );
    }

    #[test]
    fn a_newer_check_beats_an_older_platform_price() {
        let value = compute_value(
            &[check("2", Some(10_000), "2026-03-02T10:00:00+07:00")],
            Some(&quote("55.5", "2026-03-01T10:00:00+07:00")),
        );
        assert_eq!(value.value_satang, Some(10_000));
        assert_eq!(value.price_source.as_deref(), Some("check"));
    }

    #[test]
    fn equal_instants_go_to_the_check() {
        let stamp = "2026-03-02T10:00:00+07:00";
        let value = compute_value(&[check("2", Some(10_000), stamp)], Some(&quote("55.5", stamp)));
        assert_eq!(value.value_satang, Some(10_000));
        assert_eq!(value.price_source.as_deref(), Some("check"));
    }

    #[test]
    fn no_candidate_leaves_the_value_unknown() {
        let value = compute_value(&[check("2", None, "2026-03-01T10:00:00+07:00")], None);
        assert_eq!(value.value_satang, None);
        assert_eq!(value.value_as_of, None);
        assert_eq!(value.price_source, None);
        assert_eq!(compute_value(&[], None).value_satang, None);
    }

    #[test]
    fn the_value_rounds_half_up_to_the_satang() {
        let value = compute_value(
            &[check("3", None, "2026-03-01T10:00:00+07:00")],
            Some(&quote("33.335", "2026-03-02T10:00:00+07:00")),
        );
        assert_eq!(value.value_satang, Some(10_001), "100.005 baht is 100.01");
    }

    #[test]
    fn a_stock_key_uses_its_market() {
        assert_eq!(
            instrument_key("stock", Some("th"), "PTT"),
            "stock:th:PTT"
        );
        assert_eq!(
            instrument_key("stock", Some("us"), "AAPL"),
            "stock:us:AAPL"
        );
        assert_eq!(instrument_key("fund", None, "K-USA-A(A)"), "fund:K-USA-A(A)");
        assert_eq!(instrument_key("gold", None, "GOLD965"), "gold:GOLD965");
    }

    #[test]
    fn an_overflow_makes_the_value_unknown() {
        let value = compute_value(
            &[check("1000000000000", None, "2026-03-01T10:00:00+07:00")],
            Some(&quote("1000000000", "2026-03-02T10:00:00+07:00")),
        );
        assert_eq!(value.value_satang, None);
        assert_eq!(value.price_source, None);
    }

    #[test]
    fn a_holding_needs_a_real_wallet_and_valid_fields() {
        let (conn, path) = temp_db();
        assert_eq!(
            add_holding(&conn, &holding_input("nope", "BTC", "1"))
                .unwrap_err()
                .as_str(),
            "unknown_account"
        );
        assert_eq!(
            add_holding(&conn, &holding_input("cash", "BTC", "1"))
                .unwrap_err()
                .as_str(),
            "unknown_account"
        );

        let mut input = holding_input("kbank", "BTC", "1");
        input.asset_class = "bond".to_string();
        assert_eq!(
            add_holding(&conn, &input).unwrap_err().as_str(),
            "asset_class_invalid"
        );

        let mut input = holding_input("kbank", "PTT", "1");
        input.asset_class = "stock".to_string();
        assert_eq!(
            add_holding(&conn, &input).unwrap_err().as_str(),
            "market_invalid"
        );
        input.market = Some("us".to_string());
        assert!(add_holding(&conn, &input).is_ok());
        input.market = Some("hk".to_string());
        input.name = "Other stock".to_string();
        assert_eq!(
            add_holding(&conn, &input).unwrap_err().as_str(),
            "market_invalid"
        );

        let mut input = holding_input("kbank", "BTC", "1");
        input.market = Some("th".to_string());
        assert_eq!(
            add_holding(&conn, &input).unwrap_err().as_str(),
            "market_invalid"
        );

        let mut input = holding_input("kbank", "   ", "1");
        assert_eq!(
            add_holding(&conn, &input).unwrap_err().as_str(),
            "holding_name_invalid"
        );
        input.name = "x".repeat(41);
        assert_eq!(
            add_holding(&conn, &input).unwrap_err().as_str(),
            "holding_name_invalid"
        );

        let input = holding_input("kbank", "ETH", "1,000");
        assert_eq!(
            add_holding(&conn, &input).unwrap_err().as_str(),
            "units_invalid"
        );

        let mut input = holding_input("kbank", "ETH", "1");
        input.value_satang = Some(-1);
        assert_eq!(
            add_holding(&conn, &input).unwrap_err().as_str(),
            "amount_invalid"
        );
        input.value_satang = Some(MAX_AMOUNT_SATANG + 1);
        assert_eq!(
            add_holding(&conn, &input).unwrap_err().as_str(),
            "amount_invalid"
        );
        cleanup(&path);
    }

    #[test]
    fn adding_a_holding_writes_its_first_check_and_enables_the_wallet() {
        let (conn, path) = temp_db();
        let enabled = |conn: &Connection| -> i64 {
            conn.query_row(
                "SELECT enabled FROM accounts WHERE id = 'bitkub'",
                [],
                |row| row.get(0),
            )
            .unwrap()
        };
        assert_eq!(enabled(&conn), 0, "investment apps are seeded disabled");

        let id = add_holding(&conn, &holding_input("bitkub", "บิทคอยน์ BTC", "0.0425")).unwrap();
        assert_eq!(enabled(&conn), 1);
        let checks = checks_for_holding(&conn, &id).unwrap();
        assert_eq!(checks.len(), 1);
        assert_eq!(checks[0].units, "0.0425");
        assert_eq!(checks[0].value_satang, Some(10_000));

        let holdings = holdings_for_account(&conn, "bitkub").unwrap();
        assert_eq!(holdings.len(), 1);
        assert_eq!(holdings[0].name, "บิทคอยน์ BTC");
        assert_eq!(holdings[0].symbol, "บิทคอยน์ BTC");
        assert_eq!(holdings[0].units, "0.0425");
        assert_eq!(holdings[0].value_satang, Some(10_000));
        assert_eq!(holdings[0].price_source.as_deref(), Some("check"));
        assert_eq!(holdings[0].checked_at, checks[0].set_at);
        cleanup(&path);
    }

    #[test]
    fn one_wallet_cannot_hold_the_same_instrument_twice() {
        let (conn, path) = temp_db();
        add_holding(&conn, &holding_input("kbank", "Bitcoin", "1")).unwrap();

        let duplicate = holding_input("kbank", "  bitcoin ", "2");
        assert_eq!(
            add_holding(&conn, &duplicate).unwrap_err().as_str(),
            "holding_taken",
            "the symbol is the name upper-cased, whitespace collapsed"
        );

        // The same instrument in another Wallet is a different holding.
        assert!(add_holding(&conn, &holding_input("scb", "Bitcoin", "2")).is_ok());
        cleanup(&path);
    }

    #[test]
    fn updating_a_holding_renames_it_and_appends_a_check() {
        let (conn, path) = temp_db();
        let id = add_holding(&conn, &holding_input("bitkub", "BTC", "2")).unwrap();

        update_holding(
            &conn,
            &UpdateHoldingInput {
                holding_id: id.clone(),
                name: "  Bitcoin  ".to_string(),
                units: "3".to_string(),
                value_satang: Some(20_000),
                cost_satang: Some(15_000),
            },
        )
        .unwrap();

        let checks = checks_for_holding(&conn, &id).unwrap();
        assert_eq!(checks.len(), 2, "a check is append-only");
        let holding = holding_by_id(&conn, &id).unwrap().unwrap();
        assert_eq!(holding.name, "Bitcoin");
        assert_eq!(holding.symbol, "BITCOIN");

        let item = holdings_for_account(&conn, "bitkub").unwrap().remove(0);
        assert_eq!(item.units, "3");
        assert_eq!(item.value_satang, Some(20_000));
        assert_eq!(item.cost_satang, Some(15_000));
        assert_eq!(item.gain_satang, Some(5_000));
        assert_eq!(
            item.checked_at,
            checks.last().unwrap().set_at,
            "the newest check carries the units"
        );

        assert_eq!(
            update_holding(
                &conn,
                &UpdateHoldingInput {
                    holding_id: "nope".to_string(),
                    name: "X".to_string(),
                    units: "1".to_string(),
                    value_satang: None,
                    cost_satang: None,
                }
            )
            .unwrap_err()
            .as_str(),
            "unknown_holding"
        );
        cleanup(&path);
    }

    #[test]
    fn removing_a_holding_deletes_it_and_its_checks() {
        let (conn, path) = temp_db();
        let id = add_holding(&conn, &holding_input("bitkub", "BTC", "1")).unwrap();
        remove_holding(&conn, &id).unwrap();
        assert!(holding_by_id(&conn, &id).unwrap().is_none());
        assert!(checks_for_holding(&conn, &id).unwrap().is_empty());
        assert!(holdings_for_account(&conn, "bitkub").unwrap().is_empty());
        assert_eq!(
            remove_holding(&conn, &id).unwrap_err().as_str(),
            "unknown_holding"
        );
        cleanup(&path);
    }

    #[test]
    fn holdings_are_sorted_by_known_value_then_name() {
        let (conn, path) = temp_db();
        add_holding(&conn, &holding_input("kbank", "Alpha", "1")).unwrap();
        let mut small = holding_input("kbank", "Bravo", "1");
        small.value_satang = Some(500);
        add_holding(&conn, &small).unwrap();
        let mut unknown = holding_input("kbank", "Charlie", "1");
        unknown.value_satang = None;
        add_holding(&conn, &unknown).unwrap();

        let names: Vec<String> = holdings_for_account(&conn, "kbank")
            .unwrap()
            .into_iter()
            .map(|holding| holding.name)
            .collect();
        assert_eq!(names, vec!["Alpha", "Bravo", "Charlie"]);
        cleanup(&path);
    }

    #[test]
    fn a_price_file_keeps_only_newer_rows_and_valid_grammars() {
        let (conn, path) = temp_db();
        let row = |price: &str, as_of: &str| PriceRow {
            symbol: "BTC".to_string(),
            market: None,
            price_thb: price.to_string(),
            price_as_of: as_of.to_string(),
        };

        assert_eq!(
            upsert_instrument_prices(
                &conn,
                "crypto",
                &[row("1500000", "2026-03-02T10:00:00+07:00")]
            )
            .unwrap(),
            1
        );
        // Older and equal instants are kept out.
        assert_eq!(
            upsert_instrument_prices(
                &conn,
                "crypto",
                &[
                    row("1400000", "2026-03-01T10:00:00+07:00"),
                    row("1550000", "2026-03-02T10:00:00+07:00"),
                ]
            )
            .unwrap(),
            0
        );
        // A broken row is dropped, not an error.
        assert_eq!(
            upsert_instrument_prices(
                &conn,
                "crypto",
                &[
                    row("1,500,000", "2026-03-03T10:00:00+07:00"),
                    row("-5", "2026-03-03T10:00:00+07:00"),
                    row("1.123456789", "2026-03-03T10:00:00+07:00"),
                ]
            )
            .unwrap(),
            0
        );
        assert_eq!(
            upsert_instrument_prices(
                &conn,
                "crypto",
                &[row("1600000", "2026-03-04T10:00:00+07:00")]
            )
            .unwrap(),
            1
        );

        let stored = price_for_key(&conn, "crypto:BTC").unwrap().unwrap();
        assert_eq!(stored.price_thb, "1600000");
        assert_eq!(stored.price_as_of, "2026-03-04T10:00:00+07:00");
        assert!(upsert_instrument_prices(&conn, "bond", &[]).is_err());
        cleanup(&path);
    }

    #[test]
    fn a_stored_price_values_a_check_that_has_no_value() {
        let (conn, path) = temp_db();
        let mut input = holding_input("kbank", "BTC", "2");
        input.value_satang = None;
        add_holding(&conn, &input).unwrap();
        assert_eq!(
            holdings_for_account(&conn, "kbank").unwrap()[0].value_satang,
            None
        );

        upsert_instrument_prices(
            &conn,
            "crypto",
            &[PriceRow {
                symbol: "BTC".to_string(),
                market: None,
                price_thb: "55.5".to_string(),
                price_as_of: "2099-03-02T10:00:00+07:00".to_string(),
            }],
        )
        .unwrap();
        let item = holdings_for_account(&conn, "kbank").unwrap().remove(0);
        assert_eq!(item.value_satang, Some(11_100));
        assert_eq!(item.price_source.as_deref(), Some("feed"));
        cleanup(&path);
    }

    #[test]
    fn the_backup_lists_holdings_and_their_checks() {
        let (conn, path) = temp_db();
        let id = add_holding(&conn, &holding_input("kbank", "BTC", "1")).unwrap();
        let holdings = list_all_holdings(&conn).unwrap();
        assert_eq!(holdings.len(), 1);
        assert_eq!(holdings[0].id, id);
        let checks = list_all_holding_checks(&conn).unwrap();
        assert_eq!(checks.len(), 1);
        assert_eq!(checks[0].holding_id, id);
        cleanup(&path);
    }

    fn enabled(conn: &Connection, id: &str) -> bool {
        conn.query_row("SELECT enabled FROM accounts WHERE id = ?1", params![id], |r| {
            r.get::<_, i64>(0)
        })
        .unwrap()
            == 1
    }

    #[test]
    fn removing_an_apps_last_holding_hides_it_again_unless_it_is_still_used() {
        let (conn, path) = temp_db();
        assert!(!enabled(&conn, "bitkub"), "seeded hidden");
        let btc = add_holding(&conn, &holding_input("bitkub", "BTC", "1")).unwrap();
        let eth = add_holding(&conn, &holding_input("bitkub", "ETH", "2")).unwrap();
        assert!(enabled(&conn, "bitkub"), "the first holding adds the app");
        remove_holding(&conn, &btc).unwrap();
        assert!(enabled(&conn, "bitkub"), "ETH still uses it");
        remove_holding(&conn, &eth).unwrap();
        assert!(!enabled(&conn, "bitkub"), "nothing left: hidden again");

        // A bank keeps its own enabled state, and a used app stays.
        let fund = add_holding(&conn, &holding_input("kbank", "K-USA-A(A)", "1")).unwrap();
        remove_holding(&conn, &fund).unwrap();
        assert!(enabled(&conn, "kbank"));
        let sol = add_holding(&conn, &holding_input("bitkub", "SOL", "1")).unwrap();
        conn.execute(
            "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
             VALUES ('a1', 'bitkub', NULL, 0, '2026-01-01', '2026-01-01T00:00:00+07:00')",
            [],
        )
        .unwrap();
        remove_holding(&conn, &sol).unwrap();
        assert!(enabled(&conn, "bitkub"), "its cash was checked");
        cleanup(&path);
    }

    #[test]
    fn units_below_the_eighth_place_are_refused_not_read_as_sold_out() {
        assert_eq!(parse_units("0.000000001"), Err("units_invalid".to_string()));
        assert_eq!(parse_units("0.00000001"), Ok("0.00000001".to_string()));
        assert_eq!(parse_units("0.000"), Ok("0".to_string()));
    }

    #[test]
    fn a_value_above_the_money_limit_is_unknown_not_wrapped() {
        assert_eq!(in_satang(MAX_AMOUNT_SATANG as i128), Some(MAX_AMOUNT_SATANG));
        assert_eq!(in_satang(MAX_AMOUNT_SATANG as i128 + 1), None);
    }
}
