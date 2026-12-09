//! The re-signs a space's writer still owes on this phone: the log entries whose members' records must be
//! re-signed under the new epoch (ADR 0004, decision 3). The list lives in the space's `resign_json` column
//! (`store.rs`), as a JSON array of `{n, cutoff}` objects, ascending by `n`. Each operation is its own
//! transaction, so an owed re-sign is never half-written.

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

/// One owed re-sign: the log entry `n` that took writing away, and the `cutoff` head the re-sign's
/// changes are signed at or after.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Owed {
    pub n: i64,
    pub cutoff: i64,
}

/// The owed list a space holds, ascending by `n`. A `NULL` column (nothing owed yet) reads as empty.
pub fn read_owed(conn: &Connection, space: &str) -> Result<Vec<Owed>, String> {
    let text: Option<String> = conn
        .query_row(
            "SELECT resign_json FROM sync_spaces WHERE space_id = ?1",
            params![space],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| format!("read the owed re-signs: {e}"))?
        .flatten();
    parse_owed_list(text)
}

/// Adds one owed re-sign for a space; a no-op when that `n` is already owed.
pub fn add_owed(conn: &Connection, space: &str, owed: Owed) -> Result<(), String> {
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin adding an owed re-sign: {e}"))?;
    let mut list = read_owed(&tx, space)?;
    if list.iter().any(|held| held.n == owed.n) {
        return Ok(());
    }
    list.push(owed);
    list.sort_by_key(|held| held.n);
    put_owed_list(&tx, space, &list)?;
    tx.commit()
        .map_err(|e| format!("commit the owed re-sign: {e}"))
}

/// Drops the owed re-sign for log entry `n` from a space.
pub fn drop_owed(conn: &Connection, space: &str, n: i64) -> Result<(), String> {
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("begin dropping an owed re-sign: {e}"))?;
    let mut list = read_owed(&tx, space)?;
    list.retain(|held| held.n != n);
    put_owed_list(&tx, space, &list)?;
    tx.commit()
        .map_err(|e| format!("commit dropping the owed re-sign: {e}"))
}

/// Parses a `resign_json` column's text into the owed list, ascending by `n`; `NULL` is empty.
fn parse_owed_list(text: Option<String>) -> Result<Vec<Owed>, String> {
    match text {
        None => Ok(Vec::new()),
        Some(text) => {
            let mut list: Vec<Owed> =
                serde_json::from_str(&text).map_err(|e| format!("read the owed re-signs: {e}"))?;
            list.sort_by_key(|held| held.n);
            Ok(list)
        }
    }
}

/// Writes the owed list into a space's row, refusing a space the phone holds no row for. An empty list is
/// written as `NULL`, the column's "nothing owed".
fn put_owed_list(conn: &Connection, space: &str, list: &[Owed]) -> Result<(), String> {
    let text = if list.is_empty() {
        None
    } else {
        Some(serde_json::to_string(list).map_err(|e| format!("write the owed re-signs: {e}"))?)
    };
    let changed = conn
        .execute(
            "UPDATE sync_spaces SET resign_json = ?1 WHERE space_id = ?2",
            params![text, space],
        )
        .map_err(|e| format!("write the owed re-signs: {e}"))?;
    if changed == 1 {
        Ok(())
    } else {
        Err("write the owed re-signs: no sync_spaces row for the space".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::adapter::store::{self, SpaceRow};

    fn space_with(conn: &mut Connection) {
        store::create_table(conn).unwrap();
        store::put_space(
            conn,
            &SpaceRow {
                space_id: "aa".to_string(),
                kind: store::PERSONAL.to_string(),
                engine_json: Some("{}".to_string()),
            },
        )
        .unwrap();
    }

    #[test]
    fn owed_entries_are_added_in_order_without_a_duplicate_n_and_dropped() {
        let mut conn = Connection::open_in_memory().unwrap();
        space_with(&mut conn);
        assert_eq!(read_owed(&conn, "aa").unwrap(), Vec::<Owed>::new());
        add_owed(&conn, "aa", Owed { n: 5, cutoff: 7 }).unwrap();
        add_owed(&conn, "aa", Owed { n: 3, cutoff: 4 }).unwrap();
        add_owed(&conn, "aa", Owed { n: 5, cutoff: 9 }).unwrap();
        assert_eq!(
            read_owed(&conn, "aa").unwrap(),
            vec![Owed { n: 3, cutoff: 4 }, Owed { n: 5, cutoff: 7 }],
            "ascending by n, and the duplicate n is a no-op"
        );
        drop_owed(&conn, "aa", 3).unwrap();
        drop_owed(&conn, "aa", 99).unwrap();
        assert_eq!(
            read_owed(&conn, "aa").unwrap(),
            vec![Owed { n: 5, cutoff: 7 }]
        );
    }

    #[test]
    fn the_owed_list_survives_put_space_and_save_state() {
        let mut conn = Connection::open_in_memory().unwrap();
        space_with(&mut conn);
        add_owed(&conn, "aa", Owed { n: 2, cutoff: 3 }).unwrap();
        store::put_space(
            &conn,
            &SpaceRow {
                space_id: "aa".to_string(),
                kind: store::PERSONAL.to_string(),
                engine_json: Some("{\"v\":2}".to_string()),
            },
        )
        .unwrap();
        assert_eq!(
            read_owed(&conn, "aa").unwrap(),
            vec![Owed { n: 2, cutoff: 3 }]
        );
        let tx = conn.transaction().unwrap();
        store::save_state(&tx, "aa", "{\"v\":3}").unwrap();
        tx.commit().unwrap();
        assert_eq!(
            read_owed(&conn, "aa").unwrap(),
            vec![Owed { n: 2, cutoff: 3 }]
        );
    }
}
