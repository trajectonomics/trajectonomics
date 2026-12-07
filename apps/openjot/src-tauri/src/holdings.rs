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

/// The date a new holding's starting check carries: before every record date, so every buy
/// into the holding counts from it, whatever date the buy has now or is given later.
pub const BEFORE_EVERY_DATE: &str = "0000-01-01";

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
    /// Canonical decimal text, e.g. `"0.0425"`, including the counted buys.
    pub units: String,
    pub value_satang: Option<i64>,
    /// The instant of the check, buy or platform price that produced the value.
    pub value_as_of: Option<String>,
    /// `"check"`, `"buy"` or `"feed"`, or `None` when the value is unknown.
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

/// A holding described the way `add_holding` takes it, for a buy into something new.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewHoldingInput {
    pub account_id: String,
    pub asset_class: String,
    pub market: Option<String>,
    pub name: String,
}

/// A buy into an existing holding, or into a new one, in one command (ADR 0017).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuyHoldingInput {
    pub holding_id: Option<String>,
    pub new_holding: Option<NewHoldingInput>,
    pub record: crate::db::RecordInput,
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
    pub cost_satang: Option<i64>,
    pub local_date: String,
    pub set_at: String,
}

/// One buy, reduced to what the value rule needs (ADR 0017). A buy is a record of kind
/// `transfer` whose target is a holding.
#[derive(Debug, Clone, PartialEq)]
pub struct ValueBuy {
    pub units: String,
    pub amount_satang: i64,
    pub local_date: String,
    pub created_at: String,
}

/// The platform's price for one instrument.
#[derive(Debug, Clone, PartialEq)]
pub struct PriceQuote {
    pub price_thb: String,
    pub price_as_of: String,
}

