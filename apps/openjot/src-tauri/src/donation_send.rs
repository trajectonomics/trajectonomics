//! The donation flow (#1195): the slips the person can share, the previewed
//! masked payload, the optional blurred picture, and the receipts the Worker
//! answers with. [`donation`] owns the masking rule; this module only sends what
//! the person saw and keeps the receipt.
//!
//! The pure builders and the SQL reads are plain functions with unit tests. The
//! two network calls reuse [`crate::intake`]'s client, headers and error codes.
//! The UI calls these only while `INTAKE_LIVE` in `src/lib/intake.ts` is true, and only
//! for a slip the person previewed and confirmed.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Component, Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use base64::Engine as _;
use chrono::{Local, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

use crate::db::DbState;
use crate::donation::{donation_meta, misfiled_slips, DonationMeta};
use crate::intake::{
    error_code_from_body, error_for_status, intake_base_url, load_intake_receipt, post_body,
    post_json_wire, receipt_from_json, save_intake_receipt, Receipt, StoredReceipt,
    DONATION_TIMEOUTS, DONATION_TIMEOUTS_WITHOUT_IMAGE,
};

/// The Worker's cap on the blurred image part.
pub const IMAGE_MAX_BYTES: usize = 512 * 1024;

/// The app draws the blurred picture back up to this long edge; a larger one was
/// not shrunk and is refused.
pub const IMAGE_MAX_LONG_EDGE: u16 = 720;

/// The most receipts one status or delete request may name.
const RECEIPTS_MAX: usize = 100;

/// One slip the person can preview and send, with the exact payload the Worker
/// would receive.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DonationCandidate {
    pub record_id: String,
    pub meta: DonationMeta,
    pub has_image: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DonationCandidates {
    pub items: Vec<DonationCandidate>,
    pub skipped: u32,
}

/// What the app shows after a send: the receipt without its secret.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SentDonation {
    pub id: String,
    pub expires_on: String,
    pub with_image: bool,
}

/// A receipt as the Shared list shows it, without the secret.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalReceipt {
    pub id: String,
    pub kind: String,
    pub record_id: Option<String>,
    pub with_image: bool,
    pub sent_on: String,
    pub expires_on: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceiptStatuses {
    pub states: BTreeMap<String, String>,
    pub offline: bool,
}

/// A body already built from the preview, ready for the network.
#[derive(Debug)]
pub struct PreparedDonation {
    pub content_type: String,
    pub body: Vec<u8>,
    pub with_image: bool,
}

/// One JPEG at most 512 KiB whose long edge is at most 720 px: any larger picture
/// was not shrunk, and its frame header must say how big it is.
pub fn validate_image(bytes: &[u8]) -> Result<(), String> {
    if bytes.len() > IMAGE_MAX_BYTES || !bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Err("donation_bad_image".to_string());
    }
    let Some((width, height)) = jpeg_size(bytes) else {
        return Err("donation_bad_image".to_string());
    };
    if width.max(height) > IMAGE_MAX_LONG_EDGE {
        return Err("donation_bad_image".to_string());
    }
    Ok(())
}

/// Reads a JPEG's width and height from its SOF0, SOF1 or SOF2 frame header,
/// skipping the markers before it. `None` when there is no such header or the
/// bytes end inside one.
pub fn jpeg_size(bytes: &[u8]) -> Option<(u16, u16)> {
    if !bytes.starts_with(&[0xFF, 0xD8]) {
        return None;
    }
    let mut index = 2;
    while index + 1 < bytes.len() {
        if bytes[index] != 0xFF {
            return None;
        }
        while index < bytes.len() && bytes[index] == 0xFF {
            index += 1;
        }
        let marker = *bytes.get(index)?;
        index += 1;
        // SOI, TEM and the restart markers carry no length.
        if marker == 0xD8 || marker == 0x01 || (0xD0..=0xD7).contains(&marker) {
            continue;
        }
        // No frame header before the end of the image or the scan.
        if marker == 0xD9 || marker == 0xDA {
            return None;
        }
        let length = u16::from_be_bytes([*bytes.get(index)?, *bytes.get(index + 1)?]) as usize;
        if length < 2 || index + length > bytes.len() {
            return None;
        }
        if matches!(marker, 0xC0..=0xC2) {
            // length, precision, height, width, components, ...
            if length < 7 {
                return None;
            }
            let height = u16::from_be_bytes([bytes[index + 3], bytes[index + 4]]);
            let width = u16::from_be_bytes([bytes[index + 5], bytes[index + 6]]);
            return Some((width, height));
        }
        index += length;
    }
    None
}

/// The records this process is sending right now. A record can be claimed once,
/// so a second send never posts the same slip twice.
#[derive(Debug, Default)]
pub struct InFlightDonations {
    ids: Mutex<HashSet<String>>,
}

impl InFlightDonations {
    pub fn new() -> Self {
        Self::default()
    }

    /// Claims a record for one send. The guard releases it when dropped, on the
    /// success path, an error and a panic alike.
    pub fn claim(&self, record_id: &str) -> Option<InFlightDonation<'_>> {
        let mut ids = self
            .ids
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if !ids.insert(record_id.to_string()) {
            return None;
        }
        Some(InFlightDonation {
            in_flight: self,
            record_id: record_id.to_string(),
        })
    }
}

/// One claimed record, released on drop.
#[derive(Debug)]
pub struct InFlightDonation<'a> {
    in_flight: &'a InFlightDonations,
    record_id: String,
}

impl Drop for InFlightDonation<'_> {
    fn drop(&mut self) {
        let mut ids = self
            .in_flight
            .ids
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        ids.remove(&self.record_id);
    }
}

/// The process-wide set every `send_donation` shares.
fn in_flight_donations() -> &'static InFlightDonations {
    static IN_FLIGHT: OnceLock<InFlightDonations> = OnceLock::new();
    IN_FLIGHT.get_or_init(InFlightDonations::new)
}

/// The multipart body the Worker accepts: the `meta` part first, then the
/// optional blurred picture, then the closing boundary. CRLF everywhere, exactly
/// as `FormData` writes it.
pub fn multipart_body(boundary: &str, meta_json: &str, image: Option<&[u8]>) -> Vec<u8> {
    let mut body = Vec::new();
    body.extend_from_slice(
        format!(
            "--{boundary}\r\n\
             Content-Disposition: form-data; name=\"meta\"\r\n\
             Content-Type: application/json\r\n\
             \r\n"
        )
        .as_bytes(),
    );
    body.extend_from_slice(meta_json.as_bytes());
    body.extend_from_slice(b"\r\n");
    if let Some(bytes) = image {
        body.extend_from_slice(
            format!(
                "--{boundary}\r\n\
                 Content-Disposition: form-data; name=\"image\"; filename=\"slip.jpg\"\r\n\
                 Content-Type: image/jpeg\r\n\
                 \r\n"
            )
            .as_bytes(),
        );
        body.extend_from_slice(bytes);
        body.extend_from_slice(b"\r\n");
    }
    body.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());
    body
}

