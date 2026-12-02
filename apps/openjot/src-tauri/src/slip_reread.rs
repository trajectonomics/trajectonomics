//! Re-reading the OCR text of slips already saved, for records whose stored name
//! or note came from an older parser.
//!
//! The re-read never rewrites what a person typed beyond one safe case: the
//! stored payee must be a contiguous run of the newly parsed name's words
//! (punctuation and case ignored), or become one after the PromptPay logo's
//! `mpt` fragments are stripped from its edges. A name that does not fit is left
//! alone, and only an empty note is filled. Amount, date and category are never
//! touched.

use std::collections::HashSet;

use chrono::Local;
use rusqlite::params;
use tauri::State;

use crate::db::{load_settings, normalize_payee, DbState};
use crate::slip_parser::{is_promptpay_fragment_word, parse_slip_qr, parse_slip_text, plain_name_word};

/// One record linked to a slip that still has its OCR text stored.
#[derive(Debug, Clone)]
pub struct RereadRow {
    pub record_id: String,
    pub kind: String,
    pub local_date: String,
    pub amount_satang: i64,
    pub payee_raw: Option<String>,
    pub note: Option<String>,
    pub qr_raw: Option<String>,
    pub ocr_text: String,
}

/// One record a re-read would change. `payee_raw` is `None` when the stored name
/// stays, `note` is `None` when the stored note stays.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RereadChange {
    pub record_id: String,
    pub payee_raw: Option<String>,
    pub payee_normalized: Option<String>,
    pub note: Option<String>,
}

/// One planned change as the review sheet shows it: the record's date and amount,
/// the stored name, and only the fields the re-read would replace.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SlipRereadItem {
    pub record_id: String,
    pub local_date: String,
    pub amount_satang: i64,
    pub old_payee: Option<String>,
    pub new_payee: Option<String>,
    pub new_note: Option<String>,
}

/// The words of a name with case and punctuation ignored.
fn name_words(name: &str) -> Vec<String> {
    name.split_whitespace()
        .map(plain_name_word)
        .filter(|word| !word.is_empty())
        .collect()
}

/// The words of a stored payee with the PromptPay logo's `mpt` fragments
/// stripped from its edges.
fn without_edge_fragments(words: &[String]) -> Vec<String> {
    let mut kept = words.to_vec();
    while kept.first().is_some_and(|word| is_promptpay_fragment_word(word)) {
        kept.remove(0);
    }
    while kept.last().is_some_and(|word| is_promptpay_fragment_word(word)) {
        kept.pop();
    }
    kept
}

/// True when every word of `needle` appears in `haystack` as one contiguous run.
fn contains_word_run(haystack: &[String], needle: &[String]) -> bool {
    !needle.is_empty()
        && needle.len() <= haystack.len()
        && haystack.windows(needle.len()).any(|window| window == needle)
}

/// The safe rule: replace `stored` with `fresh` only when the stored name reads
/// as a cut-off or logo-polluted form of it. An unrelated name, which is what a
/// person typing their own payee produces, never matches.
fn may_replace_name(stored: &str, fresh: &str) -> bool {
    let stored_words = name_words(stored);
    let fresh_words = name_words(fresh);
    if stored_words.is_empty() || fresh_words.is_empty() || stored_words == fresh_words {
        return false;
    }
    if contains_word_run(&fresh_words, &stored_words) {
        return true;
    }
    let stripped = without_edge_fragments(&stored_words);
    !stripped.is_empty()
        && stripped != stored_words
        && (stripped == fresh_words || contains_word_run(&fresh_words, &stripped))
}

