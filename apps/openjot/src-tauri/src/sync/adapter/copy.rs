//! The daily copy (`docs/sync-adapter.md`, "The daily copy"). While Sync is on, one copy of the database is written per
//! local day at the start of a run: `VACUUM INTO` writes a temporary file, which is renamed to its final name, and only
//! the newest seven copies are kept, by file name. It is separate from Android backup (#579; ADR 0024, decision 8).

use std::fs;
use std::path::Path;

use rusqlite::Connection;

/// How many copies are kept.
pub const KEEP: usize = 7;
/// The folder under the app's data directory the copies go to.
pub const FOLDER: &str = "sync-copies";

/// The file name of the copy for `date` (`YYYY-MM-DD`).
pub fn file_name(date: &str) -> String {
    format!("moojot-{date}.sqlite3")
}

/// True for a name a copy has: `moojot-YYYY-MM-DD.sqlite3`. Other files in the folder are never removed.
fn is_copy_name(name: &str) -> bool {
    let Some(date) = name
        .strip_prefix("moojot-")
        .and_then(|rest| rest.strip_suffix(".sqlite3"))
    else {
        return false;
    };
    date.len() == 10
        && date.bytes().enumerate().all(|(index, byte)| match index {
            4 | 7 => byte == b'-',
            _ => byte.is_ascii_digit(),
        })
}

/// Writes today's copy if there is none, then keeps the newest [`KEEP`] copies. Returns whether a copy was written.
/// An existing copy for `date` means nothing to do. A failure leaves no half-written file under the final name.
pub fn copy_due(conn: &Connection, folder: &Path, date: &str) -> Result<bool, String> {
    let final_path = folder.join(file_name(date));
    if final_path.exists() {
        prune(folder)?;
        return Ok(false);
    }
    fs::create_dir_all(folder).map_err(|e| format!("create the copy folder: {e}"))?;
    let temporary = folder.join(format!("{}.tmp", file_name(date)));
    if temporary.exists() {
        fs::remove_file(&temporary).map_err(|e| format!("remove an old temporary copy: {e}"))?;
    }
    let target = temporary
        .to_str()
        .ok_or_else(|| "the copy folder is not text".to_string())?;
    conn.execute("VACUUM INTO ?1", [target])
        .map_err(|e| format!("write the copy: {e}"))?;
    fs::rename(&temporary, &final_path).map_err(|e| format!("name the copy: {e}"))?;
    prune(folder)?;
    Ok(true)
}

/// Removes every copy but the newest [`KEEP`], by file name.
fn prune(folder: &Path) -> Result<(), String> {
    let entries = fs::read_dir(folder).map_err(|e| format!("list the copies: {e}"))?;
    let mut names: Vec<String> = entries
        .filter_map(|entry| entry.ok())
        .filter_map(|entry| entry.file_name().to_str().map(str::to_string))
        .filter(|name| is_copy_name(name))
        .collect();
    names.sort();
    names.reverse();
    for name in names.iter().skip(KEEP) {
        fs::remove_file(folder.join(name)).map_err(|e| format!("remove an old copy: {e}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A folder under the system's temporary directory, removed when the test ends.
    struct Folder(std::path::PathBuf);

    impl Folder {
        fn new() -> Self {
            let path = std::env::temp_dir()
                .join(format!("openjot-copies-{}", uuid::Uuid::new_v4().simple()));
            Folder(path)
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn a_copy_is_written_once_a_day_and_the_newest_seven_are_kept() {
        let folder = Folder::new();
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("CREATE TABLE t (x INTEGER); INSERT INTO t VALUES (1);")
            .unwrap();
        assert!(copy_due(&conn, &folder.0, "2026-12-01").unwrap());
        assert!(
            !copy_due(&conn, &folder.0, "2026-12-01").unwrap(),
            "today's copy is there already"
        );
        for day in 2..=9 {
            copy_due(&conn, &folder.0, &format!("2026-12-{day:02}")).unwrap();
        }
        let mut names: Vec<String> = fs::read_dir(&folder.0)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().to_string())
            .collect();
        names.sort();
        assert_eq!(names.len(), KEEP, "{names:?}");
        assert_eq!(
            names.first().map(String::as_str),
            Some("moojot-2026-12-03.sqlite3")
        );
        assert_eq!(
            names.last().map(String::as_str),
            Some("moojot-2026-12-09.sqlite3")
        );
        assert!(
            names.iter().all(|name| !name.ends_with(".tmp")),
            "no temporary file is left: {names:?}"
        );
    }

    #[test]
    fn a_copy_is_a_readable_database_with_the_same_rows() {
        let folder = Folder::new();
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("CREATE TABLE t (x INTEGER); INSERT INTO t VALUES (41), (42);")
            .unwrap();
        copy_due(&conn, &folder.0, "2026-12-09").unwrap();
        let copy = Connection::open(folder.0.join(file_name("2026-12-09"))).unwrap();
        let total: i64 = copy
            .query_row("SELECT SUM(x) FROM t", [], |row| row.get(0))
            .unwrap();
        assert_eq!(total, 83);
    }

    #[test]
    fn only_names_of_copies_are_pruned() {
        assert!(is_copy_name("moojot-2026-12-09.sqlite3"));
        assert!(!is_copy_name("moojot-2026-12-09.sqlite3.tmp"));
        assert!(!is_copy_name("moojot.sqlite3"));
        assert!(!is_copy_name("notes.txt"));
    }
}