/// Rebuilds the preview's meta from the database and refuses when it moved, so
/// the bytes sent are always the bytes the person saw.
pub fn prepare_donation(
    conn: &Connection,
    record_id: &str,
    lang: &str,
    platform: Option<&str>,
    app_version: &str,
    shown_meta: &DonationMeta,
    image_base64: Option<&str>,
) -> Result<PreparedDonation, String> {
    // A slip with a saved receipt is never sent again: the Worker already has it.
    if donated_record_ids(conn)?.contains(record_id) {
        return Err("donation_already_sent".to_string());
    }

    let slip = misfiled_slips(conn)?
        .into_iter()
        .find(|slip| slip.record_id == record_id)
        .ok_or_else(|| "donation_changed".to_string())?;
    let meta = donation_meta(&slip, app_version, platform, lang)
        .map_err(|_| "donation_changed".to_string())?;
    if &meta != shown_meta {
        return Err("donation_changed".to_string());
    }

    let image = match image_base64 {
        None => None,
        Some(encoded) => {
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(encoded.trim())
                .map_err(|_| "donation_bad_image".to_string())?;
            validate_image(&bytes)?;
            Some(bytes)
        }
    };

    let meta_json = serde_json::to_string(&meta).map_err(|_| "intake_failed".to_string())?;
    let boundary = format!("openjot-{}", uuid::Uuid::new_v4().simple());
    let body = multipart_body(&boundary, &meta_json, image.as_deref());
    Ok(PreparedDonation {
        content_type: format!("multipart/form-data; boundary={boundary}"),
        body,
        with_image: image.is_some(),
    })
}

/// The 201 body: the receipt plus whether the Worker stored an image.
pub fn donation_receipt_from_json(text: &str) -> Result<(Receipt, bool), String> {
    let receipt = receipt_from_json(text).map_err(|error| error.0)?;
    if receipt.kind != "donation" {
        return Err("intake_failed".to_string());
    }
    let image = serde_json::from_str::<serde_json::Value>(text)
        .ok()
        .and_then(|value| value.get("image").and_then(serde_json::Value::as_bool))
        .ok_or_else(|| "intake_failed".to_string())?;
    Ok((receipt, image))
}

/// Posts the prepared multipart body. A 422 means the guard refused the text.
pub async fn post_donation(
    prepared: &PreparedDonation,
    app_version: &str,
) -> Result<(Receipt, bool), String> {
    post_donation_at(&intake_base_url(), prepared, app_version).await
}

/// `post_donation` against a given intake base URL (tests use a local server).
pub(crate) async fn post_donation_at(
    base_url: &str,
    prepared: &PreparedDonation,
    app_version: &str,
) -> Result<(Receipt, bool), String> {
    let (status, text) = post_body(
        base_url,
        "/v1/donations",
        app_version,
        &prepared.content_type,
        prepared.body.clone(),
        if prepared.with_image {
            DONATION_TIMEOUTS
        } else {
            DONATION_TIMEOUTS_WITHOUT_IMAGE
        },
    )
    .await
    .map_err(|error| error.0)?;
    if status == 422 {
        return Err("donation_refused".to_string());
    }
    if status != 201 {
        let code = error_code_from_body(&text);
        return Err(error_for_status(status, code.as_deref()));
    }
    donation_receipt_from_json(&text)
}

/// Saves the receipt of a donation the Worker accepted. An error here means the
/// donation arrived but this phone cannot delete it later, so the message carries
/// the receipt id and the sheet treats the slip as sent.
pub fn save_sent_receipt(
    conn: &Connection,
    receipt: &Receipt,
    record_id: &str,
    with_image: bool,
    sent_on: &str,
) -> Result<(), String> {
    save_intake_receipt(conn, receipt, Some(record_id), with_image, sent_on)
        .map_err(|_| format!("donation_receipt_unsaved:{}", receipt.id))
}

/// A stored image path must stay under the app's data directory.
fn slip_image_file(root: &Path, relative: &str) -> Option<PathBuf> {
    if relative.is_empty() || relative.contains('\\') {
        return None;
    }
    let path = Path::new(relative);
    if path.is_absolute()
        || path
            .components()
            .any(|component| !matches!(component, Component::Normal(_)))
    {
        return None;
    }
    let file = root.join(path);
    file.is_file().then_some(file)
}

fn slip_image_paths(conn: &Connection) -> Result<HashMap<String, Option<String>>, String> {
    let mut statement = conn
        .prepare("SELECT record_id, image_path FROM slips")
        .map_err(|error| format!("prepare slip images: {error}"))?;
    let rows = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?))
        })
        .map_err(|error| format!("query slip images: {error}"))?;
    let mut paths = HashMap::new();
    for row in rows {
        let (record_id, path) = row.map_err(|error| format!("read slip image: {error}"))?;
        paths.insert(record_id, path);
    }
    Ok(paths)
}

fn donated_record_ids(conn: &Connection) -> Result<HashSet<String>, String> {
    let mut statement = conn
        .prepare(
            "SELECT record_id FROM intake_receipts
             WHERE kind = 'donation' AND record_id IS NOT NULL",
        )
        .map_err(|error| format!("prepare donated slips: {error}"))?;
    let rows = statement
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|error| format!("query donated slips: {error}"))?;
    let mut ids = HashSet::new();
    for row in rows {
        ids.insert(row.map_err(|error| format!("read donated slip: {error}"))?);
    }
    Ok(ids)
}

/// Every corrected slip that can be sent, newest first, with what the preview
/// needs. `skipped` counts slips whose masked payload cannot be built.
pub fn donation_candidates_at(
    conn: &Connection,
    root: &Path,
    lang: &str,
    platform: Option<&str>,
    app_version: &str,
) -> Result<DonationCandidates, String> {
    let donated = donated_record_ids(conn)?;
    let images = slip_image_paths(conn)?;
    let mut items = Vec::new();
    let mut skipped = 0u32;
    for slip in misfiled_slips(conn)? {
        if donated.contains(&slip.record_id) {
            continue;
        }
        match donation_meta(&slip, app_version, platform, lang) {
            Ok(meta) => {
                let has_image = images
                    .get(&slip.record_id)
                    .and_then(|path| path.as_deref())
                    .and_then(|relative| slip_image_file(root, relative))
                    .is_some();
                items.push(DonationCandidate {
                    record_id: slip.record_id,
                    meta,
                    has_image,
                });
            }
            Err(_) => skipped += 1,
        }
    }
    Ok(DonationCandidates { items, skipped })
}

/// The stored picture of one slip as base64, or `donation_no_image`.
pub fn donation_image_at(
    conn: &Connection,
    root: &Path,
    record_id: &str,
) -> Result<String, String> {
    let relative = conn
        .query_row(
            "SELECT image_path FROM slips WHERE record_id = ?1",
            params![record_id],
            |row| row.get::<_, Option<String>>(0),
        )
        .optional()
        .map_err(|error| format!("read slip image path: {error}"))?
        .flatten()
        .ok_or_else(|| "donation_no_image".to_string())?;
    let file = slip_image_file(root, &relative).ok_or_else(|| "donation_no_image".to_string())?;
    let bytes = std::fs::read(file).map_err(|_| "donation_no_image".to_string())?;
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

/// Every saved receipt, newest first, without the secret.
pub fn list_local_receipts(conn: &Connection) -> Result<Vec<LocalReceipt>, String> {
    let mut statement = conn
        .prepare(
            "SELECT id, kind, record_id, with_image, sent_on, expires_on
             FROM intake_receipts
             ORDER BY sent_on DESC, rowid DESC",
        )
        .map_err(|error| format!("prepare local receipts: {error}"))?;
    let rows = statement
        .query_map([], |row| {
            Ok(LocalReceipt {
                id: row.get(0)?,
                kind: row.get(1)?,
                record_id: row.get(2)?,
                with_image: row.get::<_, i64>(3)? != 0,
                sent_on: row.get(4)?,
                expires_on: row.get(5)?,
            })
        })
        .map_err(|error| format!("query local receipts: {error}"))?;
    let mut receipts = Vec::new();
    for row in rows {
        receipts.push(row.map_err(|error| format!("read local receipt: {error}"))?);
    }
    Ok(receipts)
}

/// A receipt past its UTC expiry is gone without asking the Worker; every other
/// one starts as pending until the Worker answers.
pub fn local_state(expires_on: &str, today: &str) -> &'static str {
    if expires_on < today {
        "gone"
    } else {
        "unknown"
    }
}