/// Plan the changes for these rows without writing anything.
pub fn plan_rereads(rows: &[RereadRow], owner_names: &[String]) -> Vec<RereadChange> {
    let mut changes = Vec::new();
    // A record can have more than one slip row; it changes once.
    let mut changed_records: HashSet<&str> = HashSet::new();
    for row in rows {
        let qr = row.qr_raw.as_deref().and_then(|raw| parse_slip_qr(raw).ok());
        let parsed = parse_slip_text(&row.ocr_text, qr.as_ref(), owner_names, None);
        if parsed.is_non_slip {
            continue;
        }

        // Spending records show who was paid; income records show who paid.
        let fresh_name = if row.kind == "income" {
            parsed.sender_name.as_deref()
        } else {
            parsed.receiver_name.as_deref()
        };
        let new_name = fresh_name
            .filter(|fresh| {
                row.payee_raw
                    .as_deref()
                    .is_some_and(|stored| may_replace_name(stored, fresh))
            })
            .map(str::to_string);
        let new_note = match &parsed.memo {
            Some(memo)
                if !memo.trim().is_empty()
                    && row.note.as_deref().unwrap_or("").trim().is_empty() =>
            {
                Some(memo.clone())
            }
            _ => None,
        };

        if new_name.is_none() && new_note.is_none() {
            continue;
        }
        if !changed_records.insert(row.record_id.as_str()) {
            continue;
        }
        changes.push(RereadChange {
            record_id: row.record_id.clone(),
            payee_normalized: new_name.as_deref().map(normalize_payee),
            payee_raw: new_name,
            note: new_note,
        });
    }
    changes
}

fn load_rows(conn: &rusqlite::Connection) -> Result<Vec<RereadRow>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT r.id, r.kind, r.local_date, r.amount_satang, r.payee_raw, r.note,
                    s.qr_raw, s.ocr_text
             FROM records r
             JOIN slips s ON s.record_id = r.id
             WHERE s.ocr_text IS NOT NULL AND TRIM(s.ocr_text) <> ''",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(RereadRow {
                record_id: r.get(0)?,
                kind: r.get(1)?,
                local_date: r.get(2)?,
                amount_satang: r.get(3)?,
                payee_raw: r.get(4)?,
                note: r.get(5)?,
                qr_raw: r.get(6)?,
                ocr_text: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

/// Builds the review items for the planned changes, taking the date, amount and
/// stored name from the record's first row.
fn items_from(rows: &[RereadRow], changes: &[RereadChange]) -> Vec<SlipRereadItem> {
    changes
        .iter()
        .filter_map(|change| {
            let row = rows.iter().find(|row| row.record_id == change.record_id)?;
            Some(SlipRereadItem {
                record_id: change.record_id.clone(),
                local_date: row.local_date.clone(),
                amount_satang: row.amount_satang,
                old_payee: row.payee_raw.clone(),
                new_payee: change.payee_raw.clone(),
                new_note: change.note.clone(),
            })
        })
        .collect()
}

/// The changes the person ticked. An id that is not planned changes nothing.
fn keep_selected(changes: Vec<RereadChange>, ids: &[String]) -> Vec<RereadChange> {
    let selected: HashSet<&str> = ids.iter().map(String::as_str).collect();
    changes
        .into_iter()
        .filter(|change| selected.contains(change.record_id.as_str()))
        .collect()
}

fn plan_for(conn: &rusqlite::Connection) -> Result<(Vec<RereadRow>, Vec<RereadChange>), String> {
    let settings = load_settings(conn)?;
    let rows = load_rows(conn)?;
    let changes = plan_rereads(&rows, &settings.owner_names);
    Ok((rows, changes))
}

fn changes_for(conn: &rusqlite::Connection) -> Result<Vec<RereadChange>, String> {
    Ok(plan_for(conn)?.1)
}

fn preview_items(conn: &rusqlite::Connection) -> Result<Vec<SlipRereadItem>, String> {
    let (rows, changes) = plan_for(conn)?;
    let mut items = items_from(&rows, &changes);
    items.sort_by(|left, right| {
        right
            .local_date
            .cmp(&left.local_date)
            .then_with(|| left.record_id.cmp(&right.record_id))
    });
    Ok(items)
}

