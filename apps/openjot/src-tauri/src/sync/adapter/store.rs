//! The device-only tables of Sync's state on this phone (`docs/sync-tables.md`). `sync_engine` is the device's one row: the
//! relay, the account, the signed key bundle, the time of the last run and the space the ledger syncs with. `sync_spaces` holds
//! one row per space this phone syncs, with that space's engine state. Neither holds a secret: the account root key and the
//! relay's token live only in the keystore blob (`keys.rs`).

use rusqlite::{Connection, OptionalExtension, Transaction, params};

/// The device's row. `init_db` creates it before `sync::store::install`, so the registry guard sees it.
pub const TABLE_DDL: &str = "CREATE TABLE IF NOT EXISTS sync_engine (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    relay_url TEXT NOT NULL,
    account_id TEXT NOT NULL,
    bundle_json TEXT,
    last_run_at INTEGER,
    ledger_space TEXT
)";

/// One row per space. `engine_json` is `None` once the space's state is dropped (a restored copy, or keys that cannot be
/// read): the phone then needs setup again. `resign_json` is the owed re-sign list for the space
/// (`share/owed.rs`), or `NULL` while nothing is owed.
pub const SPACES_DDL: &str = "CREATE TABLE IF NOT EXISTS sync_spaces (
    space_id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('personal', 'household', 'summary')),
    engine_json TEXT,
    resign_json TEXT
)";

/// The kind of the personal space, the one a phone makes when Sync is turned on.
pub const PERSONAL: &str = "personal";

/// One pending join: a space this phone asked to join and has not accepted. `waiting_json` holds what a run learned about
/// it (`{inviterName, inviterSafetyCode, role}`, each a text or null), or `None` while nothing is known. It holds no
/// secret: the invite secret itself is never kept here (its id is), and the space's keys stay in `sync_spaces` once the
/// join is accepted.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct JoinRow {
    pub space_id: String,
    pub invite_id: Option<String>,
    pub genesis: Option<String>,
    pub inviter: Option<String>,
    pub my_name: Option<String>,
    pub requested_at: Option<i64>,
    pub waiting_json: Option<String>,
}

/// The pending joins' table, created where `sync_spaces` is (`create_table`).
pub const JOINS_DDL: &str = "CREATE TABLE IF NOT EXISTS sync_joins (
    space_id TEXT PRIMARY KEY,
    invite_id TEXT,
    genesis TEXT,
    inviter TEXT,
    my_name TEXT,
    requested_at INTEGER,
    waiting_json TEXT
)";

/// The device's one row. `ledger_space` names the space the account's ledger syncs with (ADR 0010, decision 7). It is `None`
/// only for a row an older app left with its state already dropped, since the state is what names the space.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Row {
    pub relay_url: String,
    pub account_id: String,
    pub bundle_json: Option<String>,
    pub last_run_at: Option<i64>,
    pub ledger_space: Option<String>,
}

/// One space's row. `kind` is one of the three the table's check allows.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SpaceRow {
    pub space_id: String,
    pub kind: String,
    pub engine_json: Option<String>,
}

/// Creates the tables, and brings a database an older app wrote up to them. It runs on every start, from `init_db` before
/// `sync::store::install`, and a second start changes nothing. An older `sync_engine` has no `ledger_space`, and its
/// `engine_json` is the personal space's state: that state moves to `sync_spaces` (`kind` `personal`), `ledger_space` names
/// the space, and the old column is cleared. The column stays, NULL, because the app never drops a column in production.
pub fn create_table(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(TABLE_DDL)
        .map_err(|e| format!("create sync_engine: {e}"))?;
    conn.execute_batch(SPACES_DDL)
        .map_err(|e| format!("create sync_spaces: {e}"))?;
    conn.execute_batch(JOINS_DDL)
        .map_err(|e| format!("create sync_joins: {e}"))?;
    if !has_column(conn, "sync_engine", "ledger_space")? {
        conn.execute_batch("ALTER TABLE sync_engine ADD COLUMN ledger_space TEXT")
            .map_err(|e| format!("add ledger_space to sync_engine: {e}"))?;
    }
    if !has_column(conn, "sync_spaces", "resign_json")? {
        conn.execute_batch("ALTER TABLE sync_spaces ADD COLUMN resign_json TEXT")
            .map_err(|e| format!("add resign_json to sync_spaces: {e}"))?;
    }
    move_legacy_state(conn)
}