pub fn remote_state(state: &str) -> &'static str {
    match state {
        "held" => "held",
        "gone" => "gone",
        _ => "unknown",
    }
}

fn receipt_batch(receipts: &[StoredReceipt]) -> serde_json::Value {
    serde_json::json!({
        "receipts": receipts
            .iter()
            .map(|receipt| serde_json::json!({
                "id": receipt.id,
                "secret": receipt.secret,
            }))
            .collect::<Vec<_>>(),
    })
}

#[derive(Debug, Deserialize)]
struct StatusWire {
    receipts: Vec<StatusEntry>,
}

#[derive(Debug, Deserialize)]
struct StatusEntry {
    id: String,
    state: String,
}

fn parse_status_body(text: &str) -> Result<HashMap<String, String>, ()> {
    let wire: StatusWire = serde_json::from_str(text).map_err(|_| ())?;
    Ok(wire
        .receipts
        .into_iter()
        .map(|entry| (entry.id, entry.state))
        .collect())
}

async fn fetch_status_batch(
    base_url: &str,
    batch: &[StoredReceipt],
    app_version: &str,
) -> Result<HashMap<String, String>, ()> {
    let body = receipt_batch(batch);
    match post_json_wire(
        base_url,
        "/v1/receipts/status",
        app_version,
        &body,
    )
    .await
    {
        Ok((200, text)) => parse_status_body(&text),
        _ => Err(()),
    }
}

/// The Shared list's chips: local expiry first, then the Worker's answer in
/// batches of at most 100. A failed batch leaves the rest unknown and the list
/// says it could not check; it never fails because of the network.
pub async fn receipt_statuses(
    receipts: &[StoredReceipt],
    today: &str,
    app_version: &str,
) -> ReceiptStatuses {
    receipt_statuses_at(&intake_base_url(), receipts, today, app_version).await
}

/// `receipt_statuses` against a given intake base URL (tests use a local server).
pub(crate) async fn receipt_statuses_at(
    base_url: &str,
    receipts: &[StoredReceipt],
    today: &str,
    app_version: &str,
) -> ReceiptStatuses {
    let mut states = BTreeMap::new();
    let mut pending = Vec::new();
    for receipt in receipts {
        let state = local_state(&receipt.expires_on, today);
        if state == "gone" {
            states.insert(receipt.id.clone(), "gone".to_string());
        } else {
            pending.push(receipt.clone());
        }
    }

    let mut offline = false;
    let mut index = 0;
    while index < pending.len() {
        let end = (index + RECEIPTS_MAX).min(pending.len());
        match fetch_status_batch(base_url, &pending[index..end], app_version).await {
            Ok(found) => {
                for receipt in &pending[index..end] {
                    let state = found
                        .get(&receipt.id)
                        .map(|state| remote_state(state))
                        .unwrap_or("unknown");
                    states.insert(receipt.id.clone(), state.to_string());
                }
            }
            Err(()) => {
                for receipt in &pending[index..] {
                    states
                        .entry(receipt.id.clone())
                        .or_insert_with(|| "unknown".to_string());
                }
                offline = true;
                break;
            }
        }
        index = end;
    }

    ReceiptStatuses { states, offline }
}

/// Removes a local receipt row only for the two answers the Worker treats as
/// deleted; any other outcome keeps it.
pub fn apply_delete(conn: &Connection, id: &str, outcome: &str) -> Result<String, String> {
    if outcome != "deleted" && outcome != "gone" {
        return Err("intake_failed".to_string());
    }
    conn.execute("DELETE FROM intake_receipts WHERE id = ?1", params![id])
        .map_err(|error| format!("delete intake receipt: {error}"))?;
    Ok(outcome.to_string())
}

#[derive(Debug, Deserialize)]
struct DeleteWire {
    #[serde(default)]
    deleted: Vec<String>,
    #[serde(default)]
    gone: Vec<String>,
}

pub fn delete_outcome(text: &str, id: &str) -> Option<&'static str> {
    let wire: DeleteWire = serde_json::from_str(text).ok()?;
    if wire.deleted.iter().any(|deleted| deleted == id) {
        Some("deleted")
    } else if wire.gone.iter().any(|gone| gone == id) {
        Some("gone")
    } else {
        None
    }
}

fn app_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|error| format!("resolve app_data_dir: {error}"))
}

/// The slips the person can share right now, newest first.
#[tauri::command]
pub fn donation_candidates(
    app: AppHandle,
    state: State<'_, DbState>,
    lang: String,
    platform: Option<String>,
) -> Result<DonationCandidates, String> {
    let root = app_data_dir(&app)?;
    let app_version = app.package_info().version.to_string();
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    donation_candidates_at(&conn, &root, &lang, platform.as_deref(), &app_version)
}

/// The stored picture of one slip, base64, for the blurred preview.
#[tauri::command]
pub fn donation_image(
    app: AppHandle,
    state: State<'_, DbState>,
    record_id: String,
) -> Result<String, String> {
    let root = app_data_dir(&app)?;
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    donation_image_at(&conn, &root, &record_id)
}

/// Sends one previewed slip and keeps the receipt. The DB lock is held only to
/// rebuild the payload and to store the receipt, never across the request.
#[tauri::command]
pub async fn send_donation(
    app: AppHandle,
    state: State<'_, DbState>,
    record_id: String,
    lang: String,
    platform: Option<String>,
    shown_meta: DonationMeta,
    image_base64: Option<String>,
) -> Result<SentDonation, String> {
    // A second call for the same record while the first is still running posts
    // nothing. The guard is released on every exit path, including an error.
    let _in_flight = in_flight_donations()
        .claim(&record_id)
        .ok_or_else(|| "donation_in_flight".to_string())?;

    let app_version = app.package_info().version.to_string();
    let prepared = {
        let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        prepare_donation(
            &conn,
            &record_id,
            &lang,
            platform.as_deref(),
            &app_version,
            &shown_meta,
            image_base64.as_deref(),
        )?
    };

    let (receipt, with_image) = post_donation(&prepared, &app_version).await?;
    let sent_on = Local::now().format("%Y-%m-%d").to_string();
    {
        let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        save_sent_receipt(&conn, &receipt, &record_id, with_image, &sent_on)?;
    }
    Ok(SentDonation {
        id: receipt.id,
        expires_on: receipt.expires_on,
        with_image,
    })
}

/// Every saved receipt, newest first, without the secret.
#[tauri::command]
pub fn intake_receipts(state: State<'_, DbState>) -> Result<Vec<LocalReceipt>, String> {
    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    list_local_receipts(&conn)
}

/// Held, gone or unknown for every saved receipt. Never fails because of the
/// network: the receipts it could not check are `unknown` and `offline` is true.
#[tauri::command]
pub async fn intake_receipts_status(
    app: AppHandle,
    state: State<'_, DbState>,
) -> Result<ReceiptStatuses, String> {
    let receipts = {
        let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        crate::intake::list_stored_receipts(&conn)?
    };
    let app_version = app.package_info().version.to_string();
    let today = Utc::now().format("%Y-%m-%d").to_string();
    Ok(receipt_statuses(&receipts, &today, &app_version).await)
}