fn apply_planned_changes(
    conn: &rusqlite::Connection,
    changes: &[RereadChange],
) -> Result<u32, String> {
    let now = Local::now().to_rfc3339();
    let mut changed = 0u32;
    for change in changes {
        let updated = conn
            .execute(
                "UPDATE records
                 SET payee_raw = COALESCE(?2, payee_raw),
                     payee_normalized = COALESCE(?3, payee_normalized),
                     note = CASE WHEN ?4 IS NULL THEN note ELSE ?4 END,
                     updated_at = ?5
                 WHERE id = ?1",
                params![
                    change.record_id,
                    change.payee_raw,
                    change.payee_normalized,
                    change.note,
                    now
                ],
            )
            .map_err(|e| e.to_string())?;
        changed += updated as u32;
    }
    Ok(changed)
}

#[tauri::command]
pub fn slip_reread_preview(state: State<'_, DbState>) -> Result<Vec<SlipRereadItem>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    preview_items(&conn)
}

#[tauri::command]
pub fn slip_reread_apply(
    state: State<'_, DbState>,
    record_ids: Vec<String>,
) -> Result<u32, String> {
    let mut guard = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let tx = guard.transaction().map_err(|e| e.to_string())?;
    let changes = keep_selected(changes_for(&tx)?, &record_ids);
    let changed = apply_planned_changes(&tx, &changes)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(changed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[allow(clippy::too_many_arguments)]
    fn row_at(
        record_id: &str,
        local_date: &str,
        amount_satang: i64,
        kind: &str,
        payee: Option<&str>,
        note: Option<&str>,
        ocr_text: &str,
    ) -> RereadRow {
        RereadRow {
            record_id: record_id.to_string(),
            kind: kind.to_string(),
            local_date: local_date.to_string(),
            amount_satang,
            payee_raw: payee.map(str::to_string),
            note: note.map(str::to_string),
            qr_raw: None,
            ocr_text: ocr_text.to_string(),
        }
    }

    fn row(
        kind: &str,
        payee: Option<&str>,
        note: Option<&str>,
        ocr_text: &str,
    ) -> RereadRow {
        row_at("rec-1", "2026-12-01", 50000, kind, payee, note, ocr_text)
    }

    fn change(record_id: &str) -> RereadChange {
        RereadChange {
            record_id: record_id.to_string(),
            payee_raw: Some("New Name".to_string()),
            payee_normalized: Some("new name".to_string()),
            note: None,
        }
    }

    fn insert_slip_record(
        conn: &rusqlite::Connection,
        id: &str,
        local_date: &str,
        amount_satang: i64,
        payee: &str,
        note: Option<&str>,
        ocr_text: &str,
    ) {
        conn.execute(
            "INSERT INTO records
             (id, kind, amount_satang, local_date, category_id, payee_raw, payee_normalized,
              note, source, parse_status, is_reviewed, created_at, updated_at)
             VALUES (?1, 'spending', ?2, ?3, 'cat_food', ?4, ?4, ?5, 'slip_auto', 'ok', 1,
                     '2026-12-01T10:00:00+07:00', '2026-12-01T10:00:00+07:00')",
            params![id, amount_satang, local_date, payee, note],
        )
        .expect("insert record");
        conn.execute(
            "INSERT INTO slips (id, record_id, content_sha256, ocr_text, parsed_at)
             VALUES (?1, ?2, ?3, ?4, '2026-12-01T10:00:00+07:00')",
            params![
                format!("slip-{id}"),
                id,
                format!("sha-{id}"),
                ocr_text
            ],
        )
        .expect("insert slip");
    }

    fn remove_db(path: &std::path::Path) {
        for suffix in ["", "-wal", "-shm"] {
            let mut file = path.as_os_str().to_os_string();
            file.push(suffix);
            let _ = std::fs::remove_file(file);
        }
    }

    /// A MAKE spending slip: the receiver's lines sit between the two masked accounts.
    fn make_slip(receiver_lines: &str, after_refs: &str) -> String {
        format!(
            "PAYMENT COMPLETED\nmake\n22 Nov 2026 12:47\nSOMCHAI K\nxxx-x-x1234-x\n\
             {receiver_lines}\nxxx-x-xxxxxx5678-x\nAmount\n48.00 Baht\nFee\n0.00 Baht\n\
             Transaction ID: 0123456abcdeFGHij\n{after_refs}Scan to verify"
        )
    }

    /// A MAKE transfer slip to a person, whose note box has no label of its own.
    fn make_transfer_slip(receiver_lines: &str, after_refs: &str) -> String {
        format!(
            "TRANSFER COMPLETED\nmake\n01 Dec 2026 19:02\nSUPAKONE K\nxxx-x-x6488-x\n\
             {receiver_lines}\nxxx-xxx-8919\nAmount\n500.00 Baht\nFee\n0.00 Baht\n\
             Transaction ID: 0463355o9d6tuo2dxaAs\n{after_refs}Scan to verify"
        )
    }

    #[test]
    fn a_cut_off_company_name_is_completed() {
        let text = make_slip("CP AXTRA PUBLIC\nCOMPANY LIMITED\n(HEAD", "");
        let changes = plan_rereads(
            &[row("spending", Some("COMPANY LIMITED HEAD"), None, &text)],
            &[],
        );
        assert_eq!(changes.len(), 1);
        assert_eq!(
            changes[0].payee_raw.as_deref(),
            Some("CP AXTRA PUBLIC COMPANY LIMITED HEAD")
        );
        assert_eq!(
            changes[0].payee_normalized.as_deref(),
            Some("cp axtra public company limited head")
        );
        assert_eq!(changes[0].note, None);
    }

    #[test]
    fn a_stored_logo_fragment_is_stripped_and_the_full_name_is_used() {
        let text = make_transfer_slip("KOCHANAN\nROJCHOMPOO", "");
        let changes = plan_rereads(
            &[row("spending", Some("KOCHANAN Prompt"), None, &text)],
            &[],
        );
        assert_eq!(changes.len(), 1);
        assert_eq!(
            changes[0].payee_raw.as_deref(),
            Some("KOCHANAN ROJCHOMPOO")
        );

        let changes = plan_rereads(
            &[row("spending", Some("SIRORUT MAYDE ompt"), None, &make_transfer_slip("SIRORUT\nMAYDE", ""))],
            &[],
        );
        assert_eq!(changes.len(), 1);
        assert_eq!(changes[0].payee_raw.as_deref(), Some("SIRORUT MAYDE"));
    }

    #[test]
    fn a_name_the_person_typed_is_left_alone() {
        let text = make_slip("CP AXTRA PUBLIC\nCOMPANY LIMITED\n(HEAD", "");
        let changes = plan_rereads(
            &[row("spending", Some("My Grocery Shop"), None, &text)],
            &[],
        );
        assert!(changes.is_empty());
    }

    #[test]
    fn no_change_when_the_names_are_equal() {
        let text = make_slip("CP AXTRA PUBLIC\nCOMPANY LIMITED\n(HEAD", "");
        let changes = plan_rereads(
            &[
                row(
                    "spending",
                    Some("CP AXTRA PUBLIC COMPANY LIMITED HEAD"),
                    None,
                    &text,
                ),
                row(
                    "spending",
                    Some("cp axtra public company limited head"),
                    None,
                    &text,
                ),
            ],
            &[],
        );
        assert!(changes.is_empty());
    }

    #[test]
    fn the_memo_is_filled_only_when_the_note_is_empty() {
        let note = "Dinner with team";
        let text = make_transfer_slip("KOCHANAN\nROJCHOMPOO", &format!("{note}\n"));
        let changes = plan_rereads(
            &[row("spending", Some("KOCHANAN ROJCHOMPOO"), None, &text)],
            &[],
        );
        assert_eq!(changes.len(), 1);
        assert_eq!(changes[0].payee_raw, None);
        assert_eq!(changes[0].note.as_deref(), Some(note));

        let changes = plan_rereads(
            &[row(
                "spending",
                Some("KOCHANAN ROJCHOMPOO"),
                Some("My own note"),
                &text,
            )],
            &[],
        );
        assert!(changes.is_empty());
    }

    #[test]
    fn a_record_with_two_slips_changes_once() {
        let text = make_slip("CP AXTRA PUBLIC\nCOMPANY LIMITED\n(HEAD", "");
        let changes = plan_rereads(
            &[
                row("spending", Some("COMPANY LIMITED HEAD"), None, &text),
                row("spending", Some("COMPANY LIMITED HEAD"), None, &text),
            ],
            &[],
        );
        assert_eq!(changes.len(), 1);
    }

    #[test]
    fn an_income_record_takes_the_parsed_sender() {
        let text = make_transfer_slip("KOCHANAN\nROJCHOMPOO", "");
        let changes = plan_rereads(&[row("income", Some("SUPAKONE"), None, &text)], &[]);
        assert_eq!(changes.len(), 1);
        assert_eq!(changes[0].payee_raw.as_deref(), Some("SUPAKONE K"));
    }

    #[test]
    fn keep_selected_keeps_only_the_ticked_records() {
        let changes = vec![change("rec-1"), change("rec-2"), change("rec-3")];
        let kept = keep_selected(
            changes.clone(),
            &["rec-2".to_string(), "rec-9".to_string()],
        );
        assert_eq!(kept, vec![change("rec-2")]);
        assert!(keep_selected(changes, &[]).is_empty());
    }

    #[test]
    fn preview_items_carry_the_date_amount_and_both_names() {
        let path = std::env::temp_dir().join(format!(
            "moojot-slip-reread-preview-{}.sqlite3",
            uuid::Uuid::new_v4()
        ));
        let conn = crate::db::init_db(&path).expect("init db");
        let text = make_slip("CP AXTRA PUBLIC\nCOMPANY LIMITED\n(HEAD", "");
        insert_slip_record(
            &conn,
            "rec-old",
            "2026-11-20",
            1200,
            "COMPANY LIMITED HEAD",
            None,
            &text,
        );
        insert_slip_record(
            &conn,
            "rec-new",
            "2026-12-01",
            50000,
            "COMPANY LIMITED HEAD",
            None,
            &text,
        );

        let items = preview_items(&conn).expect("preview");
        assert_eq!(items.len(), 2);
        // Newest first.
        assert_eq!(items[0].record_id, "rec-new");
        assert_eq!(items[1].record_id, "rec-old");
        let newest = &items[0];
        assert_eq!(newest.local_date, "2026-12-01");
        assert_eq!(newest.amount_satang, 50000);
        assert_eq!(newest.old_payee.as_deref(), Some("COMPANY LIMITED HEAD"));
        assert_eq!(
            newest.new_payee.as_deref(),
            Some("CP AXTRA PUBLIC COMPANY LIMITED HEAD")
        );
        assert_eq!(newest.new_note, None);
        assert_eq!(items[1].amount_satang, 1200);

        drop(conn);
        remove_db(&path);
    }

    #[test]
    fn apply_changes_only_the_ticked_records() {
        let path = std::env::temp_dir().join(format!(
            "moojot-slip-reread-ticked-{}.sqlite3",
            uuid::Uuid::new_v4()
        ));
        let conn = crate::db::init_db(&path).expect("init db");
        insert_slip_record(
            &conn,
            "rec-1",
            "2026-12-01",
            50000,
            "KOCHANAN Prompt",
            None,
            &make_transfer_slip("KOCHANAN\nROJCHOMPOO", "Dinner with team\n"),
        );
        insert_slip_record(
            &conn,
            "rec-2",
            "2026-11-30",
            25000,
            "COMPANY LIMITED HEAD",
            Some("Kept note"),
            &make_slip("CP AXTRA PUBLIC\nCOMPANY LIMITED\n(HEAD", ""),
        );

        let changes = changes_for(&conn).expect("plan");
        assert_eq!(changes.len(), 2);
        let selected = keep_selected(changes, &["rec-1".to_string()]);
        assert_eq!(apply_planned_changes(&conn, &selected).expect("apply"), 1);

        let (payee, note): (String, Option<String>) = conn
            .query_row(
                "SELECT payee_raw, note FROM records WHERE id = 'rec-1'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .expect("read rec-1");
        assert_eq!(payee, "KOCHANAN ROJCHOMPOO");
        assert_eq!(note.as_deref(), Some("Dinner with team"));

        let (payee, note): (String, Option<String>) = conn
            .query_row(
                "SELECT payee_raw, note FROM records WHERE id = 'rec-2'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .expect("read rec-2");
        assert_eq!(payee, "COMPANY LIMITED HEAD");
        assert_eq!(note.as_deref(), Some("Kept note"));

        // An id that is not planned changes nothing.
        let changes = changes_for(&conn).expect("re-plan");
        assert_eq!(
            apply_planned_changes(
                &conn,
                &keep_selected(changes, &["rec-9".to_string()])
            )
            .expect("apply unknown"),
            0
        );

        drop(conn);
        remove_db(&path);
    }

    #[test]
    fn apply_changes_only_the_payee_and_an_empty_note() {
        let path = std::env::temp_dir().join(format!(
            "moojot-slip-reread-{}.sqlite3",
            uuid::Uuid::new_v4()
        ));
        let conn = crate::db::init_db(&path).expect("init db");
        conn.execute(
            "INSERT INTO records
             (id, kind, amount_satang, local_date, category_id, payee_raw, payee_normalized,
              note, source, parse_status, is_reviewed, created_at, updated_at)
             VALUES ('rec-1', 'spending', 50000, '2026-12-01', 'cat_food', 'KOCHANAN Prompt',
                     'kochanan prompt', NULL, 'slip_auto', 'ok', 1,
                     '2026-12-01T10:00:00+07:00', '2026-12-01T10:00:00+07:00')",
            [],
        )
        .expect("insert record");
        conn.execute(
            "INSERT INTO slips (id, record_id, content_sha256, ocr_text, parsed_at)
             VALUES ('slip-1', 'rec-1', 'sha-1', ?1, '2026-12-01T10:00:00+07:00')",
            params![make_transfer_slip("KOCHANAN\nROJCHOMPOO", "Dinner with team\n")],
        )
        .expect("insert slip");

        let changes = changes_for(&conn).expect("plan");
        assert_eq!(changes.len(), 1);
        assert_eq!(apply_planned_changes(&conn, &changes).expect("apply"), 1);

        let (payee, amount, date, category, updated_at, note): (
            String,
            i64,
            String,
            Option<String>,
            String,
            Option<String>,
        ) = conn
            .query_row(
                "SELECT payee_raw, amount_satang, local_date, category_id, updated_at, note
                 FROM records WHERE id = 'rec-1'",
                [],
                |r| {
                    Ok((
                        r.get(0)?,
                        r.get(1)?,
                        r.get(2)?,
                        r.get(3)?,
                        r.get(4)?,
                        r.get(5)?,
                    ))
                },
            )
            .expect("read back");
        assert_eq!(payee, "KOCHANAN ROJCHOMPOO");
        assert_eq!(amount, 50000);
        assert_eq!(date, "2026-12-01");
        assert_eq!(category.as_deref(), Some("cat_food"));
        assert_ne!(updated_at, "2026-12-01T10:00:00+07:00");
        assert_eq!(note.as_deref(), Some("Dinner with team"));
        assert!(changes_for(&conn).expect("re-plan").is_empty());

        drop(conn);
        for suffix in ["", "-wal", "-shm"] {
            let mut file = path.as_os_str().to_os_string();
            file.push(suffix);
            let _ = std::fs::remove_file(file);
        }
    }
}