/// True when a table has the column.
fn has_column(conn: &Connection, table: &str, column: &str) -> Result<bool, String> {
    let found: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info(?1) WHERE name = ?2",
            params![table, column],
            |row| row.get(0),
        )
        .map_err(|e| format!("read the columns of {table}: {e}"))?;
    Ok(found > 0)
}

/// Moves an older database's engine state to `sync_spaces` and clears the old column, in one transaction. A state that names
/// no space is cleared without a copy: the phone then needs setup, as a state that cannot be read does.
fn move_legacy_state(conn: &Connection) -> Result<(), String> {
    if !has_column(conn, "sync_engine", "engine_json")? {
        return Ok(());
    }
    let legacy: Option<String> = conn
        .query_row(
            "SELECT engine_json FROM sync_engine WHERE id = 1",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| format!("read the older engine state: {e}"))?
        .flatten();
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin the move of the engine state: {e}"))?;
    if let Some(text) = legacy
        && let Some(space_id) = space_of(&text)
    {
        tx.execute(
            "INSERT OR REPLACE INTO sync_spaces (space_id, kind, engine_json) VALUES (?1, ?2, ?3)",
            params![space_id, PERSONAL, text],
        )
        .map_err(|e| format!("copy the engine state to sync_spaces: {e}"))?;
        tx.execute(
            "UPDATE sync_engine SET ledger_space = ?1 WHERE id = 1",
            params![space_id],
        )
        .map_err(|e| format!("name the ledger space: {e}"))?;
    }
    tx.execute("UPDATE sync_engine SET engine_json = NULL WHERE id = 1", [])
        .map_err(|e| format!("clear the older engine state: {e}"))?;
    tx.commit()
        .map_err(|e| format!("commit the move of the engine state: {e}"))
}

/// The space an engine state names: its `spaceId`, as the state's JSON form (`EngineStateWire`) writes it. `None` when the text
/// names none.
fn space_of(text: &str) -> Option<String> {
    let value: serde_json::Value = serde_json::from_str(text).ok()?;
    value
        .get("spaceId")
        .and_then(serde_json::Value::as_str)
        .filter(|id| !id.is_empty())
        .map(str::to_string)
}

/// The device's row, or `None` when Sync is off on this phone.
pub fn load(conn: &Connection) -> Result<Option<Row>, String> {
    conn.query_row(
        "SELECT relay_url, account_id, bundle_json, last_run_at, ledger_space FROM sync_engine WHERE id = 1",
        [],
        |row| {
            Ok(Row {
                relay_url: row.get(0)?,
                account_id: row.get(1)?,
                bundle_json: row.get(2)?,
                last_run_at: row.get(3)?,
                ledger_space: row.get(4)?,
            })
        },
    )
    .optional()
    .map_err(|e| format!("read sync_engine: {e}"))
}

/// Writes the device's row, replacing any row there was.
pub fn put(conn: &Connection, row: &Row) -> Result<(), String> {
    conn.execute(
        "INSERT OR REPLACE INTO sync_engine (id, relay_url, account_id, bundle_json, last_run_at, ledger_space)
         VALUES (1, ?1, ?2, ?3, ?4, ?5)",
        params![
            row.relay_url,
            row.account_id,
            row.bundle_json,
            row.last_run_at,
            row.ledger_space
        ],
    )
    .map(|_| ())
    .map_err(|e| format!("write sync_engine: {e}"))
}

/// Writes one space's row, updating the row the space had so its `resign_json` (the owed re-sign list)
/// survives: only `kind` and `engine_json` are replaced on a conflict.
pub fn put_space(conn: &Connection, space: &SpaceRow) -> Result<(), String> {
    conn.execute(
        "INSERT INTO sync_spaces (space_id, kind, engine_json) VALUES (?1, ?2, ?3)
         ON CONFLICT(space_id) DO UPDATE SET kind = excluded.kind, engine_json = excluded.engine_json",
        params![space.space_id, space.kind, space.engine_json],
    )
    .map(|_| ())
    .map_err(|e| format!("write sync_spaces: {e}"))
}

