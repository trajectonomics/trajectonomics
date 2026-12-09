//! The hybrid logical clock OpenJot writes (ADR 0006, decision 5). It mirrors
//! `packages/sync-core/src/clock.ts`: 12 lowercase hex digits of milliseconds, 4 of a counter,
//! then 16 of a per-install device id. The pure functions here and the SQL the triggers run
//! (`tick_sql`) are checked against the same shared vectors.

use rusqlite::Connection;

/// A clock more than this many milliseconds ahead of the device is refused (ADR 0006, decision 5).
pub const MAX_AHEAD_MS: u64 = 86_400_000;

const MAX_MS: u64 = (1 << 48) - 1;
const MAX_COUNTER: u64 = 0xffff;

/// A clock's parts, as `parse_clock` reads them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Parts {
    pub ms: u64,
    pub counter: u64,
    pub device: String,
}

/// Why a clock could not be read or was refused.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClockError {
    /// The text is not a clock, or a part is out of its range.
    Invalid,
    /// The remote clock is more than 24 hours ahead of this device, so nothing moves.
    ClockAhead,
}

/// The `sync_clock` table: one row per install, holding the device id and its last clock.
pub const CLOCK_DDL: &str = "CREATE TABLE IF NOT EXISTS sync_clock (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    device_id TEXT NOT NULL,
    ms INTEGER NOT NULL,
    counter INTEGER NOT NULL
)";

/// Seeds the one clock row, once, with a random device id.
pub const CLOCK_SEED: &str = "INSERT OR IGNORE INTO sync_clock (id, device_id, ms, counter)
    VALUES (1, lower(hex(randomblob(8))), 0, 0)";

/// The current time in milliseconds since the Unix epoch, as SQL.
pub const NOW_MS_SQL: &str = "CAST(ROUND((julianday('now') - 2440587.5) * 86400000.0) AS INTEGER)";

/// The clock as text, read from `sync_clock`.
pub const CLOCK_SQL: &str =
    "(SELECT printf('%012x%04x%s', ms, counter, device_id) FROM sync_clock WHERE id = 1)";

/// The floor clock: millisecond 0, counter 0 and a zero device id, the same on every phone (ADR 0023, decision 6). Every real
/// clock is greater, so an edit or a delete on any phone beats a row the app wrote by itself (seeds, recurring postings). The
/// same seed on two phones carries the same clock, so it merges to no change.
pub const FLOOR_CLOCK_SQL: &str = "'00000000000000000000000000000000'";

/// The floor clock before it was the zero clock: millisecond 0, counter 0 and this device's id. `init_db` moves the rows that
/// carry it to `FLOOR_CLOCK_SQL` (`sync::store::move_old_floor`).
pub const OLD_FLOOR_CLOCK_SQL: &str =
    "(SELECT printf('%012x%04x%s', 0, 0, device_id) FROM sync_clock WHERE id = 1)";

/// Gives `sync_clock` a new random device id (ADR 0023): a phone restored from a copy shares its id with the phone the copy
/// was taken from, and two phones with one id cannot break a tie. The milliseconds and the counter stay.
pub const RENEW_DEVICE_SQL: &str =
    "UPDATE sync_clock SET device_id = lower(hex(randomblob(8))) WHERE id = 1";

/// Reads a clock into its milliseconds, counter and device id.
pub fn parse_clock(text: &str) -> Result<Parts, ClockError> {
    let well_formed = text.len() == 32
        && text
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
    if !well_formed {
        return Err(ClockError::Invalid);
    }
    let part = |range: std::ops::Range<usize>| {
        u64::from_str_radix(&text[range], 16).map_err(|_| ClockError::Invalid)
    };
    Ok(Parts {
        ms: part(0..12)?,
        counter: part(12..16)?,
        device: text[16..].to_string(),
    })
}

/// Writes a clock from its parts.
pub fn format_clock(parts: &Parts) -> Result<String, ClockError> {
    if parts.ms > MAX_MS || parts.counter > MAX_COUNTER || !is_device(&parts.device) {
        return Err(ClockError::Invalid);
    }
    Ok(format!(
        "{:012x}{:04x}{}",
        parts.ms, parts.counter, parts.device
    ))
}

