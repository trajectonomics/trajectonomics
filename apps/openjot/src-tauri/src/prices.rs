//! The platform's public price files (ADR 0014, "The price feed").
//!
//! When a Wallet holds an investment, the app downloads that asset class's whole public file
//! from the platform at most once every 6 hours, never sends what the person holds, and turns
//! the whole thing off with a setting. A file stores its instruments' newest prices, which
//! `holdings::compute_value` then uses at read time; the same file also gives the add-holding
//! form its symbol suggestions.
//!
//! A class the platform does not serve yet (404) is recorded as checked, so it is asked again
//! only when its 6 hours are up. A network failure writes nothing and is tried again after
//! `RETRY_AFTER_FAILURE` at the earliest.

use std::collections::{HashMap, HashSet};
use std::sync::{Mutex, OnceLock};

use chrono::{DateTime, Duration, FixedOffset};
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

use crate::holdings::{self, PriceRow};

/// Where the platform publishes the price files. The app asks for one `<assetClass>.json`.
pub const PRICES_BASE: &str = "https://trajectonomics.com/openjot/prices/v1";

/// How long a downloaded or refused file keeps its asset class out of the next check.
const CHECK_INTERVAL: Duration = Duration::hours(6);

/// A whole file above this size is refused rather than parsed.
const MAX_FEED_BYTES: usize = 4 * 1024 * 1024;

/// One instrument the price files can suggest to the add-holding form.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedInstrument {
    pub symbol: String,
    pub asset_class: String,
    /// `th` or `us` for a stock, absent otherwise.
    pub market: Option<String>,
    pub name_en: Option<String>,
    pub name_th: Option<String>,
}

/// What one `refresh` did: the classes it checked and how many price rows it stored.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RefreshReport {
    pub checked: Vec<String>,
    pub stored: usize,
}

/// The answer to one class's GET.
#[derive(Debug)]
pub enum FetchOutcome {
    Body(String),
    /// A 404: the platform does not publish this asset class yet.
    NotServed,
    Failed(String),
}

/// When each asset class last failed in this process, so a failing network is not asked again
/// on every Wallet visit. Only failures are remembered: an Android process can stay alive for
/// days, and a success must not stop the 6-hour refresh.
pub type FailedClasses = Mutex<HashMap<String, DateTime<FixedOffset>>>;

/// How long a failed class waits before it is tried again in the same process.
const RETRY_AFTER_FAILURE: Duration = Duration::hours(1);

/// The app-wide failure times. The command passes it; tests make their own.
pub fn failed_classes() -> &'static FailedClasses {
    static FAILED: OnceLock<FailedClasses> = OnceLock::new();
    FAILED.get_or_init(|| Mutex::new(HashMap::new()))
}

/// The client every price request uses: a 15 s total timeout and no redirects, like intake's.
pub fn feed_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "prices_client_failed".to_string())
}

/// The asset classes to ask for: every class a holding uses, sorted, unless its stored check
/// is less than 6 hours old. A check stamped after `now` (the clock moved back) or one that no
/// longer parses counts as due.
pub fn classes_due(conn: &Connection, now: DateTime<FixedOffset>) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT DISTINCT h.asset_class, f.checked_at
             FROM holdings h
             LEFT JOIN price_feed_files f ON f.asset_class = h.asset_class
             ORDER BY h.asset_class",
        )
        .map_err(|error| format!("prepare price classes: {error}"))?;
    let rows = stmt
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?))
        })
        .map_err(|error| format!("query price classes: {error}"))?;
    let mut due = Vec::new();
    for row in rows {
        let (asset_class, checked_at) =
            row.map_err(|error| format!("read price class: {error}"))?;
        if is_due(checked_at.as_deref(), now) {
            due.push(asset_class);
        }
    }
    Ok(due)
}

fn is_due(checked_at: Option<&str>, now: DateTime<FixedOffset>) -> bool {
    let Some(stamp) = checked_at else {
        return true;
    };
    let Ok(checked) = DateTime::parse_from_rfc3339(stamp) else {
        return true;
    };
    if checked > now {
        return true;
    }
    now.signed_duration_since(checked) >= CHECK_INTERVAL
}