/// Writes what turning Sync on or adding a phone leaves: the device's row and the personal space's state, in one transaction.
/// The spaces an older state left are removed first, so the table holds only the spaces this setup made.
pub fn put_setup(conn: &mut Connection, row: &Row, space: &SpaceRow) -> Result<(), String> {
    let tx = conn
        .transaction()
        .map_err(|e| format!("begin the setup: {e}"))?;
    tx.execute("DELETE FROM sync_spaces", [])
        .map_err(|e| format!("clear sync_spaces: {e}"))?;
    put(&tx, row)?;
    put_space(&tx, space)?;
    tx.commit().map_err(|e| format!("commit the setup: {e}"))
}

/// One space's row, or `None` when the phone holds no row for it.
pub fn load_space(conn: &Connection, space_id: &str) -> Result<Option<SpaceRow>, String> {
    conn.query_row(
        "SELECT space_id, kind, engine_json FROM sync_spaces WHERE space_id = ?1",
        params![space_id],
        space_from_row,
    )
    .optional()
    .map_err(|e| format!("read sync_spaces: {e}"))
}

/// Every space's row, in space id order.
pub fn load_spaces(conn: &Connection) -> Result<Vec<SpaceRow>, String> {
    let mut statement = conn
        .prepare("SELECT space_id, kind, engine_json FROM sync_spaces ORDER BY space_id")
        .map_err(|e| format!("read sync_spaces: {e}"))?;
    let rows = statement
        .query_map([], space_from_row)
        .map_err(|e| format!("read sync_spaces: {e}"))?;
    rows.collect::<Result<Vec<SpaceRow>, _>>()
        .map_err(|e| format!("read sync_spaces: {e}"))
}

/// Writes one pending join, replacing the row the space had.
pub fn put_join(conn: &Connection, join: &JoinRow) -> Result<(), String> {
    conn.execute(
        "INSERT OR REPLACE INTO sync_joins
            (space_id, invite_id, genesis, inviter, my_name, requested_at, waiting_json)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            join.space_id,
            join.invite_id,
            join.genesis,
            join.inviter,
            join.my_name,
            join.requested_at,
            join.waiting_json
        ],
    )
    .map(|_| ())
    .map_err(|e| format!("write sync_joins: {e}"))
}

/// Every pending join, in space id order.
pub fn load_joins(conn: &Connection) -> Result<Vec<JoinRow>, String> {
    let mut statement = conn
        .prepare(
            "SELECT space_id, invite_id, genesis, inviter, my_name, requested_at, waiting_json
             FROM sync_joins ORDER BY space_id",
        )
        .map_err(|e| format!("read sync_joins: {e}"))?;
    let rows = statement
        .query_map([], |row| {
            Ok(JoinRow {
                space_id: row.get(0)?,
                invite_id: row.get(1)?,
                genesis: row.get(2)?,
                inviter: row.get(3)?,
                my_name: row.get(4)?,
                requested_at: row.get(5)?,
                waiting_json: row.get(6)?,
            })
        })
        .map_err(|e| format!("read sync_joins: {e}"))?;
    rows.collect::<Result<Vec<JoinRow>, _>>()
        .map_err(|e| format!("read sync_joins: {e}"))
}

/// One pending join, or `None` when the phone holds no join for the space.
pub fn load_join(conn: &Connection, space_id: &str) -> Result<Option<JoinRow>, String> {
    Ok(load_joins(conn)?
        .into_iter()
        .find(|join| join.space_id == space_id))
}

/// Drops one pending join (an accepted join, or one the person abandoned).
pub fn drop_join(conn: &Connection, space_id: &str) -> Result<(), String> {
    conn.execute("DELETE FROM sync_joins WHERE space_id = ?1", params![space_id])
        .map(|_| ())
        .map_err(|e| format!("drop the join: {e}"))
}

/// Drops one departed space's rows in one transaction: its `sync_spaces` row, which holds its engine state and its owed
/// re-sign list (`resign_json`), and any pending join it had (cli ADR 0095, section 11).
pub fn drop_space_rows(tx: &Transaction<'_>, space_id: &str) -> Result<(), String> {
    tx.execute(
        "DELETE FROM sync_spaces WHERE space_id = ?1",
        params![space_id],
    )
    .map_err(|e| format!("drop the space: {e}"))?;
    tx.execute(
        "DELETE FROM sync_joins WHERE space_id = ?1",
        params![space_id],
    )
    .map_err(|e| format!("drop the join: {e}"))?;
    Ok(())
}