/// Deletes one receipt at the Worker, then locally only when it answered
/// `deleted` or `gone`. Any error keeps the row.
#[tauri::command]
pub async fn delete_intake_receipt(
    app: AppHandle,
    state: State<'_, DbState>,
    id: String,
) -> Result<String, String> {
    let receipt = {
        let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        load_intake_receipt(&conn, &id)?
    };
    let Some(receipt) = receipt else {
        return Ok("gone".to_string());
    };

    let app_version = app.package_info().version.to_string();
    let body = receipt_batch(std::slice::from_ref(&receipt));
    let (status, text) = post_json_wire(
        &intake_base_url(),
        "/v1/receipts/delete",
        &app_version,
        &body,
    )
    .await
    .map_err(|error| error.0)?;
    if status != 200 {
        let code = error_code_from_body(&text);
        return Err(error_for_status(status, code.as_deref()));
    }
    let outcome = delete_outcome(&text, &receipt.id).ok_or_else(|| "intake_failed".to_string())?;

    let conn = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    apply_delete(&conn, &receipt.id, outcome)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::donation::DonationSlip;
    use std::fs;

    const ID: &str = "0123456789abcdefghijkl";
    const SECRET: &str = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFG";
    /// Synthetic slip text: no real names, accounts or references.
    const OCR: &str =
        "Transfer successful\nFrom MR. TEST PERSON\nAmount THB 1,234.56\nReference TXN0123456789";
    /// A real 8x8 grey JPEG, used only to prove the image part goes through.
    const TINY_JPEG: &str = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD1qiiigD//2Q==";

    /// A real 2x1 baseline JPEG (SOF0), for the frame-header tests.
    const BASELINE_2X1_JPEG: &str = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCxRRRXYch//9k=";
    /// A real 2x1 progressive JPEG (SOF2).
    const PROGRESSIVE_2X1_JPEG: &str = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wgARCAABAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAP/xAAUAQEAAAAAAAAAAAAAAAAAAAAD/9oADAMBAAIQAxAAAAGgYf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAQUCf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Bf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Bf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEABj8Cf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAT8hf//aAAwDAQACAAMAAAAQB//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Qf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Qf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAT8Qf//Z";
    /// A real 800x2 baseline JPEG: wider than the app ever draws, so it was not
    /// shrunk before it was handed to the command.
    const WIDE_800X2_JPEG: &str = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAyADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCxRRRXYcgUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAf//Z";

    fn decode_jpeg(encoded: &str) -> Vec<u8> {
        base64::engine::general_purpose::STANDARD
            .decode(encoded)
            .expect("decode test jpeg")
    }

    fn temp_db() -> (Connection, PathBuf) {
        let path =
            std::env::temp_dir().join(format!("moojot-donation-{}.sqlite3", uuid::Uuid::new_v4()));
        (crate::db::init_db(&path).expect("init db"), path)
    }

    fn cleanup_db(path: &Path) {
        for suffix in ["", "-wal", "-shm"] {
            let mut file = path.as_os_str().to_os_string();
            file.push(suffix);
            let _ = fs::remove_file(file);
        }
    }

    fn temp_dir() -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("moojot-donation-files-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).expect("create temp dir");
        dir
    }

    fn slip_row(
        conn: &Connection,
        record_id: &str,
        ocr_text: Option<&str>,
        image_path: Option<&str>,
        corrected_at: &str,
    ) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, source,
                                  parse_status, is_reviewed, created_at, updated_at)
             VALUES (?1, 'spending', 42000, 'THB', '2026-12-02', 'slip_auto', 'ok', 1, 'now', 'now')",
            params![record_id],
        )
        .expect("insert slip record");
        conn.execute(
            "INSERT INTO slips (id, record_id, content_sha256, qr_raw, ocr_text, image_path,
                                album_name, detected_bank, parsed_at)
             VALUES (?1, ?2, ?3, '0023000600000101030140202AB', ?4, ?5, 'Screenshots',
                     'kbank', '2026-12-02T18:57:00+07:00')",
            params![
                format!("slip-{record_id}"),
                record_id,
                format!("sha-{record_id}"),
                ocr_text,
                image_path
            ],
        )
        .expect("insert slip");
        conn.execute(
            "INSERT INTO slip_corrections (record_id, detected_bank, corrected_to, corrected_at)
             VALUES (?1, 'kbank', 'make', ?2)",
            params![record_id, corrected_at],
        )
        .expect("insert correction");
    }

    fn receipt(kind: &str, expires_on: &str) -> Receipt {
        Receipt {
            id: ID.to_string(),
            secret: SECRET.to_string(),
            kind: kind.to_string(),
            expires_on: expires_on.to_string(),
        }
    }

    fn synthetic_slip() -> DonationSlip {
        DonationSlip {
            record_id: "rec-1".to_string(),
            ocr_text: Some(OCR.to_string()),
            qr_bank_code: Some("014".to_string()),
            album_name: Some("Screenshots".to_string()),
            guessed_bank: "kbank".to_string(),
            chosen_bank: "make".to_string(),
        }
    }

    #[test]
    fn multipart_body_is_the_exact_worker_shape() {
        let meta = r#"{"app":"openjot"}"#;
        let image = [0xFFu8, 0xD8, 0xFF, 0x00];
        let body = multipart_body("BOUND", meta, Some(&image));
        let expected = [
            b"--BOUND\r\nContent-Disposition: form-data; name=\"meta\"\r\nContent-Type: application/json\r\n\r\n".as_slice(),
            meta.as_bytes(),
            b"\r\n--BOUND\r\nContent-Disposition: form-data; name=\"image\"; filename=\"slip.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n".as_slice(),
            image.as_slice(),
            b"\r\n--BOUND--\r\n".as_slice(),
        ]
        .concat();
        assert_eq!(body, expected);

        let body = multipart_body("BOUND", meta, None);
        let expected = [
            b"--BOUND\r\nContent-Disposition: form-data; name=\"meta\"\r\nContent-Type: application/json\r\n\r\n".as_slice(),
            meta.as_bytes(),
            b"\r\n--BOUND--\r\n".as_slice(),
        ]
        .concat();
        assert_eq!(body, expected);
    }

    #[test]
    fn jpeg_size_reads_baseline_and_progressive_frames() {
        let baseline = decode_jpeg(BASELINE_2X1_JPEG);
        assert_eq!(jpeg_size(&baseline), Some((2, 1)));
        let progressive = decode_jpeg(PROGRESSIVE_2X1_JPEG);
        assert_eq!(jpeg_size(&progressive), Some((2, 1)));
        assert_eq!(jpeg_size(&decode_jpeg(WIDE_800X2_JPEG)), Some((800, 2)));

        // Truncated before or inside the frame header: no size, not a guess.
        assert_eq!(jpeg_size(&baseline[..10]), None);
        assert_eq!(jpeg_size(&baseline[..164]), None);
        assert_eq!(jpeg_size(&[]), None);
        assert_eq!(jpeg_size(&[0xFF, 0xD8, 0xFF]), None);
        // A PNG is not a JPEG.
        assert_eq!(jpeg_size(&[0x89, 0x50, 0x4E, 0x47]), None);
    }

    #[test]
    fn jpeg_size_survives_hostile_bytes() {
        // A segment length of zero or one, a length past the end, a marker with
        // no data, fill bytes forever and an SOF too short to hold a size: each
        // returns None at once, never a panic or a hang.
        for bytes in [
            &[0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x00][..],
            &[0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x01, 0xFF, 0xC0][..],
            &[0xFF, 0xD8, 0xFF, 0xE0, 0xFF, 0xFF, 0x00][..],
            &[0xFF, 0xD8, 0xFF, 0xC0][..],
            &[0xFF, 0xD8, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF][..],
            &[0xFF, 0xD8, 0xFF, 0xC0, 0x00, 0x05, 0x08, 0x00, 0x01][..],
            &[0xFF, 0xD8, 0x00, 0x00, 0x00, 0x00][..],
        ] {
            assert_eq!(jpeg_size(bytes), None, "{bytes:02X?}");
        }
    }

    #[test]
    fn image_validation_checks_the_magic_the_cap_and_the_size() {
        let baseline = decode_jpeg(BASELINE_2X1_JPEG);
        assert!(validate_image(&baseline).is_ok());
        assert!(validate_image(&decode_jpeg(PROGRESSIVE_2X1_JPEG)).is_ok());

        // The magic alone is not a picture: there is no frame header to check.
        assert_eq!(
            validate_image(&[0xFF, 0xD8, 0xFF]).unwrap_err(),
            "donation_bad_image"
        );
        assert_eq!(
            validate_image(&[0xFF, 0xD8]).unwrap_err(),
            "donation_bad_image"
        );
        assert_eq!(
            validate_image(&[0x89, 0x50, 0x4E, 0x47]).unwrap_err(),
            "donation_bad_image"
        );

        // A picture that was not shrunk is refused.
        assert_eq!(
            validate_image(&decode_jpeg(WIDE_800X2_JPEG)).unwrap_err(),
            "donation_bad_image"
        );
        // Truncated input is refused rather than sent as a maybe-picture.
        assert_eq!(
            validate_image(&baseline[..164]).unwrap_err(),
            "donation_bad_image"
        );

        // The 512 KiB cap still applies; padding past the frame header is fine.
        let mut at_limit = baseline.clone();
        at_limit.resize(IMAGE_MAX_BYTES, 0);
        assert!(validate_image(&at_limit).is_ok());
        at_limit.push(0);
        assert_eq!(validate_image(&at_limit).unwrap_err(), "donation_bad_image");
    }

    #[test]
    fn an_already_sent_slip_is_refused_before_any_request() {
        let (conn, path) = temp_db();
        slip_row(&conn, "rec-1", Some(OCR), None, "2026-12-03T09:00:00.000Z");
        slip_row(&conn, "rec-2", Some(OCR), None, "2026-12-02T09:00:00.000Z");
        let shown = donation_meta(&synthetic_slip(), "1.8.0", None, "en").expect("meta");
        save_intake_receipt(
            &conn,
            &receipt("donation", "2027-05-31"),
            Some("rec-1"),
            false,
            "2026-12-03",
        )
        .expect("save receipt");
        save_intake_receipt(
            &conn,
            &Receipt {
                id: "abcdefghijklmnopqrstuv".to_string(),
                ..receipt("feedback", "2027-05-31")
            },
            Some("rec-2"),
            false,
            "2026-12-03",
        )
        .expect("save feedback receipt");

        // No body is built and nothing can be posted for an already sent slip.
        assert_eq!(
            prepare_donation(&conn, "rec-1", "en", None, "1.8.0", &shown, None).unwrap_err(),
            "donation_already_sent"
        );

        // A feedback receipt does not block the same record's donation.
        let slip = misfiled_slips(&conn)
            .expect("slips")
            .into_iter()
            .find(|slip| slip.record_id == "rec-2")
            .expect("rec-2");
        let rec2_meta = donation_meta(&slip, "1.8.0", None, "en").expect("meta");
        assert!(prepare_donation(&conn, "rec-2", "en", None, "1.8.0", &rec2_meta, None).is_ok());

        cleanup_db(&path);
    }

    #[test]
    fn an_in_flight_record_is_refused_until_the_first_send_finishes() {
        let in_flight = InFlightDonations::new();
        let first = in_flight.claim("rec-1").expect("first claim");
        assert!(in_flight.claim("rec-1").is_none(), "second claim refused");
        let other = in_flight.claim("rec-2").expect("another record");
        drop(other);
        drop(first);
        let again = in_flight.claim("rec-1").expect("claim after the first");
        drop(again);

        // An error path drops the guard exactly like a success does.
        let result: Result<(), String> = (|| {
            let _guard = in_flight.claim("rec-1").expect("claim in the closure");
            Err("post failed".to_string())
        })();
        assert!(result.is_err());
        assert!(in_flight.claim("rec-1").is_some());
    }

    #[test]
    fn a_receipt_that_cannot_be_saved_says_the_donation_arrived() {
        let (conn, path) = temp_db();
        conn.execute("DROP TABLE intake_receipts", [])
            .expect("drop receipts");
        let error = save_sent_receipt(
            &conn,
            &receipt("donation", "2027-05-31"),
            "rec-1",
            false,
            "2026-12-03",
        )
        .unwrap_err();
        assert_eq!(error, format!("donation_receipt_unsaved:{ID}"));
        assert!(!error.contains(SECRET), "the secret never enters a message");
        cleanup_db(&path);
    }

    #[test]
    fn the_candidates_skip_empty_and_already_sent_slips() {
        let (conn, path) = temp_db();
        let root = temp_dir();
        fs::create_dir_all(root.join("slips")).expect("create slips");
        fs::write(root.join("slips/good.jpg"), [0xFF, 0xD8, 0xFF]).expect("write image");
        slip_row(
            &conn,
            "rec-good",
            Some(OCR),
            Some("slips/good.jpg"),
            "2026-12-03T09:00:00.000Z",
        );
        slip_row(
            &conn,
            "rec-sent",
            Some(OCR),
            None,
            "2026-12-02T09:00:00.000Z",
        );
        slip_row(&conn, "rec-empty", None, None, "2026-12-01T09:00:00.000Z");
        save_intake_receipt(
            &conn,
            &receipt("donation", "2027-05-31"),
            Some("rec-sent"),
            false,
            "2026-12-03",
        )
        .expect("save receipt");

        let out = donation_candidates_at(&conn, &root, "en", Some("Android 14"), "1.8.0")
            .expect("candidates");
        assert_eq!(out.skipped, 1);
        assert_eq!(out.items.len(), 1);
        assert_eq!(out.items[0].record_id, "rec-good");
        assert!(out.items[0].has_image);
        assert_eq!(out.items[0].meta.masked_text.lines().count(), 4);

        fs::remove_dir_all(&root).expect("remove temp dir");
        cleanup_db(&path);
    }

    #[test]
    fn a_missing_or_unsafe_image_file_is_not_offered() {
        let (conn, path) = temp_db();
        let root = temp_dir();
        slip_row(
            &conn,
            "rec-gone",
            Some(OCR),
            Some("slips/missing.jpg"),
            "2026-12-03T09:00:00.000Z",
        );
        slip_row(
            &conn,
            "rec-unsafe",
            Some(OCR),
            Some("../outside.jpg"),
            "2026-12-02T09:00:00.000Z",
        );

        let out = donation_candidates_at(&conn, &root, "en", None, "1.8.0").expect("candidates");
        assert_eq!(out.items.len(), 2);
        assert!(out.items.iter().all(|item| !item.has_image));

        assert_eq!(
            donation_image_at(&conn, &root, "rec-gone").unwrap_err(),
            "donation_no_image"
        );
        assert_eq!(
            donation_image_at(&conn, &root, "rec-unsafe").unwrap_err(),
            "donation_no_image"
        );

        fs::remove_dir_all(&root).expect("remove temp dir");
        cleanup_db(&path);
    }

    #[test]
    fn the_image_command_returns_the_stored_bytes() {
        let (conn, path) = temp_db();
        let root = temp_dir();
        fs::create_dir_all(root.join("slips")).expect("create slips");
        let bytes = [0xFFu8, 0xD8, 0xFF, 0x11, 0x22];
        fs::write(root.join("slips/one.jpg"), bytes).expect("write image");
        slip_row(
            &conn,
            "rec-image",
            Some(OCR),
            Some("slips/one.jpg"),
            "2026-12-03T09:00:00.000Z",
        );

        let encoded = donation_image_at(&conn, &root, "rec-image").expect("image");
        assert_eq!(
            base64::engine::general_purpose::STANDARD
                .decode(encoded)
                .expect("decode"),
            bytes
        );

        fs::remove_dir_all(&root).expect("remove temp dir");
        cleanup_db(&path);
    }

    #[test]
    fn a_changed_preview_is_refused_before_anything_is_built() {
        let (conn, path) = temp_db();
        slip_row(&conn, "rec-1", Some(OCR), None, "2026-12-03T09:00:00.000Z");
        let slip = synthetic_slip();
        let mut shown = donation_meta(&slip, "1.8.0", Some("Android 14"), "en").expect("meta");
        shown.masked_text.push_str(" changed");

        assert_eq!(
            prepare_donation(
                &conn,
                "rec-1",
                "en",
                Some("Android 14"),
                "1.8.0",
                &shown,
                None,
            )
            .unwrap_err(),
            "donation_changed"
        );

        let shown = donation_meta(&slip, "1.8.0", Some("Android 14"), "en").expect("meta");
        let prepared = prepare_donation(
            &conn,
            "rec-1",
            "en",
            Some("Android 14"),
            "1.8.0",
            &shown,
            Some(TINY_JPEG),
        )
        .expect("prepared");
        assert!(
            prepared
                .content_type
                .starts_with("multipart/form-data; boundary=openjot-")
        );
        assert!(prepared.with_image);
        assert!(String::from_utf8_lossy(&prepared.body).contains("filename=\"slip.jpg\""));

        // A missing slip cannot match the preview either.
        assert_eq!(
            prepare_donation(&conn, "rec-missing", "en", None, "1.8.0", &shown, None).unwrap_err(),
            "donation_changed"
        );
        cleanup_db(&path);
    }

    #[test]
    fn a_bad_picture_is_refused() {
        let (conn, path) = temp_db();
        slip_row(&conn, "rec-1", Some(OCR), None, "2026-12-03T09:00:00.000Z");
        let shown = donation_meta(&synthetic_slip(), "1.8.0", None, "en").expect("meta");
        assert_eq!(
            prepare_donation(
                &conn,
                "rec-1",
                "en",
                None,
                "1.8.0",
                &shown,
                Some("not base64!")
            )
            .unwrap_err(),
            "donation_bad_image"
        );
        assert_eq!(
            prepare_donation(
                &conn,
                "rec-1",
                "en",
                None,
                "1.8.0",
                &shown,
                Some("aGVsbG8=")
            )
            .unwrap_err(),
            "donation_bad_image"
        );
        cleanup_db(&path);
    }

    #[test]
    fn the_status_mapping_puts_local_expiry_first() {
        assert_eq!(local_state("2026-12-02", "2026-12-03"), "gone");
        assert_eq!(local_state("2026-12-03", "2026-12-03"), "unknown");
        assert_eq!(local_state("2026-12-04", "2026-12-03"), "unknown");
        assert_eq!(remote_state("held"), "held");
        assert_eq!(remote_state("gone"), "gone");
        assert_eq!(remote_state("weird"), "unknown");
    }

    #[test]
    fn a_batch_never_carries_more_than_the_server_takes() {
        let receipts: Vec<StoredReceipt> = (0..101)
            .map(|index| StoredReceipt {
                id: format!("{ID}{index:02}"),
                secret: SECRET.to_string(),
                kind: "donation".to_string(),
                record_id: None,
                with_image: false,
                sent_on: "2026-12-03".to_string(),
                expires_on: "2027-05-31".to_string(),
            })
            .collect();
        let body = receipt_batch(&receipts[..RECEIPTS_MAX]);
        assert_eq!(body["receipts"].as_array().expect("array").len(), 100);
        assert_eq!(body["receipts"][0]["id"], receipts[0].id);
        // The secret is what the Worker hashes; it never appears in an error.
        assert_eq!(body["receipts"][0]["secret"], SECRET);
    }

    /// A local intake for the network paths: one canned `(status, body)` answer
    /// per connection, and the raw request bytes it saw.
    struct LocalIntake {
        base_url: String,
        seen: std::sync::Arc<std::sync::Mutex<Vec<String>>>,
        workers: Vec<std::thread::JoinHandle<()>>,
    }

    impl LocalIntake {
        fn start(responses: Vec<(u16, String)>) -> Self {
            use std::net::TcpListener;
            let listener = TcpListener::bind("127.0.0.1:0").expect("bind a local intake");
            let base_url = format!("http://{}", listener.local_addr().expect("local addr"));
            let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
            let workers = {
                let seen = std::sync::Arc::clone(&seen);
                vec![std::thread::spawn(move || {
                    use std::io::{Read, Write};
                    // One worker answers in the order the test listed its answers.
                    for (status, body) in responses {
                        let Ok((mut stream, _)) = listener.accept() else {
                            return;
                        };
                        let mut bytes = Vec::new();
                        let mut chunk = [0u8; 8192];
                        loop {
                            let Ok(read) = stream.read(&mut chunk) else {
                                break;
                            };
                            if read == 0 {
                                break;
                            }
                            bytes.extend_from_slice(&chunk[..read]);
                            let Some(end) = bytes.windows(4).position(|w| w == b"\r\n\r\n") else {
                                continue;
                            };
                            let head =
                                String::from_utf8_lossy(&bytes[..end + 4]).to_ascii_lowercase();
                            let length = head
                                .split("\r\n")
                                .find_map(|line| line.strip_prefix("content-length:"))
                                .and_then(|value| value.trim().parse::<usize>().ok())
                                .unwrap_or(0);
                            if bytes.len() >= end + 4 + length {
                                break;
                            }
                        }
                        seen.lock()
                            .expect("requests")
                            .push(String::from_utf8_lossy(&bytes).into_owned());
                        let header = format!(
                            "HTTP/1.1 {status} TEST\r\nContent-Type: application/json\r\n\
                             Content-Length: {}\r\nConnection: close\r\n\r\n",
                            body.len()
                        );
                        let _ = stream.write_all(header.as_bytes());
                        let _ = stream.write_all(body.as_bytes());
                        let _ = stream.flush();
                    }
                })]
            };
            Self {
                base_url,
                seen,
                workers,
            }
        }

        fn requests(&self) -> Vec<String> {
            self.seen.lock().expect("requests").clone()
        }
    }

    impl Drop for LocalIntake {
        fn drop(&mut self) {
            for worker in self.workers.drain(..) {
                let _ = worker.join();
            }
        }
    }

    fn stored_receipt(id: &str, expires_on: &str) -> StoredReceipt {
        StoredReceipt {
            id: id.to_string(),
            secret: SECRET.to_string(),
            kind: "donation".to_string(),
            record_id: None,
            with_image: false,
            sent_on: "2026-12-03".to_string(),
            expires_on: expires_on.to_string(),
        }
    }

    fn prepared_donation() -> PreparedDonation {
        PreparedDonation {
            content_type: "multipart/form-data; boundary=BOUND".to_string(),
            body: b"--BOUND--\r\n".to_vec(),
            with_image: false,
        }
    }

    fn post_at(
        intake: &LocalIntake,
        prepared: &PreparedDonation,
    ) -> Result<(Receipt, bool), String> {
        tauri::async_runtime::block_on(post_donation_at(&intake.base_url, prepared, "1.8.0"))
    }

    #[test]
    fn a_refused_or_failed_send_becomes_its_stable_code() {
        let good = serde_json::json!({
            "id": ID,
            "secret": SECRET,
            "kind": "donation",
            "expiresOn": "2027-05-31",
            "image": true,
        });
        let intake = LocalIntake::start(vec![
            (422, "{}".to_string()),
            (400, r#"{"error":"unknown_field"}"#.to_string()),
            (500, "{}".to_string()),
            (201, r#"{"id":"short"}"#.to_string()),
            (201, good.to_string()),
        ]);
        let prepared = prepared_donation();

        assert_eq!(post_at(&intake, &prepared).unwrap_err(), "donation_refused");
        assert_eq!(
            post_at(&intake, &prepared).unwrap_err(),
            "intake_rejected:unknown_field"
        );
        assert_eq!(post_at(&intake, &prepared).unwrap_err(), "intake_failed");
        assert_eq!(post_at(&intake, &prepared).unwrap_err(), "intake_failed");
        let (receipt, with_image) = post_at(&intake, &prepared).expect("the 201 receipt");
        assert_eq!(receipt.id, ID);
        assert!(with_image);

        // The exact prepared body goes out, with the client version beside it.
        let requests = intake.requests();
        assert_eq!(requests.len(), 5);
        assert!(requests[0].starts_with("POST /v1/donations HTTP/1.1"));
        assert!(requests[0].contains("--BOUND--"));
        assert!(
            requests[0]
                .to_ascii_lowercase()
                .contains("x-intake-client: openjot/1.8.0")
        );
        assert!(requests[0].contains("multipart/form-data; boundary=BOUND"));
    }

    #[test]
    fn an_unreachable_worker_leaves_every_receipt_unknown() {
        let closed = {
            let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("bind then drop");
            format!("http://{}", listener.local_addr().expect("local addr"))
        };
        let receipts = [
            stored_receipt("a", "2027-05-31"),
            stored_receipt("b", "2027-06-01"),
        ];
        let out = tauri::async_runtime::block_on(receipt_statuses_at(
            &closed,
            &receipts,
            "2026-12-03",
            "1.8.0",
        ));
        assert!(out.offline);
        assert_eq!(out.states.len(), 2);
        assert!(out.states.values().all(|state| state == "unknown"));
    }

    #[test]
    fn a_receipt_past_its_local_expiry_is_gone_without_asking() {
        let body = serde_json::json!({
            "receipts": [
                { "id": "b", "state": "gone" },
                { "id": "c", "state": "weird" },
                { "id": "d", "state": "held" },
            ],
        });
        let intake = LocalIntake::start(vec![(200, body.to_string())]);
        let receipts = [
            stored_receipt("a", "2026-12-02"),
            stored_receipt("b", "2027-01-01"),
            stored_receipt("c", "2027-01-01"),
            stored_receipt("d", "2027-01-01"),
        ];
        let out = tauri::async_runtime::block_on(receipt_statuses_at(
            &intake.base_url,
            &receipts,
            "2026-12-03",
            "1.8.0",
        ));
        assert!(!out.offline);
        assert_eq!(out.states["a"], "gone");
        assert_eq!(out.states["b"], "gone");
        assert_eq!(out.states["c"], "unknown");
        assert_eq!(out.states["d"], "held");

        // The locally expired receipt is never named in the batch.
        let requests = intake.requests();
        assert_eq!(requests.len(), 1);
        assert!(!requests[0].contains("\"id\":\"a\""));

        // A 200 that is not the status shape is a failed batch, not a panic.
        assert!(parse_status_body("not json").is_err());
    }

    #[test]
    fn the_status_list_asks_in_batches_and_keeps_the_first_answer_when_a_later_one_fails() {
        let receipts: Vec<StoredReceipt> = (0..150)
            .map(|index| stored_receipt(&format!("{ID}{index:03}"), "2027-05-31"))
            .collect();
        let first: Vec<serde_json::Value> = receipts[..RECEIPTS_MAX]
            .iter()
            .map(|receipt| serde_json::json!({ "id": receipt.id, "state": "held" }))
            .collect();
        let intake = LocalIntake::start(vec![
            (200, serde_json::json!({ "receipts": first }).to_string()),
            (500, "{}".to_string()),
        ]);

        let out = tauri::async_runtime::block_on(receipt_statuses_at(
            &intake.base_url,
            &receipts,
            "2026-12-03",
            "1.8.0",
        ));
        assert!(out.offline);
        assert_eq!(out.states.len(), 150);
        assert_eq!(out.states[&receipts[0].id], "held");
        assert_eq!(out.states[&receipts[RECEIPTS_MAX - 1].id], "held");
        assert_eq!(out.states[&receipts[RECEIPTS_MAX].id], "unknown");
        assert_eq!(out.states[&receipts[149].id], "unknown");

        let requests = intake.requests();
        assert_eq!(requests.len(), 2);
        assert_eq!(requests[0].matches("\"secret\"").count(), RECEIPTS_MAX);
        assert_eq!(
            requests[1].matches("\"secret\"").count(),
            150 - RECEIPTS_MAX
        );
    }

    #[test]
    fn a_windows_style_image_path_is_never_followed() {
        let (conn, path) = temp_db();
        let root = temp_dir();
        slip_row(
            &conn,
            "rec-backslash",
            Some(OCR),
            Some("slips\\one.jpg"),
            "2026-12-03T09:00:00.000Z",
        );
        assert_eq!(
            donation_image_at(&conn, &root, "rec-backslash").unwrap_err(),
            "donation_no_image"
        );
        fs::remove_dir_all(&root).expect("remove temp dir");
        cleanup_db(&path);
    }

    #[test]
    fn delete_removes_the_row_only_on_deleted_or_gone() {
        let (conn, path) = temp_db();
        save_intake_receipt(
            &conn,
            &receipt("feedback", "2027-05-31"),
            None,
            false,
            "2026-12-03",
        )
        .expect("save");

        assert!(apply_delete(&conn, ID, "intake_failed").is_err());
        assert!(load_intake_receipt(&conn, ID).expect("read").is_some());

        assert_eq!(
            apply_delete(&conn, ID, "deleted").expect("delete"),
            "deleted"
        );
        assert!(load_intake_receipt(&conn, ID).expect("read").is_none());

        save_intake_receipt(
            &conn,
            &receipt("feedback", "2027-05-31"),
            None,
            false,
            "2026-12-03",
        )
        .expect("save again");
        assert_eq!(apply_delete(&conn, ID, "gone").expect("gone"), "gone");
        assert!(load_intake_receipt(&conn, ID).expect("read").is_none());
        cleanup_db(&path);
    }

    #[test]
    fn the_delete_body_names_only_what_the_worker_removed() {
        assert_eq!(
            delete_outcome(r#"{"deleted":["a"],"gone":["b"]}"#, "a"),
            Some("deleted")
        );
        assert_eq!(
            delete_outcome(r#"{"deleted":["a"],"gone":["b"]}"#, "b"),
            Some("gone")
        );
        assert_eq!(delete_outcome(r#"{"deleted":[],"gone":[]}"#, "a"), None);
        assert_eq!(delete_outcome("not json", "a"), None);
    }

    #[test]
    fn local_receipts_are_newest_first_and_have_no_secret() {
        let (conn, path) = temp_db();
        let older = StoredReceipt {
            id: "older".to_string(),
            secret: SECRET.to_string(),
            kind: "feedback".to_string(),
            record_id: None,
            with_image: false,
            sent_on: "2026-12-01".to_string(),
            expires_on: "2027-05-30".to_string(),
        };
        let newer = StoredReceipt {
            id: "newer".to_string(),
            secret: SECRET.to_string(),
            kind: "donation".to_string(),
            record_id: Some("rec-1".to_string()),
            with_image: true,
            sent_on: "2026-12-03".to_string(),
            expires_on: "2027-06-01".to_string(),
        };
        for stored in [&older, &newer] {
            conn.execute(
                "INSERT INTO intake_receipts
                    (id, secret, kind, record_id, with_image, sent_on, expires_on)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    &stored.id,
                    &stored.secret,
                    &stored.kind,
                    &stored.record_id,
                    stored.with_image,
                    &stored.sent_on,
                    &stored.expires_on,
                ],
            )
            .expect("insert receipt");
        }

        let receipts = list_local_receipts(&conn).expect("list");
        assert_eq!(receipts.len(), 2);
        assert_eq!(receipts[0].id, "newer");
        assert_eq!(receipts[0].record_id.as_deref(), Some("rec-1"));
        assert!(receipts[0].with_image);
        assert_eq!(receipts[1].id, "older");

        let json = serde_json::to_value(&receipts).expect("json");
        assert!(json[0].get("secret").is_none());
        assert_eq!(json[0]["withImage"], true);
        cleanup_db(&path);
    }

    #[test]
    fn a_donation_receipt_must_be_a_well_formed_donation() {
        let good = serde_json::json!({
            "id": ID,
            "secret": SECRET,
            "kind": "donation",
            "expiresOn": "2027-05-31",
            "image": true,
        });
        let (receipt, with_image) = donation_receipt_from_json(&good.to_string()).expect("receipt");
        assert_eq!(receipt.kind, "donation");
        assert!(with_image);

        let wrong_kind = serde_json::json!({
            "id": ID,
            "secret": SECRET,
            "kind": "feedback",
            "expiresOn": "2027-05-31",
            "image": false,
        });
        assert_eq!(
            donation_receipt_from_json(&wrong_kind.to_string()).unwrap_err(),
            "intake_failed"
        );

        let missing_image = serde_json::json!({
            "id": ID,
            "secret": SECRET,
            "kind": "donation",
            "expiresOn": "2027-05-31",
        });
        assert_eq!(
            donation_receipt_from_json(&missing_image.to_string()).unwrap_err(),
            "intake_failed"
        );
    }

    /// The whole send flow, against a local intake that answers in order: two 201s,
    /// the status batch, the delete, and the status after it.
    #[test]
    fn posts_donations_to_a_local_intake() {
        let second_id = "0123456789abcdefghijkm";
        let receipt = |id: &str, image: bool| {
            serde_json::json!({
                "id": id,
                "secret": SECRET,
                "kind": "donation",
                "expiresOn": "2027-05-31",
                "image": image,
            })
            .to_string()
        };
        let status = |first_state: &str| {
            serde_json::json!({
                "receipts": [
                    { "id": ID, "state": first_state },
                    { "id": second_id, "state": "held" },
                ],
            })
            .to_string()
        };
        let intake = LocalIntake::start(vec![
            (201, receipt(ID, false)),
            (201, receipt(second_id, true)),
            (200, status("held")),
            (
                200,
                serde_json::json!({ "deleted": [ID], "gone": [] }).to_string(),
            ),
            (200, status("gone")),
        ]);

        let slip = synthetic_slip();
        let meta = donation_meta(&slip, "1.8.0", Some("Android 14"), "en").expect("meta");
        let meta_json = serde_json::to_string(&meta).expect("json");
        let boundary = "openjot-test-boundary";

        let body = multipart_body(boundary, &meta_json, None);
        let (status, text) = tauri::async_runtime::block_on(post_body(
            &intake.base_url,
            "/v1/donations",
            "1.8.0",
            &format!("multipart/form-data; boundary={boundary}"),
            body,
            DONATION_TIMEOUTS_WITHOUT_IMAGE,
        ))
        .expect("the local intake accepts the donation");
        assert_eq!(status, 201, "{text}");
        let (first, with_image) = donation_receipt_from_json(&text).expect("receipt");
        assert!(!with_image);

        // A second send of the same record is refused before a body is built, so
        // nothing reaches the intake a second time.
        let (conn, path) = temp_db();
        slip_row(&conn, "rec-1", Some(OCR), None, "2026-12-03T09:00:00.000Z");
        save_intake_receipt(&conn, &first, Some("rec-1"), false, "2026-12-03")
            .expect("save receipt");
        assert_eq!(
            prepare_donation(
                &conn,
                "rec-1",
                "en",
                Some("Android 14"),
                "1.8.0",
                &meta,
                None
            )
            .unwrap_err(),
            "donation_already_sent"
        );
        cleanup_db(&path);

        let jpeg = base64::engine::general_purpose::STANDARD
            .decode(TINY_JPEG)
            .expect("tiny jpeg");
        assert!(jpeg.starts_with(&[0xFF, 0xD8, 0xFF]));
        let body = multipart_body(boundary, &meta_json, Some(&jpeg));
        let (status, text) = tauri::async_runtime::block_on(post_body(
            &intake.base_url,
            "/v1/donations",
            "1.8.0",
            &format!("multipart/form-data; boundary={boundary}"),
            body,
            DONATION_TIMEOUTS,
        ))
        .expect("the local intake accepts the image");
        assert_eq!(status, 201, "{text}");
        let (second, with_image) = donation_receipt_from_json(&text).expect("receipt");
        assert!(with_image);

        let status_body = serde_json::json!({
            "receipts": [
                { "id": first.id, "secret": first.secret },
                { "id": second.id, "secret": second.secret },
            ],
        });
        let (status, text) = tauri::async_runtime::block_on(post_json_wire(
            &intake.base_url,
            "/v1/receipts/status",
            "1.8.0",
            &status_body,
        ))
        .expect("status");
        assert_eq!(status, 200, "{text}");
        let states = parse_status_body(&text).expect("status body");
        assert_eq!(states.get(&first.id).map(String::as_str), Some("held"));
        assert_eq!(states.get(&second.id).map(String::as_str), Some("held"));

        let delete_body = serde_json::json!({
            "receipts": [{ "id": first.id, "secret": first.secret }],
        });
        let (status, text) = tauri::async_runtime::block_on(post_json_wire(
            &intake.base_url,
            "/v1/receipts/delete",
            "1.8.0",
            &delete_body,
        ))
        .expect("delete");
        assert_eq!(status, 200, "{text}");
        assert_eq!(delete_outcome(&text, &first.id), Some("deleted"));

        let (status, text) = tauri::async_runtime::block_on(post_json_wire(
            &intake.base_url,
            "/v1/receipts/status",
            "1.8.0",
            &status_body,
        ))
        .expect("status after delete");
        assert_eq!(status, 200, "{text}");
        let states = parse_status_body(&text).expect("status body");
        assert_eq!(states.get(&first.id).map(String::as_str), Some("gone"));

        // Five requests, in the order the flow makes them, and the second one is multipart.
        let requests = intake.requests();
        assert_eq!(requests.len(), 5);
        assert!(
            requests[0]
                .to_ascii_lowercase()
                .contains("content-type: multipart/form-data")
        );
        assert!(requests[1].to_ascii_lowercase().contains("image/jpeg"));
        assert!(requests[2].starts_with("POST /v1/receipts/status HTTP/1.1"));
        assert!(requests[3].starts_with("POST /v1/receipts/delete HTTP/1.1"));
    }
}