/// Reads one asset class's file: its price rows and its instruments for suggestions. The whole
/// file must carry schema 1 and the class it was asked for; an instrument row missing one of its
/// price fields is skipped, and `holdings::upsert_instrument_prices` validates the rest.
pub fn parse_feed(
    asset_class: &str,
    body: &str,
) -> Result<(Vec<PriceRow>, Vec<FeedInstrument>), String> {
    if body.len() > MAX_FEED_BYTES {
        return Err("feed_too_large".to_string());
    }
    let value: serde_json::Value =
        serde_json::from_str(body).map_err(|_| "feed_invalid_json".to_string())?;
    if value.get("schema").and_then(serde_json::Value::as_u64) != Some(1) {
        return Err("feed_schema_unsupported".to_string());
    }
    if value.get("assetClass").and_then(serde_json::Value::as_str) != Some(asset_class) {
        return Err("feed_asset_class_mismatch".to_string());
    }
    let Some(entries) = value
        .get("instruments")
        .and_then(serde_json::Value::as_array)
    else {
        return Ok((Vec::new(), Vec::new()));
    };

    let mut rows = Vec::new();
    let mut instruments = Vec::new();
    for entry in entries {
        let Some(object) = entry.as_object() else {
            continue;
        };
        let symbol = object.get("symbol").and_then(serde_json::Value::as_str);
        let market = object
            .get("market")
            .and_then(serde_json::Value::as_str)
            .map(str::to_string);
        let name_en = object
            .get("nameEn")
            .and_then(serde_json::Value::as_str)
            .filter(|name| !name.is_empty())
            .map(str::to_string);
        let name_th = object
            .get("nameTh")
            .and_then(serde_json::Value::as_str)
            .filter(|name| !name.is_empty())
            .map(str::to_string);
        if let Some(symbol) = symbol.filter(|symbol| !symbol.trim().is_empty()) {
            instruments.push(FeedInstrument {
                symbol: symbol.to_string(),
                asset_class: asset_class.to_string(),
                market: market.clone(),
                name_en,
                name_th,
            });
        }
        let (Some(symbol), Some(price_thb), Some(price_as_of)) = (
            symbol,
            object.get("priceThb").and_then(serde_json::Value::as_str),
            object.get("priceAsOf").and_then(serde_json::Value::as_str),
        ) else {
            continue;
        };
        rows.push(PriceRow {
            symbol: symbol.to_string(),
            market,
            price_thb: price_thb.to_string(),
            price_as_of: price_as_of.to_string(),
        });
    }
    Ok((rows, instruments))
}

/// Downloads one asset class's file with a plain GET: no query string, no cookies, and only a
/// fixed `OpenJot` user agent.
pub async fn fetch_class(client: &reqwest::Client, base: &str, asset_class: &str) -> FetchOutcome {
    let url = format!("{}/{asset_class}.json", base.trim_end_matches('/'));
    let response = match client
        .get(&url)
        .header(reqwest::header::USER_AGENT, "OpenJot")
        .send()
        .await
    {
        Ok(response) => response,
        Err(error) => return FetchOutcome::Failed(error.to_string()),
    };
    match response.status().as_u16() {
        200 => match response.text().await {
            Ok(body) => FetchOutcome::Body(body),
            Err(error) => FetchOutcome::Failed(error.to_string()),
        },
        404 => FetchOutcome::NotServed,
        status => FetchOutcome::Failed(format!("status {status}")),
    }
}