/// Names the space the ledger syncs with, in the device's row (ADR 0010, decision 7), inside the caller's transaction.
pub fn set_ledger_space(tx: &Transaction<'_>, space_id: &str) -> Result<(), String> {
    let changed = tx
        .execute(
            "UPDATE sync_engine SET ledger_space = ?1 WHERE id = 1",
            params![space_id],
        )
        .map_err(|e| format!("move the ledger: {e}"))?;
    if changed == 1 {
        Ok(())
    } else {
        Err("move the ledger: no sync_engine row".to_string())
    }
}

fn space_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<SpaceRow> {
    Ok(SpaceRow {
        space_id: row.get(0)?,
        kind: row.get(1)?,
        engine_json: row.get(2)?,
    })
}

/// Saves one space's engine state. It runs inside a mapper transaction, so the rows an apply wrote and the state that reads
/// them commit together.
pub fn save_state(tx: &Transaction<'_>, space_id: &str, engine_json: &str) -> Result<(), String> {
    let changed = tx
        .execute(
            "UPDATE sync_spaces SET engine_json = ?1 WHERE space_id = ?2",
            params![engine_json, space_id],
        )
        .map_err(|e| format!("save the engine state: {e}"))?;
    if changed == 1 {
        Ok(())
    } else {
        Err("save the engine state: no sync_spaces row for the space".to_string())
    }
}

