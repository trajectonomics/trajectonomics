//! The device-only table `sync_engine` (`docs/sync-tables.md`): the one row of Sync's state on this phone. It holds the
//! engine state, the signed key bundle, the relay's origin and the account id. It never holds a secret: the account root
//! key and the relay's token live only in the keystore blob (`keys.rs`).

use rusqlite::{Connection, OptionalExtension, Transaction, params};

/// The table's definition. `init_db` creates it before `sync::store::install`, so the registry guard sees it.
pub const TABLE_DDL: &str = "CREATE TABLE IF NOT EXISTS sync_engine (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    relay_url TEXT NOT NULL,
    account_id TEXT NOT NULL,
    engine_json TEXT,
    bundle_json TEXT,
    last_run_at INTEGER
)";

/// The one row. `engine_json` is `None` once the engine state is dropped (a restored copy, or keys that cannot be read):
/// the phone then needs setup again.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Row {
    pub relay_url: String,
    pub account_id: String,
    pub engine_json: Option<String>,
    pub bundle_json: Option<String>,
    pub last_run_at: Option<i64>,
}

/// Creates the table. Called from `init_db` before the sync triggers are installed.
pub fn create_table(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(TABLE_DDL)
        .map_err(|e| format!("create sync_engine: {e}"))
}

/// The row, or `None` when Sync is off on this phone.
pub fn load(conn: &Connection) -> Result<Option<Row>, String> {
    conn.query_row(
        "SELECT relay_url, account_id, engine_json, bundle_json, last_run_at FROM sync_engine WHERE id = 1",
        [],
        |row| {
            Ok(Row {
                relay_url: row.get(0)?,
                account_id: row.get(1)?,
                engine_json: row.get(2)?,
                bundle_json: row.get(3)?,
                last_run_at: row.get(4)?,
            })
        },
    )
    .optional()
    .map_err(|e| format!("read sync_engine: {e}"))
}

/// Writes the whole row, replacing any row there was.
pub fn put(conn: &Connection, row: &Row) -> Result<(), String> {
    conn.execute(
        "INSERT OR REPLACE INTO sync_engine (id, relay_url, account_id, engine_json, bundle_json, last_run_at)
         VALUES (1, ?1, ?2, ?3, ?4, ?5)",
        params![
            row.relay_url,
            row.account_id,
            row.engine_json,
            row.bundle_json,
            row.last_run_at
        ],
    )
    .map(|_| ())
    .map_err(|e| format!("write sync_engine: {e}"))
}

/// Saves the engine state. It runs inside a mapper transaction, so the rows an apply wrote and the state that reads them
/// commit together.
pub fn save_state(tx: &Transaction<'_>, engine_json: &str) -> Result<(), String> {
    let changed = tx
        .execute(
            "UPDATE sync_engine SET engine_json = ?1 WHERE id = 1",
            params![engine_json],
        )
        .map_err(|e| format!("save the engine state: {e}"))?;
    if changed == 1 {
        Ok(())
    } else {
        Err("save the engine state: no sync_engine row".to_string())
    }
}

/// Drops the engine state and keeps the rest of the row, so the phone reports that it needs setup.
pub fn drop_state(conn: &Connection) -> Result<(), String> {
    conn.execute("UPDATE sync_engine SET engine_json = NULL WHERE id = 1", [])
        .map(|_| ())
        .map_err(|e| format!("drop the engine state: {e}"))
}

/// Records when a run finished.
pub fn stamp_run(conn: &Connection, at_ms: i64) -> Result<(), String> {
    conn.execute(
        "UPDATE sync_engine SET last_run_at = ?1 WHERE id = 1",
        params![at_ms],
    )
    .map(|_| ())
    .map_err(|e| format!("stamp the run: {e}"))
}

/// Deletes the row: Sync is off. The data, its clocks and the mapper's tables stay.
pub fn delete(conn: &Connection) -> Result<(), String> {
    conn.execute("DELETE FROM sync_engine", [])
        .map(|_| ())
        .map_err(|e| format!("delete sync_engine: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn memory() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        create_table(&conn).unwrap();
        conn
    }

    #[test]
    fn a_row_is_put_loaded_dropped_and_deleted() {
        let conn = memory();
        assert_eq!(load(&conn).unwrap(), None);
        let row = Row {
            relay_url: "https://relay.test".to_string(),
            account_id: "acct".to_string(),
            engine_json: Some("{}".to_string()),
            bundle_json: Some("{\"v\":1}".to_string()),
            last_run_at: None,
        };
        put(&conn, &row).unwrap();
        assert_eq!(load(&conn).unwrap(), Some(row.clone()));
        drop_state(&conn).unwrap();
        assert_eq!(load(&conn).unwrap().unwrap().engine_json, None);
        stamp_run(&conn, 42).unwrap();
        assert_eq!(load(&conn).unwrap().unwrap().last_run_at, Some(42));
        delete(&conn).unwrap();
        assert_eq!(load(&conn).unwrap(), None);
    }

    #[test]
    fn the_table_holds_at_most_one_row() {
        let conn = memory();
        let row = Row {
            relay_url: "https://a.test".to_string(),
            account_id: "a".to_string(),
            engine_json: None,
            bundle_json: None,
            last_run_at: None,
        };
        put(&conn, &row).unwrap();
        assert!(
            conn.execute(
                "INSERT INTO sync_engine (id, relay_url, account_id) VALUES (2, 'x', 'y')",
                [],
            )
            .is_err()
        );
    }
}