/// The clock a device writes for a local edit at `now_ms`: greater than `local`, at least `now_ms`,
/// keeping the device id. A counter at its maximum carries into the milliseconds.
pub fn tick(local: &str, now_ms: u64) -> Result<String, ClockError> {
    check_millis(now_ms)?;
    let last = parse_clock(local)?;
    let next = if now_ms > last.ms {
        Parts {
            ms: now_ms,
            counter: 0,
            device: last.device,
        }
    } else if last.counter < MAX_COUNTER {
        Parts {
            counter: last.counter + 1,
            ..last
        }
    } else {
        Parts {
            ms: last.ms + 1,
            counter: 0,
            device: last.device,
        }
    };
    format_clock(&next)
}

/// Accepts a clock another device wrote. A clock more than `MAX_AHEAD_MS` ahead of `now_ms` is
/// refused. Otherwise the device moves to the greater clock and keeps its own device id.
pub fn receive(local: &str, remote: &str, now_ms: u64) -> Result<String, ClockError> {
    check_millis(now_ms)?;
    let seen = parse_clock(remote)?;
    if seen.ms > now_ms + MAX_AHEAD_MS {
        return Err(ClockError::ClockAhead);
    }
    let mine = parse_clock(local)?;
    let ahead = seen.ms > mine.ms || (seen.ms == mine.ms && seen.counter > mine.counter);
    let newest = if ahead { seen } else { mine.clone() };
    format_clock(&Parts {
        ms: newest.ms,
        counter: newest.counter,
        device: mine.device,
    })
}

/// The SQL that moves `sync_clock` to a tick at `now` (a SQL expression or a literal). Every SET
/// expression reads the old row, so the counter and the milliseconds are both computed from it.
pub fn tick_sql(now: &str) -> String {
    format!(
        "UPDATE sync_clock SET
            counter = CASE WHEN {now} > ms THEN 0 WHEN counter < 65535 THEN counter + 1 ELSE 0 END,
            ms = CASE WHEN {now} > ms THEN {now} WHEN counter < 65535 THEN ms ELSE ms + 1 END
         WHERE id = 1"
    )
}

/// Moves `sync_clock` to a tick at the current time and returns the new clock.
pub fn tick_db(conn: &Connection) -> Result<String, String> {
    conn.execute(&tick_sql(NOW_MS_SQL), [])
        .map_err(|e| format!("tick sync clock: {e}"))?;
    conn.query_row(&format!("SELECT {CLOCK_SQL}"), [], |r| r.get(0))
        .map_err(|e| format!("read sync clock: {e}"))
}