/// Drops every space's engine state and keeps the rest of the rows, so the phone reports that it needs setup.
pub fn drop_state(conn: &Connection) -> Result<(), String> {
    conn.execute("UPDATE sync_spaces SET engine_json = NULL", [])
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

/// Deletes the device's row and every space's row: Sync is off. The data, its clocks and the mapper's tables stay.
pub fn delete(conn: &Connection) -> Result<(), String> {
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin the delete: {e}"))?;
    tx.execute("DELETE FROM sync_spaces", [])
        .map_err(|e| format!("delete sync_spaces: {e}"))?;
    tx.execute("DELETE FROM sync_joins", [])
        .map_err(|e| format!("delete sync_joins: {e}"))?;
    tx.execute("DELETE FROM sync_engine", [])
        .map_err(|e| format!("delete sync_engine: {e}"))?;
    tx.commit().map_err(|e| format!("commit the delete: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::adapter::OsRandom;
    use crate::sync::engine::Env;
    use crate::sync::engine::setup;
    use serde_json::Value;

    fn memory() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        create_table(&conn).unwrap();
        conn
    }

    fn device_row(ledger: Option<&str>) -> Row {
        Row {
            relay_url: "https://relay.test".to_string(),
            account_id: "acct".to_string(),
            bundle_json: Some("{\"v\":1}".to_string()),
            last_run_at: None,
            ledger_space: ledger.map(str::to_string),
        }
    }

    /// The state a phone keeps after turning Sync on, as its saved JSON, with the space id it names.
    fn a_state() -> (String, String) {
        let mut random = OsRandom;
        let mut env = Env {
            now_ms: 0,
            random: &mut random,
        };
        let turn = setup::turn_on("acct_upgrade", "correct horse battery", &mut env).unwrap();
        let json = serde_json::to_string(&turn.state).unwrap();
        (turn.state.space_id.clone(), json)
    }

    /// An older app's database: one `sync_engine` row that keeps the engine state in `engine_json`.
    fn older_database(engine_json: Option<&str>) -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE sync_engine (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                relay_url TEXT NOT NULL,
                account_id TEXT NOT NULL,
                engine_json TEXT,
                bundle_json TEXT,
                last_run_at INTEGER
            )",
        )
        .unwrap();
        conn.execute(
            "INSERT INTO sync_engine (id, relay_url, account_id, engine_json, bundle_json, last_run_at)
             VALUES (1, 'https://relay.test', 'acct_upgrade', ?1, '{\"v\":1}', 42)",
            [engine_json],
        )
        .unwrap();
        conn
    }

    /// Every schema object and every row of the two tables, as text, so two snapshots compare exactly.
    fn snapshot(conn: &Connection) -> Vec<String> {
        let mut lines = Vec::new();
        for sql in [
            "SELECT type || ' ' || name || ' ' || COALESCE(sql, '') FROM sqlite_master ORDER BY name",
            "SELECT COALESCE(relay_url, '') || '|' || COALESCE(account_id, '') || '|' || COALESCE(bundle_json, '') || '|' || COALESCE(CAST(last_run_at AS TEXT), '') || '|' || COALESCE(ledger_space, '') FROM sync_engine",
            "SELECT space_id || '|' || kind || '|' || COALESCE(engine_json, '') FROM sync_spaces ORDER BY space_id",
        ] {
            let mut statement = conn.prepare(sql).unwrap();
            let rows = statement
                .query_map([], |row| row.get::<_, String>(0))
                .unwrap();
            lines.extend(rows.map(Result::unwrap));
        }
        lines
    }

    #[test]
    fn a_row_and_its_spaces_are_put_loaded_dropped_and_deleted() {
        let mut conn = memory();
        assert_eq!(load(&conn).unwrap(), None);
        let (space_id, _) = a_state();
        let space = SpaceRow {
            space_id: space_id.clone(),
            kind: PERSONAL.to_string(),
            engine_json: Some("{}".to_string()),
        };
        let row = device_row(Some(&space_id));
        put_setup(&mut conn, &row, &space).unwrap();
        assert_eq!(load(&conn).unwrap(), Some(row.clone()));
        assert_eq!(load_space(&conn, &space_id).unwrap(), Some(space.clone()));
        drop_state(&conn).unwrap();
        assert_eq!(
            load_space(&conn, &space_id).unwrap().unwrap().engine_json,
            None
        );
        stamp_run(&conn, 42).unwrap();
        assert_eq!(load(&conn).unwrap().unwrap().last_run_at, Some(42));
        delete(&conn).unwrap();
        assert_eq!(load(&conn).unwrap(), None);
        assert!(load_spaces(&conn).unwrap().is_empty());
    }

    #[test]
    fn the_table_holds_at_most_one_device_row_and_only_known_kinds_of_space() {
        let conn = memory();
        put(&conn, &device_row(None)).unwrap();
        assert!(
            conn.execute(
                "INSERT INTO sync_engine (id, relay_url, account_id) VALUES (2, 'x', 'y')",
                [],
            )
            .is_err()
        );
        assert!(
            conn.execute(
                "INSERT INTO sync_spaces (space_id, kind) VALUES ('aa', 'other')",
                [],
            )
            .is_err()
        );
    }

    #[test]
    fn a_join_is_put_loaded_and_dropped() {
        let conn = memory();
        let join = JoinRow {
            space_id: "aa".repeat(16),
            invite_id: Some("bb".repeat(16)),
            genesis: Some("Z2VuZXNpcw".to_string()),
            inviter: Some("acct_inviter".to_string()),
            my_name: Some("Bo".to_string()),
            requested_at: Some(42),
            waiting_json: None,
        };
        put_join(&conn, &join).unwrap();
        assert_eq!(load_join(&conn, &join.space_id).unwrap(), Some(join.clone()));
        let mut waiting = join.clone();
        waiting.waiting_json = Some("{}".to_string());
        put_join(&conn, &waiting).unwrap();
        assert_eq!(load_joins(&conn).unwrap(), vec![waiting]);
        drop_join(&conn, &join.space_id).unwrap();
        assert!(load_joins(&conn).unwrap().is_empty());
        assert_eq!(load_join(&conn, &join.space_id).unwrap(), None);
    }

    #[test]
    fn a_fresh_database_has_no_legacy_column_and_no_space() {
        let conn = memory();
        assert!(!has_column(&conn, "sync_engine", "engine_json").unwrap());
        assert!(has_column(&conn, "sync_engine", "ledger_space").unwrap());
        assert!(load_spaces(&conn).unwrap().is_empty());
    }

    #[test]
    fn an_older_engine_state_moves_to_its_space_once_and_names_it_the_ledger() {
        let (space_id, state_json) = a_state();
        let conn = older_database(Some(&state_json));
        create_table(&conn).unwrap();
        // One sync_spaces row, personal, holding the state exactly as the older row kept it.
        assert_eq!(
            load_spaces(&conn).unwrap(),
            vec![SpaceRow {
                space_id: space_id.clone(),
                kind: PERSONAL.to_string(),
                engine_json: Some(state_json.clone()),
            }]
        );
        // The device-wide columns stay, the ledger names the space, and the old column is cleared.
        let device = load(&conn).unwrap().unwrap();
        assert_eq!(device.ledger_space.as_deref(), Some(space_id.as_str()));
        assert_eq!(device.bundle_json.as_deref(), Some("{\"v\":1}"));
        assert_eq!(device.last_run_at, Some(42));
        let legacy: Option<String> = conn
            .query_row("SELECT engine_json FROM sync_engine", [], |row| row.get(0))
            .unwrap();
        assert_eq!(legacy, None);
        // A second start changes nothing: no schema, no row.
        let before = snapshot(&conn);
        create_table(&conn).unwrap();
        assert_eq!(snapshot(&conn), before);
    }

    #[test]
    fn an_older_state_that_names_no_space_is_cleared_and_no_space_is_made() {
        let conn = older_database(Some("not a state"));
        create_table(&conn).unwrap();
        assert!(load_spaces(&conn).unwrap().is_empty());
        assert_eq!(load(&conn).unwrap().unwrap().ledger_space, None);
        let legacy: Option<String> = conn
            .query_row("SELECT engine_json FROM sync_engine", [], |row| row.get(0))
            .unwrap();
        assert_eq!(legacy, None);
    }

    #[test]
    fn an_older_row_with_no_state_gets_no_space_and_keeps_its_device_columns() {
        let conn = older_database(None);
        create_table(&conn).unwrap();
        assert!(load_spaces(&conn).unwrap().is_empty());
        let device = load(&conn).unwrap().unwrap();
        assert_eq!(device.ledger_space, None);
        assert_eq!(device.relay_url, "https://relay.test");
        assert_eq!(device.bundle_json.as_deref(), Some("{\"v\":1}"));
    }

    #[test]
    fn an_older_sync_spaces_table_gains_the_resign_column_once_and_keeps_its_rows() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE sync_spaces (
                space_id TEXT PRIMARY KEY,
                kind TEXT NOT NULL CHECK (kind IN ('personal', 'household', 'summary')),
                engine_json TEXT
            )",
        )
        .unwrap();
        conn.execute(
            "INSERT INTO sync_spaces (space_id, kind, engine_json) VALUES ('aa', 'personal', '{}')",
            [],
        )
        .unwrap();
        assert!(!has_column(&conn, "sync_spaces", "resign_json").unwrap());
        create_table(&conn).unwrap();
        assert!(has_column(&conn, "sync_spaces", "resign_json").unwrap());
        assert_eq!(
            load_space(&conn, "aa").unwrap().unwrap().kind,
            PERSONAL
        );
        let before = snapshot(&conn);
        create_table(&conn).unwrap();
        assert_eq!(snapshot(&conn), before, "a second start changes nothing");
    }

    #[test]
    fn put_space_as_an_upsert_keeps_the_resign_column() {
        let conn = memory();
        let space = SpaceRow {
            space_id: "aa".to_string(),
            kind: PERSONAL.to_string(),
            engine_json: Some("{}".to_string()),
        };
        put_space(&conn, &space).unwrap();
        conn.execute(
            "UPDATE sync_spaces SET resign_json = ?1 WHERE space_id = 'aa'",
            ["[{\"n\":2,\"cutoff\":3}]"],
        )
        .unwrap();
        let mut updated = space.clone();
        updated.engine_json = Some("{\"v\":2}".to_string());
        put_space(&conn, &updated).unwrap();
        let kept: String = conn
            .query_row(
                "SELECT resign_json FROM sync_spaces WHERE space_id = 'aa'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(kept, "[{\"n\":2,\"cutoff\":3}]");
        assert_eq!(load_space(&conn, "aa").unwrap(), Some(updated));
    }

    #[test]
    fn a_moved_state_reads_back_as_the_same_json_value() {
        let (_, state_json) = a_state();
        let conn = older_database(Some(&state_json));
        create_table(&conn).unwrap();
        let moved = load_spaces(&conn).unwrap().remove(0).engine_json.unwrap();
        let before: Value = serde_json::from_str(&state_json).unwrap();
        let after: Value = serde_json::from_str(&moved).unwrap();
        assert_eq!(after, before);
    }
}