/// Checks every asset class that is due and not failed within `RETRY_AFTER_FAILURE`, and stores
/// what the platform serves.
/// The database lock is never held across an `.await`, so no other command waits on the network.
pub async fn refresh(
    db: &Mutex<Connection>,
    client: &reqwest::Client,
    base: &str,
    now: DateTime<FixedOffset>,
    failed: &FailedClasses,
) -> Result<RefreshReport, String> {
    let mut report = RefreshReport::default();
    let due = {
        let conn = db.lock().map_err(|_| "db lock poisoned".to_string())?;
        if !crate::db::load_settings(&conn)?.price_feed_enabled {
            return Ok(report);
        }
        classes_due(&conn, now)?
    };

    for asset_class in due {
        {
            let failed = failed
                .lock()
                .map_err(|_| "prices lock poisoned".to_string())?;
            if failed.get(&asset_class).is_some_and(|at| {
                *at <= now && now.signed_duration_since(*at) < RETRY_AFTER_FAILURE
            }) {
                continue;
            }
        }
        let outcome = fetch_class(client, base, &asset_class).await;
        let succeeded = !matches!(outcome, FetchOutcome::Failed(_));
        {
            let mut failed = failed
                .lock()
                .map_err(|_| "prices lock poisoned".to_string())?;
            if succeeded {
                failed.remove(&asset_class);
            } else {
                failed.insert(asset_class.clone(), now);
            }
        }
        match outcome {
            FetchOutcome::Body(body) => {
                let conn = db.lock().map_err(|_| "db lock poisoned".to_string())?;
                let Ok((rows, _)) = parse_feed(&asset_class, &body) else {
                    // A broken file is a failed fetch: write nothing and wait to retry.
                    drop(conn);
                    failed
                        .lock()
                        .map_err(|_| "prices lock poisoned".to_string())?
                        .insert(asset_class, now);
                    continue;
                };
                report.stored += holdings::upsert_instrument_prices(&conn, &asset_class, &rows)?;
                record_check(&conn, &asset_class, &now.to_rfc3339(), Some(&body))?;
                report.checked.push(asset_class);
            }
            FetchOutcome::NotServed => {
                let conn = db.lock().map_err(|_| "db lock poisoned".to_string())?;
                // Keep a body stored earlier; only the check time moves.
                record_check(&conn, &asset_class, &now.to_rfc3339(), None)?;
                report.checked.push(asset_class);
            }
            FetchOutcome::Failed(_) => {}
        }
    }
    Ok(report)
}

fn record_check(
    conn: &Connection,
    asset_class: &str,
    checked_at: &str,
    body: Option<&str>,
) -> Result<(), String> {
    match body {
        Some(body) => conn.execute(
            "INSERT INTO price_feed_files (asset_class, checked_at, body) VALUES (?1, ?2, ?3)
             ON CONFLICT(asset_class) DO UPDATE SET
               checked_at = excluded.checked_at,
               body = excluded.body",
            params![asset_class, checked_at, body],
        ),
        None => conn.execute(
            "INSERT INTO price_feed_files (asset_class, checked_at, body) VALUES (?1, ?2, NULL)
             ON CONFLICT(asset_class) DO UPDATE SET checked_at = excluded.checked_at",
            params![asset_class, checked_at],
        ),
    }
    .map(|_| ())
    .map_err(|error| format!("store price feed check: {error}"))
}