fn is_device(device: &str) -> bool {
    device.len() == 16
        && device
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn check_millis(now_ms: u64) -> Result<(), ClockError> {
    if now_ms > MAX_MS {
        return Err(ClockError::Invalid);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::core::jcs::JsonValue;

    const VECTORS: &str = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../../packages/sync-core/vectors/merge.json"
    );

    fn cases(op: &str) -> Vec<serde_json::Value> {
        let text = std::fs::read_to_string(VECTORS).expect("read the shared vectors");
        // The harness parser, not serde_json: a shared case may hold a lone surrogate, which serde_json refuses.
        let all = crate::sync::core::vectors::parse(&text).expect("parse the shared vectors");
        let Some(JsonValue::Array(cases)) = all.get("cases") else {
            panic!("cases")
        };
        cases
            .iter()
            .filter(|c| matches!(c.get("op"), Some(JsonValue::Str(found)) if found == op))
            .map(to_serde)
            .collect()
    }

    /// A harness value as the serde value these assertions read. A clock case holds no ill-formed text;
    /// one outside them is read lossily, as only its presence matters there.
    fn to_serde(value: &JsonValue) -> serde_json::Value {
        match value {
            JsonValue::Null => serde_json::Value::Null,
            JsonValue::Bool(flag) => serde_json::Value::Bool(*flag),
            JsonValue::Int(number) => serde_json::Value::Number((*number).into()),
            JsonValue::Float(number) => serde_json::Number::from_f64(*number)
                .map_or(serde_json::Value::Null, serde_json::Value::Number),
            JsonValue::Str(text) => serde_json::Value::String(text.clone()),
            JsonValue::IllFormed(units) => {
                serde_json::Value::String(String::from_utf16_lossy(units))
            }
            JsonValue::Array(items) => {
                serde_json::Value::Array(items.iter().map(to_serde).collect())
            }
            JsonValue::Object(members) => serde_json::Value::Object(
                members
                    .iter()
                    .map(|(name, item)| (name.clone(), to_serde(item)))
                    .collect(),
            ),
        }
    }

    #[test]
    fn tick_vectors_match_the_shared_cases() {
        let found = cases("clock-tick");
        assert_eq!(found.len(), 3);
        for case in found {
            let local = case["inputs"]["local"].as_str().unwrap();
            let now = case["inputs"]["nowMs"].as_u64().unwrap();
            let want = case["outputs"]["clock"].as_str().unwrap();
            assert_eq!(tick(local, now).unwrap(), want, "{}", case["name"]);
        }
    }

    #[test]
    fn receive_vectors_match_the_shared_cases() {
        let found = cases("clock-receive");
        assert_eq!(found.len(), 6);
        for case in found {
            let local = case["inputs"]["local"].as_str().unwrap();
            let remote = case["inputs"]["remote"].as_str().unwrap();
            let now = case["inputs"]["nowMs"].as_u64().unwrap();
            let got = receive(local, remote, now);
            if case["outputs"]["accepted"] == true {
                let want = case["outputs"]["local"].as_str().unwrap();
                assert_eq!(got.unwrap(), want, "{}", case["name"]);
            } else {
                assert_eq!(got, Err(ClockError::ClockAhead), "{}", case["name"]);
            }
        }
    }

    #[test]
    fn parse_vectors_match_the_shared_cases() {
        let found = cases("clock-parse");
        assert_eq!(found.len(), 3);
        for case in found {
            let input = &case["inputs"]["clock"];
            let Some(text) = input.as_str() else {
                assert!(!input.is_string());
                continue;
            };
            if let Some(error) = case["outputs"].get("error") {
                assert_eq!(error, "invalid-clock", "{}", case["name"]);
                assert_eq!(parse_clock(text), Err(ClockError::Invalid));
            } else {
                let parts = parse_clock(text).unwrap();
                assert_eq!(parts.ms, case["outputs"]["ms"].as_u64().unwrap());
                assert_eq!(parts.counter, case["outputs"]["counter"].as_u64().unwrap());
                assert_eq!(parts.device, case["outputs"]["device"].as_str().unwrap());
            }
        }
    }

    #[test]
    fn the_sql_tick_matches_the_shared_tick_cases() {
        for case in cases("clock-tick") {
            let local = case["inputs"]["local"].as_str().unwrap();
            let now = case["inputs"]["nowMs"].as_u64().unwrap();
            let want = case["outputs"]["clock"].as_str().unwrap();
            let conn = Connection::open_in_memory().unwrap();
            conn.execute_batch(CLOCK_DDL).unwrap();
            conn.execute(CLOCK_SEED, []).unwrap();
            let parts = parse_clock(local).unwrap();
            conn.execute(
                "UPDATE sync_clock SET device_id = ?1, ms = ?2, counter = ?3 WHERE id = 1",
                rusqlite::params![parts.device, parts.ms as i64, parts.counter as i64],
            )
            .unwrap();
            conn.execute(&tick_sql(&now.to_string()), []).unwrap();
            let got: String = conn
                .query_row(&format!("SELECT {CLOCK_SQL}"), [], |r| r.get(0))
                .unwrap();
            assert_eq!(got, want, "{}", case["name"]);
        }
    }

    #[test]
    fn a_clock_round_trips_and_a_bad_one_is_refused() {
        let text = "000000001234abcd0123456789abcdef";
        assert_eq!(format_clock(&parse_clock(text).unwrap()).unwrap(), text);
        assert_eq!(
            parse_clock("0000000012340123456789ABCDEF"),
            Err(ClockError::Invalid)
        );
        assert_eq!(parse_clock("short"), Err(ClockError::Invalid));
    }
}