/// A holding's value, units and cost, and where the value came from.
#[derive(Debug, Clone, PartialEq)]
pub struct HoldingValue {
    pub value_satang: Option<i64>,
    pub value_as_of: Option<String>,
    /// `"check"`, `"buy"` or `"feed"`, or `None` when the value is unknown.
    pub price_source: Option<String>,
    /// The holding's units including the counted buys, canonical decimal text.
    pub units: String,
    /// The latest check's cost plus the counted buys' amounts, or unknown.
    pub cost_satang: Option<i64>,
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

/// Units at the exact 18 decimal places ADR 0017 adds them with. The units grammar allows at
/// most 18 fraction digits, so nothing is truncated.
const UNITS_EXACT_FACTOR: i128 = 1_000_000_000_000_000_000;

fn units_at_18(text: &str) -> Option<i128> {
    let (int_part, frac_part) = match text.split_once('.') {
        Some((int_part, frac_part)) => (int_part, Some(frac_part)),
        None => (text, None),
    };
    if int_part.is_empty() || !int_part.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    if int_part.len() > MAX_UNITS_INTEGER_DIGITS {
        return None;
    }
    if let Some(fraction) = frac_part
        && (fraction.is_empty()
            || !fraction.bytes().all(|b| b.is_ascii_digit())
            || fraction.len() > MAX_UNITS_FRACTION_DIGITS)
        {
            return None;
        }
    let significant = int_part.trim_start_matches('0');
    let whole: i128 = if significant.is_empty() {
        0
    } else {
        significant.parse().ok()?
    };
    let mut fraction_digits = [b'0'; MAX_UNITS_FRACTION_DIGITS];
    if let Some(fraction) = frac_part {
        for (slot, byte) in fraction_digits.iter_mut().zip(fraction.bytes()) {
            *slot = byte;
        }
    }
    let fraction: i128 = std::str::from_utf8(&fraction_digits).ok()?.parse().ok()?;
    let scaled = whole
        .checked_mul(UNITS_EXACT_FACTOR)?
        .checked_add(fraction)?;
    if scaled > MAX_UNITS.checked_mul(UNITS_EXACT_FACTOR)? {
        return None;
    }
    Some(scaled)
}

/// Canonical text for a units value at 18 decimal places: trailing fraction zeros dropped.
fn units_text(scaled: i128) -> String {
    let whole = scaled / UNITS_EXACT_FACTOR;
    let fraction = scaled % UNITS_EXACT_FACTOR;
    if fraction == 0 {
        return whole.to_string();
    }
    let digits = format!("{fraction:018}");
    format!("{whole}.{}", digits.trim_end_matches('0'))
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

/// The order ADR 0017 gives every item, `K = (local date, instant)`.
fn key_after(date_a: &str, instant_a: i64, date_b: &str, instant_b: i64) -> bool {
    (date_a, instant_a) > (date_b, instant_b)
}

/// A holding's value, units and cost, exactly ADR 0017's rule over ADR 0014's:
///
/// - `L` is the latest check by `K = (local date, instant)`; `L.units` of 0 makes the value 0;
/// - a buy counts when `K(buy) > K(L)` and its local date has arrived. Units are `L.units`
///   plus the counted buys at 18 decimal places, and cost is `L.cost` plus their amounts when
///   `L.cost` is known;
/// - the price candidates are the latest check with a value and more than 0 units, every
///   arrived buy with more than 0 units, and the platform price. The newest by `K` wins; a tie
///   goes to the check, then the buy, then the platform;
/// - the value is `L.value` itself when `L` wins and no buy counts, otherwise
///   `round(units × winning price)`; unknown with no candidate.
///
/// Units add exactly at 18 places; value arithmetic stays at 8, as ADR 0014 says. An overflow
/// makes the value unknown rather than wrong. A holding with no buys gives ADR 0014's result.
pub fn compute_value(
    checks: &[ValueCheck],
    buys: &[ValueBuy],
    quote: Option<&PriceQuote>,
    today: &str,
) -> HoldingValue {
    let unknown = |units: String, cost: Option<i64>| HoldingValue {
        value_satang: None,
        value_as_of: None,
        price_source: None,
        units,
        cost_satang: cost,
    };
    let Some((latest_index, latest)) = checks.iter().enumerate().max_by_key(|(index, check)| {
        (
            check.local_date.as_str(),
            instant_of(&check.set_at).unwrap_or(i64::MIN),
            *index,
        )
    }) else {
        return unknown("0".to_string(), None);
    };
    let Some(latest_units) = units_at_18(&latest.units) else {
        return unknown(latest.units.clone(), None);
    };

    // A buy after the latest check, on a day that has arrived, adds its units and its cost.
    let mut total_units = latest_units;
    let mut counted = 0usize;
    let mut counted_amounts = 0i128;
    for buy in buys {
        if buy.local_date.as_str() > today {
            continue;
        }
        let after_latest = key_after(
            &buy.local_date,
            instant_of(&buy.created_at).unwrap_or(i64::MIN),
            &latest.local_date,
            instant_of(&latest.set_at).unwrap_or(i64::MIN),
        );
        if !after_latest {
            continue;
        }
        counted += 1;
        let Some(amount) = counted_amounts.checked_add(i128::from(buy.amount_satang)) else {
            return unknown(units_text(total_units), None);
        };
        counted_amounts = amount;
        if let Some(units) = units_at_18(&buy.units) {
            let Some(sum) = total_units.checked_add(units) else {
                return unknown(units_text(total_units), None);
            };
            total_units = sum;
        }
    }
    let cost_satang = latest
        .cost_satang
        .and_then(|base| i64::try_from(i128::from(base).checked_add(counted_amounts)?).ok());
    let units = units_text(total_units);

    if total_units == 0 {
        return HoldingValue {
            value_satang: Some(0),
            value_as_of: Some(latest.set_at.clone()),
            price_source: Some("check".to_string()),
            units,
            cost_satang,
        };
    }

    enum Winner<'a> {
        Check {
            index: usize,
            check: &'a ValueCheck,
        },
        Buy {
            buy: &'a ValueBuy,
        },
        Feed {
            quote: &'a PriceQuote,
            price: i128,
        },
    }

    // A tie at one instant goes to the check, then the buy, then the platform price.
    let mut best: Option<((&str, i64, u8, usize), Winner)> = None;
    for (index, check) in checks.iter().enumerate() {
        if check.value_satang.is_none()
            || units_at_18(&check.units).is_none_or(|units| units == 0)
        {
            continue;
        }
        let key = (
            check.local_date.as_str(),
            instant_of(&check.set_at).unwrap_or(i64::MIN),
            2u8,
            index,
        );
        if best.as_ref().is_none_or(|(current, _)| key > *current) {
            best = Some((key, Winner::Check { index, check }));
        }
    }
    for (index, buy) in buys.iter().enumerate() {
        if buy.local_date.as_str() > today
            || units_at_18(&buy.units).is_none_or(|units| units == 0)
        {
            continue;
        }
        let key = (
            buy.local_date.as_str(),
            instant_of(&buy.created_at).unwrap_or(i64::MIN),
            1u8,
            index,
        );
        if best.as_ref().is_none_or(|(current, _)| key > *current) {
            best = Some((key, Winner::Buy { buy }));
        }
    }
    let feed = quote.and_then(|quote| {
        let instant = DateTime::parse_from_rfc3339(&quote.price_as_of).ok()?;
        let (_, price) = parse_price(&quote.price_thb).ok()?;
        // A platform price's local date is the date of `price_as_of` on this device.
        let local_date = instant
            .with_timezone(&Local)
            .format("%Y-%m-%d")
            .to_string();
        Some((quote, price, instant.timestamp_micros(), local_date))
    });
    if let Some((quote, price, instant_micros, local_date)) = &feed {
        let key = (local_date.as_str(), *instant_micros, 0u8, 0usize);
        if best.as_ref().is_none_or(|(current, _)| key > *current) {
            best = Some((key, Winner::Feed { quote, price: *price }));
        }
    }

    let Some((_, winner)) = best else {
        return unknown(units, cost_satang);
    };
    // Value arithmetic stays at 8 places (ADR 0014), truncating units past the 8th digit.
    let units8 = total_units / 10_000_000_000;
    match winner {
        Winner::Check { index, check } => {
            if index == latest_index && counted == 0 {
                let Some(value_satang) = check.value_satang else {
                    return unknown(units, cost_satang);
                };
                return HoldingValue {
                    value_satang: Some(value_satang),
                    value_as_of: Some(latest.set_at.clone()),
                    price_source: Some("check".to_string()),
                    units,
                    cost_satang,
                };
            }
            let (Some(value_satang), Some(candidate_units)) =
                (check.value_satang, units_at_scale(&check.units))
            else {
                return unknown(units, cost_satang);
            };
            let Some(value) = units8
                .checked_mul(i128::from(value_satang))
                .and_then(|numerator| round_half_up(numerator, candidate_units))
                .and_then(in_satang)
            else {
                return unknown(units, cost_satang);
            };
            HoldingValue {
                value_satang: Some(value),
                value_as_of: Some(check.set_at.clone()),
                price_source: Some("check".to_string()),
                units,
                cost_satang,
            }
        }
        Winner::Buy { buy } => {
            let Some(candidate_units) = units_at_scale(&buy.units) else {
                return unknown(units, cost_satang);
            };
            let Some(value) = units8
                .checked_mul(i128::from(buy.amount_satang))
                .and_then(|numerator| round_half_up(numerator, candidate_units))
                .and_then(in_satang)
            else {
                return unknown(units, cost_satang);
            };
            HoldingValue {
                value_satang: Some(value),
                value_as_of: Some(buy.created_at.clone()),
                price_source: Some("buy".to_string()),
                units,
                cost_satang,
            }
        }
        Winner::Feed { quote, price } => {
            let Some(value) = units8
                .checked_mul(price)
                .and_then(|numerator| round_half_up(numerator, PRICE_DENOMINATOR))
                .and_then(in_satang)
            else {
                return unknown(units, cost_satang);
            };
            HoldingValue {
                value_satang: Some(value),
                value_as_of: Some(quote.price_as_of.clone()),
                price_source: Some("feed".to_string()),
                units,
                cost_satang,
            }
        }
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
        cost_satang: check.cost_satang,
        local_date: check.local_date.clone(),
        set_at: check.set_at.clone(),
    }
}

/// A holding's buys: every record that transfers into it, whatever its source (ADR 0017).
fn buys_for_holding(conn: &Connection, holding_id: &str) -> Result<Vec<ValueBuy>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT units, amount_satang, local_date, created_at
             FROM records
             WHERE to_holding_id = ?1 AND units IS NOT NULL",
        )
        .map_err(|error| format!("prepare holding buys: {error}"))?;
    let rows = stmt
        .query_map(params![holding_id], |row| {
            Ok(ValueBuy {
                units: row.get(0)?,
                amount_satang: row.get(1)?,
                local_date: row.get(2)?,
                created_at: row.get(3)?,
            })
        })
        .map_err(|error| format!("query holding buys: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())
}

/// One Wallet's holdings, valued and sorted: known value first, largest first, then by name.
pub fn holdings_for_account(
    conn: &Connection,
    account_id: &str,
) -> Result<Vec<HoldingItem>, String> {
    let today = Local::now().format("%Y-%m-%d").to_string();
    let mut items = Vec::new();
    for holding in holding_rows(conn, Some(account_id))? {
        let checks = checks_for_holding(conn, &holding.id)?;
        let buys = buys_for_holding(conn, &holding.id)?;
        let key = instrument_key(
            &holding.asset_class,
            holding.market.as_deref(),
            &holding.symbol,
        );
        let quote = price_for_key(conn, &key)?;
        let value_checks: Vec<ValueCheck> = checks.iter().map(value_check).collect();
        let value = compute_value(&value_checks, &buys, quote.as_ref(), &today);
        let latest = checks.iter().max_by_key(|check| {
            (
                check.local_date.as_str(),
                instant_of(&check.set_at).unwrap_or(i64::MIN),
                check.id.as_str(),
            )
        });
        let cost_satang = value.cost_satang;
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
            units: value.units,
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

/// The fields of a new holding, validated.
struct CleanHolding {
    account_id: String,
    asset_class: String,
    market: Option<String>,
    name: String,
    symbol: String,
}

/// The validation `add_holding` and `buy_holding` share: the Wallet must be kind `bank`,
/// `wallet` or `invest`, the asset class, market and name must be valid (`unknown_account`,
/// `asset_class_invalid`, `market_invalid`, `holding_name_invalid`).
fn clean_new_holding(
    conn: &Connection,
    account_id: &str,
    asset_class: &str,
    market: Option<&str>,
    name: &str,
) -> Result<CleanHolding, String> {
    let kind = account_kind(conn, account_id)?;
    // A card holds no investments (ADR 0020 section 1).
    if kind.as_deref().is_some_and(crate::cards::is_card_kind) {
        return Err("card_no_holdings".to_string());
    }
    if !kind.is_some_and(|kind| matches!(kind.as_str(), "bank" | "wallet" | "invest")) {
        return Err("unknown_account".to_string());
    }
    if !is_asset_class(asset_class) {
        return Err("asset_class_invalid".to_string());
    }
    let market = clean_market(asset_class, market)?;
    let (name, symbol) = clean_name(name)?;
    Ok(CleanHolding {
        account_id: account_id.to_string(),
        asset_class: asset_class.to_string(),
        market,
        name,
        symbol,
    })
}

fn insert_holding_row(
    conn: &Connection,
    holding: &CleanHolding,
    created_at: &str,
) -> Result<String, String> {
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO holdings (id, account_id, asset_class, market, name, symbol, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            id,
            holding.account_id,
            holding.asset_class,
            holding.market,
            holding.name,
            holding.symbol,
            created_at
        ],
    )
    .map_err(|error| format!("insert holding: {error}"))?;
    Ok(id)
}

/// Writes a holding, its first check and `accounts.enabled = 1` in one transaction. Returns
/// the new holding's id. The Wallet must be kind `bank`, `wallet` or `invest`, and one Wallet
/// cannot hold the same instrument twice.
pub fn add_holding(conn: &Connection, input: &AddHoldingInput) -> Result<String, String> {
    let holding = clean_new_holding(
        conn,
        &input.account_id,
        &input.asset_class,
        input.market.as_deref(),
        &input.name,
    )?;
    let units = parse_units(&input.units)?;
    let value_satang = clean_amount(input.value_satang)?;
    let cost_satang = clean_amount(input.cost_satang)?;
    let key = instrument_key(
        &holding.asset_class,
        holding.market.as_deref(),
        &holding.symbol,
    );

    let now = Local::now();
    let set_at = now.to_rfc3339();
    let local_date = now.format("%Y-%m-%d").to_string();

    let tx = conn
        .unchecked_transaction()
        .map_err(|error| format!("begin holding insert: {error}"))?;
    ensure_key_free(&tx, &holding.account_id, &key, None)?;
    let id = insert_holding_row(&tx, &holding, &set_at)?;
    insert_check(&tx, &id, &units, value_satang, cost_satang, &local_date, &set_at)?;
    tx.execute(
        "UPDATE accounts SET enabled = 1 WHERE id = ?1",
        params![holding.account_id],
    )
    .map_err(|error| format!("enable wallet: {error}"))?;
    tx.commit()
        .map_err(|error| format!("commit holding insert: {error}"))?;
    Ok(id)
}

/// Records a buy into an existing holding or into a new one (ADR 0017). A new holding writes
/// its row, the buy record, a starting check of 0 units, no value and cost 0 dated
/// `BEFORE_EVERY_DATE` with `set_at` the time it is written, and `accounts.enabled = 1`, all in
/// one transaction. Returns the saved record.
pub fn buy_holding(
    conn: &Connection,
    input: &BuyHoldingInput,
) -> Result<crate::db::RecordItem, String> {
    let holding_id = input.holding_id.as_deref().filter(|id| !id.is_empty());
    if holding_id.is_some() == input.new_holding.is_some() {
        return Err("buy_target_invalid".to_string());
    }
    let mut record = input.record.clone();
    // The backend owns a buy's target side; a client's values for it are ignored.
    record.to_account_id = None;
    record.to_pocket_id = None;

    let tx = conn
        .unchecked_transaction()
        .map_err(|error| format!("begin buy: {error}"))?;
    let Some(new_holding) = input.new_holding.as_ref() else {
        record.to_holding_id = holding_id.map(str::to_string);
        let saved = crate::db::upsert_record(&tx, &record)?;
        tx.commit().map_err(|error| format!("commit buy: {error}"))?;
        return Ok(saved);
    };

    let holding = clean_new_holding(
        &tx,
        &new_holding.account_id,
        &new_holding.asset_class,
        new_holding.market.as_deref(),
        &new_holding.name,
    )?;
    let key = instrument_key(
        &holding.asset_class,
        holding.market.as_deref(),
        &holding.symbol,
    );
    ensure_key_free(&tx, &holding.account_id, &key, None)?;
    let id = insert_holding_row(&tx, &holding, &Local::now().to_rfc3339())?;
    record.to_holding_id = Some(id.clone());
    let saved = crate::db::upsert_record(&tx, &record)?;
    // The starting check is dated before every record date, with `set_at` the time it is
    // written, so every buy into the holding counts from it, whatever date the buy has now or
    // is given later.
    insert_check(
        &tx,
        &id,
        "0",
        None,
        Some(0),
        BEFORE_EVERY_DATE,
        &Local::now().to_rfc3339(),
    )?;
    tx.execute(
        "UPDATE accounts SET enabled = 1 WHERE id = ?1",
        params![holding.account_id],
    )
    .map_err(|error| format!("enable wallet: {error}"))?;
    tx.commit().map_err(|error| format!("commit buy: {error}"))?;
    Ok(saved)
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
/// many rows were stored. Called by the price feed client (`prices::refresh`).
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
    use chrono::Duration;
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
            cost_satang: None,
            local_date: set_at[..10].to_string(),
            set_at: set_at.to_string(),
        }
    }

    /// ADR 0014's tests run the ADR 0017 rule with no buys.
    const TODAY: &str = "2026-12-31";

    fn valued(checks: &[ValueCheck], quote: Option<&PriceQuote>) -> HoldingValue {
        compute_value(checks, &[], quote, TODAY)
    }

    fn buy(units: &str, amount: i64, local_date: &str, created_at: &str) -> ValueBuy {
        ValueBuy {
            units: units.to_string(),
            amount_satang: amount,
            local_date: local_date.to_string(),
            created_at: created_at.to_string(),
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
        assert_eq!(
            parse_units("0.123456789012345678").as_deref(),
            Ok("0.123456789012345678")
        );
        assert_eq!(parse_units("1,000"), Err("units_invalid".to_string()));
        assert_eq!(parse_units(" 7.5"), Err("units_invalid".to_string()));
        assert_eq!(
            parse_units("0.1234567890123456789"),
            Err("units_invalid".to_string())
        );
        assert_eq!(
            parse_units("1000000000001"),
            Err("units_invalid".to_string())
        );
        assert_eq!(
            parse_units("1000000000000.5"),
            Err("units_invalid".to_string())
        );
        assert_eq!(parse_units(".5"), Err("units_invalid".to_string()));
        assert_eq!(parse_units("5."), Err("units_invalid".to_string()));
        assert_eq!(parse_units("-1"), Err("units_invalid".to_string()));
        assert_eq!(parse_units("1e3"), Err("units_invalid".to_string()));
    }

    #[test]
    fn zero_units_are_worth_zero() {
        let value = valued(&[check("0", None, "2026-03-01T10:00:00+07:00")], None);
        assert_eq!(value.value_satang, Some(0));
        assert_eq!(value.price_source.as_deref(), Some("check"));
    }

    #[test]
    fn the_latest_check_with_a_value_is_exact() {
        let value = valued(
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
        let value = valued(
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
        let value = valued(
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
        let value = valued(
            &[check("2", Some(10_000), "2026-03-02T10:00:00+07:00")],
            Some(&quote("55.5", "2026-03-01T10:00:00+07:00")),
        );
        assert_eq!(value.value_satang, Some(10_000));
        assert_eq!(value.price_source.as_deref(), Some("check"));
    }

    #[test]
    fn equal_instants_go_to_the_check() {
        let stamp = "2026-03-02T10:00:00+07:00";
        let value = valued(
            &[check("2", Some(10_000), stamp)],
            Some(&quote("55.5", stamp)),
        );
        assert_eq!(value.value_satang, Some(10_000));
        assert_eq!(value.price_source.as_deref(), Some("check"));
    }

    #[test]
    fn no_candidate_leaves_the_value_unknown() {
        let value = valued(&[check("2", None, "2026-03-01T10:00:00+07:00")], None);
        assert_eq!(value.value_satang, None);
        assert_eq!(value.value_as_of, None);
        assert_eq!(value.price_source, None);
        assert_eq!(valued(&[], None).value_satang, None);
    }

    #[test]
    fn the_value_rounds_half_up_to_the_satang() {
        let value = valued(
            &[check("3", None, "2026-03-01T10:00:00+07:00")],
            Some(&quote("33.335", "2026-03-02T10:00:00+07:00")),
        );
        assert_eq!(value.value_satang, Some(10_001), "100.005 baht is 100.01");
    }

    #[test]
    fn a_stock_key_uses_its_market() {
        assert_eq!(instrument_key("stock", Some("th"), "PTT"), "stock:th:PTT");
        assert_eq!(instrument_key("stock", Some("us"), "AAPL"), "stock:us:AAPL");
        assert_eq!(
            instrument_key("fund", None, "K-USA-A(A)"),
            "fund:K-USA-A(A)"
        );
        assert_eq!(instrument_key("gold", None, "GOLD965"), "gold:GOLD965");
    }

    #[test]
    fn an_overflow_makes_the_value_unknown() {
        let value = valued(
            &[check("1000000000000", None, "2026-03-01T10:00:00+07:00")],
            Some(&quote("1000000000", "2026-03-02T10:00:00+07:00")),
        );
        assert_eq!(value.value_satang, None);
        assert_eq!(value.price_source, None);
    }

    // ADR 0017: a buy adds its units and cost after the latest check, and prices the holding
    // at amount ÷ units until a newer check or platform price arrives.

    #[test]
    fn a_buy_after_the_latest_check_adds_units_and_cost() {
        let checks = [check("2", Some(10_000), "2026-03-01T10:00:00+07:00")];
        let checks = [ValueCheck {
            cost_satang: Some(9_000),
            ..checks[0].clone()
        }];
        let buys = [buy("1", 6_000, "2026-03-02", "2026-03-02T10:00:00+07:00")];
        let value = compute_value(&checks, &buys, None, "2026-03-05");
        assert_eq!(value.units, "3");
        assert_eq!(value.cost_satang, Some(15_000));
        assert_eq!(value.value_satang, Some(18_000), "3 × 6,000 ฿ per unit");
        assert_eq!(value.price_source.as_deref(), Some("buy"));
        assert_eq!(
            value.value_as_of.as_deref(),
            Some("2026-03-02T10:00:00+07:00")
        );
    }

    #[test]
    fn a_buy_before_the_latest_check_is_already_inside_it() {
        let checks = [ValueCheck {
            cost_satang: Some(10_000),
            ..check("3", Some(12_000), "2026-03-02T10:00:00+07:00")
        }];
        let buys = [buy("1", 4_000, "2026-03-01", "2026-03-01T10:00:00+07:00")];
        let value = compute_value(&checks, &buys, None, "2026-03-05");
        assert_eq!(value.units, "3");
        assert_eq!(value.cost_satang, Some(10_000), "its money is in the check");
        assert_eq!(value.value_satang, Some(12_000));
        assert_eq!(value.price_source.as_deref(), Some("check"));
    }

    #[test]
    fn a_same_day_buy_counts_only_when_it_was_created_after_the_check() {
        let checks = [check("2", Some(10_000), "2026-03-02T10:00:00+07:00")];
        let after = [buy("1", 6_000, "2026-03-02", "2026-03-02T11:00:00+07:00")];
        let before = [buy("1", 6_000, "2026-03-02", "2026-03-02T09:00:00+07:00")];
        assert_eq!(
            compute_value(&checks, &after, None, "2026-03-05").units,
            "3"
        );
        assert_eq!(
            compute_value(&checks, &before, None, "2026-03-05").units,
            "2"
        );
    }

    #[test]
    fn a_future_dated_buy_does_not_count_yet() {
        let checks = [check("2", Some(10_000), "2026-03-01T10:00:00+07:00")];
        let buys = [buy("1", 6_000, "2026-03-10", "2026-03-10T10:00:00+07:00")];
        let value = compute_value(&checks, &buys, None, "2026-03-05");
        assert_eq!(value.units, "2");
        assert_eq!(value.cost_satang, None);
        assert_eq!(value.value_satang, Some(10_000));
    }

    #[test]
    fn a_newer_check_beats_an_older_buy_price() {
        let checks = [
            check("2", Some(10_000), "2026-03-02T10:00:00+07:00"),
            check("3", None, "2026-03-03T10:00:00+07:00"),
        ];
        let buys = [buy("1", 6_000, "2026-03-01", "2026-03-01T10:00:00+07:00")];
        let value = compute_value(&checks, &buys, None, "2026-03-05");
        assert_eq!(value.value_satang, Some(15_000), "3 × 10,000 ÷ 2");
        assert_eq!(value.price_source.as_deref(), Some("check"));
    }

    #[test]
    fn at_one_key_the_check_then_the_buy_then_the_platform_price_wins() {
        let instant = "2026-03-02T10:00:00+07:00";
        let local_date = DateTime::parse_from_rfc3339(instant)
            .expect("instant")
            .with_timezone(&Local)
            .format("%Y-%m-%d")
            .to_string();
        let latest = ValueCheck {
            local_date: "2026-02-28".to_string(),
            ..check("1", None, "2026-02-28T10:00:00+07:00")
        };
        let tied = buy("1", 20_000, &local_date, instant);
        let check_candidate = ValueCheck {
            local_date: local_date.clone(),
            ..check("2", Some(30_000), instant)
        };
        let quote = PriceQuote {
            price_thb: "50".to_string(),
            price_as_of: instant.to_string(),
        };
        let buys = [tied.clone()];
        let value = compute_value(
            &[latest.clone(), check_candidate.clone()],
            &buys,
            Some(&quote),
            "2026-03-05",
        );
        assert_eq!(value.units, "2");
        assert_eq!(value.value_satang, Some(30_000), "the check wins the tie");
        assert_eq!(value.price_source.as_deref(), Some("check"));

        let value = compute_value(&[latest.clone()], &buys, Some(&quote), "2026-03-05");
        assert_eq!(value.value_satang, Some(40_000), "the buy beats the feed");
        assert_eq!(value.price_source.as_deref(), Some("buy"));

        let value = compute_value(&[latest], &[], Some(&quote), "2026-03-05");
        assert_eq!(value.value_satang, Some(5_000), "1 × 50 ฿ × 100");
        assert_eq!(value.price_source.as_deref(), Some("feed"));
    }

    #[test]
    fn units_add_exactly_at_eighteen_places() {
        let checks = [check("1", Some(10_000), "2026-03-01T10:00:00+07:00")];
        let buys = [buy(
            "1.000000000000000001",
            0,
            "2026-03-02",
            "2026-03-02T10:00:00+07:00",
        )];
        let value = compute_value(&checks, &buys, None, "2026-03-05");
        assert_eq!(value.units, "2.000000000000000001");
    }

    #[test]
    fn an_unknown_check_cost_stays_unknown_with_buys() {
        let checks = [check("2", Some(10_000), "2026-03-01T10:00:00+07:00")];
        let buys = [buy("1", 6_000, "2026-03-02", "2026-03-02T10:00:00+07:00")];
        let value = compute_value(&checks, &buys, None, "2026-03-05");
        assert_eq!(value.cost_satang, None);
    }

    #[test]
    fn zero_units_stay_worth_zero() {
        let checks = [check("0", None, "2026-03-01T10:00:00+07:00")];
        let value = compute_value(&checks, &[], None, "2026-03-05");
        assert_eq!(value.value_satang, Some(0));
        assert_eq!(value.units, "0");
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
    fn a_price_row_with_a_bad_market_date_or_symbol_is_dropped() {
        let (conn, path) = temp_db();
        let rows = [
            PriceRow {
                symbol: "PTT".to_string(),
                market: Some("xx".to_string()),
                price_thb: "30".to_string(),
                price_as_of: "2026-03-02T10:00:00+07:00".to_string(),
            },
            PriceRow {
                symbol: "PTT".to_string(),
                market: Some("th".to_string()),
                price_thb: "30".to_string(),
                price_as_of: "not a date".to_string(),
            },
            PriceRow {
                symbol: " ".to_string(),
                market: Some("th".to_string()),
                price_thb: "30".to_string(),
                price_as_of: "2026-03-02T10:00:00+07:00".to_string(),
            },
        ];
        assert_eq!(upsert_instrument_prices(&conn, "stock", &rows).unwrap(), 0);
        cleanup(&path);
    }

    #[test]
    fn an_unknown_holding_is_refused_on_update_and_removal() {
        let (conn, path) = temp_db();
        let update = UpdateHoldingInput {
            holding_id: "ghost".to_string(),
            name: "BTC".to_string(),
            units: "1".to_string(),
            value_satang: None,
            cost_satang: None,
        };
        assert_eq!(
            update_holding(&conn, &update).unwrap_err(),
            "unknown_holding"
        );
        assert_eq!(
            remove_holding(&conn, "ghost").unwrap_err(),
            "unknown_holding"
        );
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
        conn.query_row(
            "SELECT enabled FROM accounts WHERE id = ?1",
            params![id],
            |r| r.get::<_, i64>(0),
        )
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
        assert_eq!(
            in_satang(MAX_AMOUNT_SATANG as i128),
            Some(MAX_AMOUNT_SATANG)
        );
        assert_eq!(in_satang(MAX_AMOUNT_SATANG as i128 + 1), None);
    }

    fn buy_record(units: &str, amount: i64, date: &str, account: &str) -> crate::db::RecordInput {
        crate::db::RecordInput {
            out_of_budget: false,
            id: None,
            kind: "transfer".to_string(),
            amount_satang: amount,
            local_date: date.to_string(),
            local_time: None,
            account_id: Some(account.to_string()),
            category_id: None,
            payee_raw: None,
            note: None,
            tag_ids: Vec::new(),
            recurring_frequency: None,
            pocket_id: None,
            // buy_holding ignores the client's target side.
            to_account_id: Some("scb".to_string()),
            to_pocket_id: Some("p_client".to_string()),
            to_holding_id: None,
            units: Some(units.to_string()),
            counts_as_income: true,
            debts: None,
            payback: None,
            legs: None,
        }
    }

    fn new_holding(account: &str, name: &str) -> NewHoldingInput {
        NewHoldingInput {
            account_id: account.to_string(),
            asset_class: "crypto".to_string(),
            market: None,
            name: name.to_string(),
        }
    }

    #[test]
    fn buy_holding_needs_exactly_one_target() {
        let (conn, path) = temp_db();
        let record = buy_record("1", 10_000, "2026-03-02", "kbank");
        let input = BuyHoldingInput {
            holding_id: None,
            new_holding: None,
            record: record.clone(),
        };
        assert_eq!(
            buy_holding(&conn, &input).unwrap_err(),
            "buy_target_invalid"
        );

        let holding = add_holding(&conn, &holding_input("kbank", "BTC", "1")).unwrap();
        let input = BuyHoldingInput {
            holding_id: Some(holding),
            new_holding: Some(new_holding("kbank", "ETH")),
            record,
        };
        assert_eq!(
            buy_holding(&conn, &input).unwrap_err(),
            "buy_target_invalid"
        );
        cleanup(&path);
    }

    #[test]
    fn a_buy_into_a_new_holding_writes_a_starting_check_before_every_buy() {
        let (conn, path) = temp_db();
        let input = BuyHoldingInput {
            holding_id: None,
            new_holding: Some(new_holding("bitkub", "BTC")),
            record: buy_record("0.5", 30_000, "2026-03-02", "bitkub"),
        };
        let saved = buy_holding(&conn, &input).expect("buy into a new holding");
        let holding_id = saved.to_holding_id.clone().expect("buy target");
        assert_eq!(saved.to_account_id.as_deref(), Some("bitkub"));
        assert_eq!(saved.to_pocket_id, None);
        assert_eq!(saved.units.as_deref(), Some("0.5"));

        let enabled: i32 = conn
            .query_row(
                "SELECT enabled FROM accounts WHERE id = 'bitkub'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(enabled, 1, "the Wallet is enabled by its first holding");

        let checks = checks_for_holding(&conn, &holding_id).unwrap();
        assert_eq!(checks.len(), 1);
        assert_eq!(checks[0].units, "0");
        assert_eq!(checks[0].value_satang, None);
        assert_eq!(checks[0].cost_satang, Some(0));
        assert_eq!(
            checks[0].local_date, BEFORE_EVERY_DATE,
            "the starting check sorts before every buy date"
        );

        let items = holdings_for_account(&conn, "bitkub").unwrap();
        let item = items.iter().find(|item| item.id == holding_id).unwrap();
        assert_eq!(item.units, "0.5");
        assert_eq!(item.cost_satang, Some(30_000));
        assert_eq!(
            item.value_satang,
            Some(30_000),
            "0.5 BTC for 30,000 ฿ is 60,000 ฿ per BTC"
        );
        assert_eq!(item.price_source.as_deref(), Some("buy"));
        cleanup(&path);
    }

    #[test]
    fn a_buy_dated_before_a_new_holding_counts_from_the_starting_check() {
        let (conn, path) = temp_db();
        let today = Local::now().format("%Y-%m-%d").to_string();
        let first = BuyHoldingInput {
            holding_id: None,
            new_holding: Some(new_holding("bitkub", "ETH")),
            record: buy_record("1", 100_000, &today, "kbank"),
        };
        let saved = buy_holding(&conn, &first).expect("buy into a new holding");
        let holding_id = saved.to_holding_id.clone().expect("buy target");

        let earlier = (Local::now() - Duration::days(7))
            .format("%Y-%m-%d")
            .to_string();
        let backfilled = BuyHoldingInput {
            holding_id: Some(holding_id.clone()),
            new_holding: None,
            record: buy_record("1", 100_000, &earlier, "kbank"),
        };
        buy_holding(&conn, &backfilled).expect("backfilled buy");

        let item = holdings_for_account(&conn, "bitkub")
            .unwrap()
            .into_iter()
            .find(|item| item.id == holding_id)
            .unwrap();
        assert_eq!(item.units, "2", "both buys are after the starting check");
        assert_eq!(item.cost_satang, Some(200_000));
        cleanup(&path);
    }

    #[test]
    fn re_dating_a_new_holdings_first_buy_keeps_its_units_and_cost() {
        let (conn, path) = temp_db();
        let today = Local::now().format("%Y-%m-%d").to_string();
        let first = BuyHoldingInput {
            holding_id: None,
            new_holding: Some(new_holding("bitkub", "ETH")),
            record: buy_record("1", 100_000, &today, "kbank"),
        };
        let saved = buy_holding(&conn, &first).expect("buy into a new holding");
        let holding_id = saved.to_holding_id.clone().expect("buy target");

        let yesterday = (Local::now() - Duration::days(1))
            .format("%Y-%m-%d")
            .to_string();
        let mut edit = buy_record("1", 100_000, &yesterday, "kbank");
        edit.id = Some(saved.id.clone());
        edit.to_holding_id = Some(holding_id.clone());
        crate::db::upsert_record(&conn, &edit).expect("re-date the buy");

        let item = holdings_for_account(&conn, "bitkub")
            .unwrap()
            .into_iter()
            .find(|item| item.id == holding_id)
            .unwrap();
        assert_eq!(item.units, "1", "the buy still counts after its date moves");
        assert_eq!(item.cost_satang, Some(100_000));
        cleanup(&path);
    }

    #[test]
    fn a_future_dated_new_holding_buy_waits_for_its_day() {
        let (conn, path) = temp_db();
        let future = (Local::now() + Duration::days(7))
            .format("%Y-%m-%d")
            .to_string();
        let first = BuyHoldingInput {
            holding_id: None,
            new_holding: Some(new_holding("bitkub", "ETH")),
            record: buy_record("1", 100_000, &future, "kbank"),
        };
        let saved = buy_holding(&conn, &first).expect("buy into a new holding");
        let holding_id = saved.to_holding_id.clone().expect("buy target");
        update_holding(
            &conn,
            &UpdateHoldingInput {
                holding_id: holding_id.clone(),
                name: "ETH".to_string(),
                units: "5".to_string(),
                value_satang: Some(500_000),
                cost_satang: None,
            },
        )
        .expect("update the units today");

        let checks: Vec<ValueCheck> = checks_for_holding(&conn, &holding_id)
            .unwrap()
            .iter()
            .map(value_check)
            .collect();
        let today = checks
            .iter()
            .map(|check| check.local_date.clone())
            .max()
            .expect("today's check");
        let buys = buys_for_holding(&conn, &holding_id).unwrap();
        let now_value = compute_value(&checks, &buys, None, &today);
        assert_eq!(now_value.units, "5", "the future buy has not arrived");
        let then_value = compute_value(&checks, &buys, None, &future);
        assert_eq!(then_value.units, "6", "the future buy counts on its day");
        cleanup(&path);
    }

    #[test]
    fn a_statement_record_edited_into_a_buy_adds_units_and_no_cash() {
        let (conn, path) = temp_db();
        let holding = add_holding(&conn, &holding_input("kbank", "BTC", "1")).unwrap();
        conn.execute(
            "UPDATE holding_checks SET local_date = '2026-01-01',
                 set_at = '2026-01-01T10:00:00+07:00' WHERE holding_id = ?1",
            params![holding],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
             VALUES ('a1', 'kbank', NULL, 100_000, '2026-01-01', '2026-01-01T10:00:00+07:00')",
            [],
        )
        .unwrap();

        // An imported statement row, edited into a buy of the holding.
        let mut statement = buy_record("1", 50_000, "2026-03-02", "kbank");
        statement.kind = "spending".to_string();
        statement.to_account_id = None;
        statement.to_pocket_id = None;
        statement.units = None;
        let saved = crate::db::upsert_record(&conn, &statement).expect("save the row");
        conn.execute(
            "UPDATE records SET source = 'pdf_statement' WHERE id = ?1",
            params![saved.id],
        )
        .unwrap();
        let before = crate::wallet::slot_balance(&conn, "kbank", None)
            .unwrap()
            .balance_satang;
        assert_eq!(before, Some(100_000), "a statement row moves no cash");

        let mut edit = buy_record("1", 50_000, "2026-03-02", "kbank");
        edit.id = Some(saved.id.clone());
        edit.to_holding_id = Some(holding.clone());
        crate::db::upsert_record(&conn, &edit).expect("edit into a buy");

        let item = holdings_for_account(&conn, "kbank")
            .unwrap()
            .into_iter()
            .find(|item| item.id == holding)
            .unwrap();
        assert_eq!(
            item.units, "2",
            "the statement buy adds its unit whatever its source"
        );
        let after = crate::wallet::slot_balance(&conn, "kbank", None)
            .unwrap()
            .balance_satang;
        assert_eq!(
            after,
            Some(100_000),
            "a statement row's money stays out of balances"
        );
        cleanup(&path);
    }

    #[test]
    fn buying_more_editing_the_units_and_deleting_the_buy_all_follow() {
        let (conn, path) = temp_db();
        let mut opening = holding_input("kbank", "BTC", "1");
        opening.cost_satang = Some(10_000);
        let holding = add_holding(&conn, &opening).unwrap();
        conn.execute(
            "UPDATE holding_checks SET local_date = '2026-01-01',
                 set_at = '2026-01-01T10:00:00+07:00' WHERE holding_id = ?1",
            params![holding],
        )
        .unwrap();

        let input = BuyHoldingInput {
            holding_id: Some(holding.clone()),
            new_holding: None,
            record: buy_record("0.5", 30_000, "2026-03-02", "kbank"),
        };
        let saved = buy_holding(&conn, &input).expect("buy more");

        let item = |conn: &Connection| {
            holdings_for_account(conn, "kbank")
                .unwrap()
                .into_iter()
                .find(|item| item.id == holding)
                .unwrap()
        };
        let after_buy = item(&conn);
        assert_eq!(after_buy.units, "1.5");
        assert_eq!(after_buy.cost_satang, Some(40_000));
        assert_eq!(
            after_buy.value_satang,
            Some(90_000),
            "1.5 BTC at the new 60,000 ฿ per BTC"
        );
        assert_eq!(after_buy.price_source.as_deref(), Some("buy"));

        let mut edited = buy_record("1", 30_000, "2026-03-02", "kbank");
        edited.id = Some(saved.id.clone());
        edited.to_holding_id = Some(holding.clone());
        crate::db::upsert_record(&conn, &edited).expect("edit the buy's units");
        let after_edit = item(&conn);
        assert_eq!(after_edit.units, "2");
        assert_eq!(after_edit.cost_satang, Some(40_000));
        assert_eq!(after_edit.value_satang, Some(60_000));

        conn.execute("DELETE FROM records WHERE id = ?1", params![saved.id])
            .unwrap();
        let after_delete = item(&conn);
        assert_eq!(
            after_delete.units, "1",
            "deleting the buy takes its units back out"
        );
        assert_eq!(after_delete.cost_satang, Some(10_000));
        assert_eq!(after_delete.value_satang, Some(10_000));
        cleanup(&path);
    }

    #[test]
    fn removing_a_bought_holding_keeps_the_buy_and_the_source_balance() {
        let (conn, path) = temp_db();
        let holding = add_holding(&conn, &holding_input("kbank", "BTC", "1")).unwrap();
        conn.execute(
            "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
             VALUES ('a1', 'kbank', NULL, 100_000, '2026-01-01', '2026-01-01T10:00:00+07:00')",
            [],
        )
        .unwrap();
        let input = BuyHoldingInput {
            holding_id: Some(holding.clone()),
            new_holding: None,
            record: buy_record("1", 30_000, "2026-03-02", "kbank"),
        };
        let saved = buy_holding(&conn, &input).expect("buy");

        let balance = crate::wallet::slot_balance(&conn, "kbank", None)
            .unwrap()
            .balance_satang;
        assert_eq!(balance, Some(70_000));

        remove_holding(&conn, &holding).unwrap();
        let kept = crate::db::get_record_by_id(&conn, &saved.id)
            .unwrap()
            .expect("the buy record stays");
        assert_eq!(kept.to_holding_id.as_deref(), Some(holding.as_str()));
        let balance = crate::wallet::slot_balance(&conn, "kbank", None)
            .unwrap()
            .balance_satang;
        assert_eq!(
            balance,
            Some(70_000),
            "the buy still moves its money out of the source slot"
        );
        cleanup(&path);
    }
}