/// The instruments of every stored file, for the add-holding form's suggestions. A stored body
/// that no longer parses is skipped, so a damaged row costs only its own suggestions.
pub fn feed_instruments(conn: &Connection) -> Result<Vec<FeedInstrument>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT asset_class, body FROM price_feed_files
             WHERE body IS NOT NULL ORDER BY asset_class",
        )
        .map_err(|error| format!("prepare feed instruments: {error}"))?;
    let rows = stmt
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| format!("query feed instruments: {error}"))?;
    let mut instruments = Vec::new();
    let mut seen = HashSet::new();
    for row in rows {
        let (asset_class, body) = row.map_err(|error| format!("read feed instrument: {error}"))?;
        let Ok((_, parsed)) = parse_feed(&asset_class, &body) else {
            continue;
        };
        for instrument in parsed {
            let key = format!(
                "{}:{}:{}",
                instrument.asset_class,
                instrument.market.as_deref().unwrap_or(""),
                instrument.symbol.to_uppercase()
            );
            if seen.insert(key) {
                instruments.push(instrument);
            }
        }
    }
    Ok(instruments)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::init_db;
    use crate::holdings::AddHoldingInput;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
    use std::thread::JoinHandle;
    use uuid::Uuid;

    fn temp_db() -> (Connection, std::path::PathBuf) {
        let path = std::env::temp_dir().join(format!("moojot-prices-{}.sqlite3", Uuid::new_v4()));
        let conn = init_db(&path).expect("init db");
        (conn, path)
    }

    fn cleanup(path: &std::path::Path) {
        for suffix in ["", "-wal", "-shm"] {
            let mut file = path.as_os_str().to_os_string();
            file.push(suffix);
            let _ = std::fs::remove_file(file);
        }
    }

    fn now() -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339("2026-12-06T12:00:00+07:00").expect("fixed now")
    }

    fn holding(
        account: &str,
        asset_class: &str,
        market: Option<&str>,
        name: &str,
        units: &str,
    ) -> AddHoldingInput {
        AddHoldingInput {
            account_id: account.to_string(),
            asset_class: asset_class.to_string(),
            market: market.map(str::to_string),
            name: name.to_string(),
            units: units.to_string(),
            value_satang: Some(10_000),
            cost_satang: None,
        }
    }

    fn crypto_feed(price: &str) -> String {
        serde_json::json!({
            "schema": 1,
            "assetClass": "crypto",
            "builtAt": "2026-12-06T11:00:00+07:00",
            "instruments": [
                {
                    "symbol": "BTC",
                    "nameEn": "Bitcoin",
                    "nameTh": "บิทคอยน์",
                    "priceThb": price,
                    "priceAsOf": "2099-01-01T00:00:00+07:00"
                },
                {
                    "symbol": "ETH",
                    "priceThb": "100000",
                    "priceAsOf": "2099-01-01T00:00:00+07:00"
                }
            ]
        })
        .to_string()
    }

    /// A one-route HTTP server on 127.0.0.1 for the tests: it answers every request with one
    /// status and body, counts the requests, and stops when dropped. No internet is used.
    struct TestFeed {
        base: String,
        hits: Arc<AtomicUsize>,
        stop: Arc<AtomicBool>,
        handle: Option<JoinHandle<()>>,
    }

    impl TestFeed {
        fn start(status: u16, body: &str) -> Self {
            let listener = TcpListener::bind("127.0.0.1:0").expect("bind local test server");
            listener
                .set_nonblocking(true)
                .expect("nonblocking test server");
            let base = format!("http://{}", listener.local_addr().expect("server address"));
            let hits = Arc::new(AtomicUsize::new(0));
            let stop = Arc::new(AtomicBool::new(false));
            let thread_hits = Arc::clone(&hits);
            let thread_stop = Arc::clone(&stop);
            let reason = match status {
                200 => "OK",
                404 => "Not Found",
                _ => "Internal Server Error",
            };
            let response = format!(
                "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            let handle = std::thread::spawn(move || {
                while !thread_stop.load(Ordering::SeqCst) {
                    match listener.accept() {
                        Ok((mut stream, _)) => {
                            let mut request = [0u8; 4096];
                            let _ = stream.read(&mut request);
                            thread_hits.fetch_add(1, Ordering::SeqCst);
                            let _ = stream.write_all(response.as_bytes());
                            let _ = stream.flush();
                        }
                        Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                            std::thread::sleep(std::time::Duration::from_millis(2));
                        }
                        Err(_) => break,
                    }
                }
            });
            Self {
                base,
                hits,
                stop,
                handle: Some(handle),
            }
        }

        fn hits(&self) -> usize {
            self.hits.load(Ordering::SeqCst)
        }
    }

    impl Drop for TestFeed {
        fn drop(&mut self) {
            self.stop.store(true, Ordering::SeqCst);
            if let Some(handle) = self.handle.take() {
                let _ = handle.join();
            }
        }
    }

    fn refresh_once(
        db: &Mutex<Connection>,
        client: &reqwest::Client,
        base: &str,
        failed: &FailedClasses,
    ) -> RefreshReport {
        refresh_at(db, client, base, now(), failed)
    }

    fn refresh_at(
        db: &Mutex<Connection>,
        client: &reqwest::Client,
        base: &str,
        at: DateTime<FixedOffset>,
        failed: &FailedClasses,
    ) -> RefreshReport {
        tauri::async_runtime::block_on(refresh(db, client, base, at, failed)).expect("refresh")
    }

    #[test]
    fn classes_due_lists_a_held_class_until_its_check_is_fresh() {
        let (conn, path) = temp_db();
        assert!(classes_due(&conn, now()).expect("no holdings").is_empty());

        holdings::add_holding(&conn, &holding("bitkub", "crypto", None, "BTC", "1")).unwrap();
        holdings::add_holding(&conn, &holding("kbank", "fund", None, "K-USA-A(A)", "10")).unwrap();
        assert_eq!(
            classes_due(&conn, now()).expect("neither checked"),
            vec!["crypto".to_string(), "fund".to_string()]
        );

        conn.execute(
            "INSERT INTO price_feed_files (asset_class, checked_at, body)
             VALUES ('crypto', '2026-12-06T11:00:00+07:00', NULL)",
            [],
        )
        .unwrap();
        assert_eq!(
            classes_due(&conn, now()).expect("crypto is fresh"),
            vec!["fund".to_string()]
        );

        conn.execute(
            "UPDATE price_feed_files SET checked_at = '2026-12-06T06:00:00+07:00'
             WHERE asset_class = 'crypto'",
            [],
        )
        .unwrap();
        assert_eq!(
            classes_due(&conn, now()).expect("six hours old is due"),
            vec!["crypto".to_string(), "fund".to_string()]
        );

        conn.execute(
            "UPDATE price_feed_files SET checked_at = '2026-12-06T13:00:00+07:00'
             WHERE asset_class = 'crypto'",
            [],
        )
        .unwrap();
        assert_eq!(
            classes_due(&conn, now()).expect("a future stamp is due"),
            vec!["crypto".to_string(), "fund".to_string()]
        );

        conn.execute(
            "UPDATE price_feed_files SET checked_at = 'not a stamp'
             WHERE asset_class = 'crypto'",
            [],
        )
        .unwrap();
        assert_eq!(
            classes_due(&conn, now()).expect("an unparsable stamp is due"),
            vec!["crypto".to_string(), "fund".to_string()]
        );
        cleanup(&path);
    }

    #[test]
    fn parse_feed_reads_prices_and_instruments_and_skips_broken_rows() {
        let body = serde_json::json!({
            "schema": 1,
            "assetClass": "stock",
            "instruments": [
                {
                    "symbol": "PTT",
                    "market": "th",
                    "nameEn": "PTT PCL",
                    "nameTh": "ปตท.",
                    "priceThb": "33.25",
                    "priceAsOf": "2026-12-03T16:40:00+07:00"
                },
                { "symbol": "AAPL", "market": "us", "priceThb": "7500" },
                { "symbol": "BAD", "priceThb": 42, "priceAsOf": "2026-12-03T16:40:00+07:00" },
                { "priceThb": "1", "priceAsOf": "2026-12-03T16:40:00+07:00" }
            ]
        })
        .to_string();
        let (rows, instruments) = parse_feed("stock", &body).expect("valid file");
        assert_eq!(rows.len(), 1, "the row missing priceAsOf is skipped");
        assert_eq!(rows[0].symbol, "PTT");
        assert_eq!(rows[0].market.as_deref(), Some("th"));
        assert_eq!(rows[0].price_thb, "33.25");
        assert_eq!(
            instruments
                .iter()
                .map(|instrument| instrument.symbol.as_str())
                .collect::<Vec<_>>(),
            vec!["PTT", "AAPL", "BAD"],
            "a row with a symbol is still suggested, even when its price is unusable; \
             the symbol-less row is not"
        );
        assert_eq!(instruments[0].asset_class, "stock");
        assert_eq!(instruments[0].name_th.as_deref(), Some("ปตท."));
        assert_eq!(instruments[1].name_en, None);

        assert!(parse_feed("stock", "not json").is_err());
        assert!(
            parse_feed(
                "stock",
                r#"{"schema":2,"assetClass":"stock","instruments":[]}"#
            )
            .is_err()
        );
        assert!(
            parse_feed(
                "stock",
                r#"{"schema":1,"assetClass":"fund","instruments":[]}"#
            )
            .is_err()
        );
        let oversized = "x".repeat(MAX_FEED_BYTES + 1);
        assert!(parse_feed("stock", &oversized).is_err());
        let empty = parse_feed("stock", r#"{"schema":1,"assetClass":"stock"}"#).expect("no rows");
        assert!(empty.0.is_empty() && empty.1.is_empty());
    }

    #[test]
    fn fetch_class_reports_served_not_served_and_failed() {
        let client = feed_client().expect("client");
        let body = crypto_feed("100");
        let served = TestFeed::start(200, &body);
        match tauri::async_runtime::block_on(fetch_class(&client, &served.base, "crypto")) {
            FetchOutcome::Body(received) => assert_eq!(received, body),
            other => panic!("expected the body, got {other:?}"),
        }

        let missing = TestFeed::start(404, "not found");
        assert!(matches!(
            tauri::async_runtime::block_on(fetch_class(&client, &missing.base, "crypto")),
            FetchOutcome::NotServed
        ));

        let broken = TestFeed::start(500, "oops");
        assert!(matches!(
            tauri::async_runtime::block_on(fetch_class(&client, &broken.base, "crypto")),
            FetchOutcome::Failed(_)
        ));

        // Nothing listens on the privileged discard port, so the request fails at once.
        assert!(matches!(
            tauri::async_runtime::block_on(fetch_class(&client, "http://127.0.0.1:1", "crypto")),
            FetchOutcome::Failed(_)
        ));
    }

    #[test]
    fn refresh_stores_prices_and_the_wallet_uses_the_new_value() {
        let (conn, path) = temp_db();
        holdings::add_holding(&conn, &holding("bitkub", "crypto", None, "BTC", "2")).unwrap();
        let db = Mutex::new(conn);
        let client = feed_client().expect("client");
        let tried = Mutex::new(HashMap::new());
        let feed = TestFeed::start(200, &crypto_feed("1000000"));

        let report = refresh_once(&db, &client, &feed.base, &tried);
        assert_eq!(report.checked, vec!["crypto".to_string()]);
        assert_eq!(report.stored, 2, "BTC and ETH are stored");
        assert_eq!(feed.hits(), 1);

        let conn = db.lock().unwrap();
        let stored = holdings::holdings_for_account(&conn, "bitkub").expect("holdings");
        assert_eq!(stored[0].symbol, "BTC");
        let payload = crate::wallet::build_wallets(&conn).expect("wallets");
        let wallet = payload
            .wallets
            .iter()
            .find(|wallet| wallet.account.id == "bitkub")
            .expect("bitkub wallet");
        assert_eq!(
            wallet.holdings[0].value_satang,
            Some(200_000_000),
            "2 BTC at 1,000,000 baht, from the stored feed price"
        );
        assert_eq!(wallet.holdings[0].price_source.as_deref(), Some("feed"));
        assert_eq!(payload.invested_satang, 200_000_000);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_not_served_class_is_checked_and_not_asked_again_for_six_hours() {
        let (conn, path) = temp_db();
        holdings::add_holding(&conn, &holding("bitkub", "crypto", None, "BTC", "1")).unwrap();
        let db = Mutex::new(conn);
        let client = feed_client().expect("client");
        let feed = TestFeed::start(404, "not found");

        let report = refresh_once(&db, &client, &feed.base, &Mutex::new(HashMap::new()));
        assert_eq!(report.checked, vec!["crypto".to_string()]);
        assert_eq!(report.stored, 0);
        {
            let conn = db.lock().unwrap();
            let checked_at: String = conn
                .query_row(
                    "SELECT checked_at FROM price_feed_files WHERE asset_class = 'crypto'",
                    [],
                    |row| row.get(0),
                )
                .expect("check recorded");
            assert_eq!(checked_at, "2026-12-06T12:00:00+07:00");
            let body: Option<String> = conn
                .query_row(
                    "SELECT body FROM price_feed_files WHERE asset_class = 'crypto'",
                    [],
                    |row| row.get(0),
                )
                .unwrap();
            assert_eq!(body, None);
            let prices: i64 = conn
                .query_row("SELECT COUNT(*) FROM instrument_prices", [], |row| {
                    row.get(0)
                })
                .unwrap();
            assert_eq!(prices, 0);
        }

        let again = refresh_once(&db, &client, &feed.base, &Mutex::new(HashMap::new()));
        assert!(again.checked.is_empty(), "the 6 hour check holds");
        assert_eq!(feed.hits(), 1, "no second request");
        cleanup(&path);
    }

    #[test]
    fn a_failed_or_broken_file_writes_nothing_and_is_retried_later() {
        let (conn, path) = temp_db();
        holdings::add_holding(&conn, &holding("bitkub", "crypto", None, "BTC", "1")).unwrap();
        let db = Mutex::new(conn);
        let client = feed_client().expect("client");

        let broken = TestFeed::start(500, "oops");
        let report = refresh_once(&db, &client, &broken.base, &Mutex::new(HashMap::new()));
        assert!(report.checked.is_empty());
        assert_eq!(report.stored, 0);
        let again = refresh_once(&db, &client, &broken.base, &Mutex::new(HashMap::new()));
        assert!(again.checked.is_empty());
        assert_eq!(broken.hits(), 2, "a failure is not remembered");

        // A 200 with a body the schema refuses is a failed fetch too, not a stored one.
        let malformed = TestFeed::start(200, r#"{"schema":2,"assetClass":"crypto"}"#);
        let broken_report =
            refresh_once(&db, &client, &malformed.base, &Mutex::new(HashMap::new()));
        assert!(broken_report.checked.is_empty());
        assert_eq!(broken_report.stored, 0);
        let conn = db.lock().unwrap();
        let files: i64 = conn
            .query_row("SELECT COUNT(*) FROM price_feed_files", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(files, 0);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn the_setting_off_makes_no_request() {
        let (conn, path) = temp_db();
        holdings::add_holding(&conn, &holding("bitkub", "crypto", None, "BTC", "1")).unwrap();
        let mut settings = crate::db::load_settings(&conn).expect("settings");
        assert!(settings.price_feed_enabled, "on unless turned off");
        settings.price_feed_enabled = false;
        crate::db::save_settings(&conn, &settings).expect("save setting");
        let db = Mutex::new(conn);
        let client = feed_client().expect("client");
        let feed = TestFeed::start(200, &crypto_feed("100"));

        let report = refresh_once(&db, &client, &feed.base, &Mutex::new(HashMap::new()));
        assert!(report.checked.is_empty());
        assert_eq!(report.stored, 0);
        assert_eq!(feed.hits(), 0);
        cleanup(&path);
    }

    #[test]
    fn a_second_refresh_within_six_hours_makes_no_request() {
        let (conn, path) = temp_db();
        holdings::add_holding(&conn, &holding("bitkub", "crypto", None, "BTC", "1")).unwrap();
        let db = Mutex::new(conn);
        let client = feed_client().expect("client");
        let feed = TestFeed::start(200, &crypto_feed("100"));
        let tried = Mutex::new(HashMap::new());

        let first = refresh_once(&db, &client, &feed.base, &tried);
        assert_eq!(first.stored, 2);
        let second = refresh_once(&db, &client, &feed.base, &Mutex::new(HashMap::new()));
        assert!(second.checked.is_empty());
        assert_eq!(second.stored, 0);
        assert_eq!(feed.hits(), 1);
        cleanup(&path);
    }

    #[test]
    fn feed_instruments_returns_what_the_stored_files_carry() {
        let (conn, path) = temp_db();
        holdings::add_holding(&conn, &holding("bitkub", "crypto", None, "BTC", "1")).unwrap();
        let db = Mutex::new(conn);
        let client = feed_client().expect("client");
        let feed = TestFeed::start(200, &crypto_feed("100"));
        refresh_once(&db, &client, &feed.base, &Mutex::new(HashMap::new()));

        let conn = db.lock().unwrap();
        let instruments = feed_instruments(&conn).expect("instruments");
        assert_eq!(
            instruments
                .iter()
                .map(|instrument| instrument.symbol.as_str())
                .collect::<Vec<_>>(),
            vec!["BTC", "ETH"]
        );
        assert_eq!(instruments[0].name_th.as_deref(), Some("บิทคอยน์"));

        // A stored body that no longer parses costs only its own suggestions.
        conn.execute(
            "UPDATE price_feed_files SET body = 'not json' WHERE asset_class = 'crypto'",
            [],
        )
        .unwrap();
        assert!(feed_instruments(&conn).expect("skipped").is_empty());
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_long_lived_process_refreshes_again_after_six_hours() {
        let (conn, path) = temp_db();
        holdings::add_holding(&conn, &holding("bitkub", "crypto", None, "BTC", "1")).unwrap();
        let db = Mutex::new(conn);
        let client = feed_client().expect("client");
        let feed = TestFeed::start(200, &crypto_feed("100"));
        // One process-wide failure map, as the command uses.
        let failed = Mutex::new(HashMap::new());

        refresh_at(&db, &client, &feed.base, now(), &failed);
        let later = refresh_at(
            &db,
            &client,
            &feed.base,
            now() + Duration::hours(7),
            &failed,
        );
        assert_eq!(later.checked, vec!["crypto".to_string()]);
        assert_eq!(
            feed.hits(),
            2,
            "a success does not stop the next 6-hour check"
        );
        cleanup(&path);
    }

    #[test]
    fn a_failure_waits_an_hour_in_the_same_process() {
        let (conn, path) = temp_db();
        holdings::add_holding(&conn, &holding("bitkub", "crypto", None, "BTC", "1")).unwrap();
        let db = Mutex::new(conn);
        let client = feed_client().expect("client");
        let broken = TestFeed::start(500, "oops");
        let failed = Mutex::new(HashMap::new());

        refresh_at(&db, &client, &broken.base, now(), &failed);
        refresh_at(
            &db,
            &client,
            &broken.base,
            now() + Duration::minutes(30),
            &failed,
        );
        assert_eq!(broken.hits(), 1, "no retry within the hour");
        refresh_at(
            &db,
            &client,
            &broken.base,
            now() + Duration::minutes(61),
            &failed,
        );
        assert_eq!(broken.hits(), 2, "retried after the hour");
        cleanup(&path);
    }
}
