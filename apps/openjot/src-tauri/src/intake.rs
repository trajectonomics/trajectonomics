//! The intake Worker (#1195): one feedback message leaves the phone and comes back as a
//! receipt the app keeps. The Worker is not deployed yet, so the UI that calls this is
//! behind `INTAKE_LIVE` in `src/lib/intake.ts`.

use std::sync::OnceLock;
use std::time::Duration;

use chrono::NaiveDate;
use regex::Regex;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

/// Where the feedback goes once the Worker is live.
pub const INTAKE_URL: &str = "https://intake.trajectonomics.com";
/// The server's message cap, counted after trim.
pub const FEEDBACK_MAX_CHARS: usize = 4000;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedbackInput {
    pub message: String,
    pub reply_email: Option<String>,
    pub lang: String,
    pub platform: Option<String>,
}

/// What the Worker answers with on 201.
#[derive(Debug, Clone, Serialize)]
pub struct Receipt {
    pub id: String,
    pub secret: String,
    pub kind: String,
    pub expires_on: String,
}

/// What the command hands the app: the receipt without the secret.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedbackSaved {
    pub id: String,
    pub expires_on: String,
}

/// A receipt as the app stored it. Serialized into the backup with its secret, on
/// purpose (ADR 0001, decision 10): the backup is how the person can still delete
/// what they shared from another phone.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredReceipt {
    pub id: String,
    pub secret: String,
    pub kind: String,
    pub record_id: Option<String>,
    pub with_image: bool,
    pub sent_on: String,
    pub expires_on: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IntakeError(pub String);

impl IntakeError {
    fn new(code: impl Into<String>) -> Self {
        Self(code.into())
    }
}

impl std::fmt::Display for IntakeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for IntakeError {}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReceiptWire {
    id: String,
    secret: String,
    kind: String,
    expires_on: String,
}

/// The base URL, with a local override for a proof against `wrangler dev` in debug builds.
pub fn intake_base_url() -> String {
    #[cfg(debug_assertions)]
    {
        if let Ok(url) = std::env::var("OPENJOT_INTAKE_URL") {
            let trimmed = url.trim().trim_end_matches('/');
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }
    INTAKE_URL.to_string()
}

fn reply_email_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"^[^\s<>(),;:"\\\[\]@]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$"#)
            .expect("the reply email regex is valid")
    })
}

/// The server's reply-email rule: ASCII, at most 254 characters, and its pattern.
pub fn is_reply_email(text: &str) -> bool {
    text.len() <= 254 && text.is_ascii() && reply_email_regex().is_match(text)
}

/// The `X-Intake-Client` version part the server accepts.
fn valid_app_version(version: &str) -> bool {
    !version.is_empty()
        && version.len() <= 32
        && version
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '+' | '-'))
}

/// Builds the closed body for `POST /v1/feedback`, or refuses with the code the UI shows.
pub fn feedback_body(
    input: &FeedbackInput,
    app_version: &str,
) -> Result<serde_json::Value, String> {
    let message = input.message.trim();
    if message.is_empty() {
        return Err("feedback_empty".to_string());
    }
    // JavaScript counts UTF-16 units; count the same way so the two limits agree.
    if message.encode_utf16().count() > FEEDBACK_MAX_CHARS {
        return Err("feedback_too_long".to_string());
    }
    if message
        .chars()
        .any(|c| c.is_control() && c != '\n' && c != '\t')
    {
        return Err("feedback_control_chars".to_string());
    }

    let reply_email = match input.reply_email.as_deref() {
        None => None,
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                None
            } else if is_reply_email(trimmed) {
                Some(trimmed.to_string())
            } else {
                return Err("feedback_bad_email".to_string());
            }
        }
    };

    let lang = match input.lang.trim() {
        "en" => "en",
        "th" => "th",
        _ => return Err("feedback_bad_lang".to_string()),
    };

    let platform = match input.platform.as_deref() {
        None => None,
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                None
            } else if trimmed.encode_utf16().count() <= 40
                && trimmed.chars().all(|c| (' '..='~').contains(&c))
            {
                Some(trimmed.to_string())
            } else {
                return Err("feedback_bad_platform".to_string());
            }
        }
    };

    if !valid_app_version(app_version) {
        return Err("feedback_bad_version".to_string());
    }

    let body = serde_json::json!({
        "app": "openjot",
        "appVersion": app_version,
        "platform": platform,
        "lang": lang,
        "message": message,
        "replyEmail": reply_email,
    });
    // The server refuses a body over 8 KiB before it reads the message, and Thai costs
    // three bytes a character; refuse here with the code the form can explain.
    if serde_json::to_vec(&body).map_or(true, |bytes| bytes.len() > 8 * 1024) {
        return Err("feedback_too_long".to_string());
    }
    Ok(body)
}

/// The stable error code for a refused status: offline and limits first, then the server's code.
pub fn error_for_status(status: u16, code: Option<&str>) -> String {
    match status {
        429 => "intake_rate_limited".to_string(),
        503 => "intake_busy".to_string(),
        400..=499 => {
            let code = code
                .filter(|value| !value.is_empty())
                .unwrap_or("bad_request");
            format!("intake_rejected:{code}")
        }
        _ => "intake_failed".to_string(),
    }
}

/// The receipt alphabet: base64url without padding, as the server writes ids and secrets.
fn is_base64url(text: &str) -> bool {
    text.chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

/// Parses the 201 body and refuses one that does not hold a receipt.
pub fn receipt_from_json(text: &str) -> Result<Receipt, IntakeError> {
    let wire: ReceiptWire =
        serde_json::from_str(text).map_err(|_| IntakeError::new("intake_failed"))?;
    if wire.id.len() != 22
        || !is_base64url(&wire.id)
        || wire.secret.len() != 43
        || !is_base64url(&wire.secret)
        || (wire.kind != "feedback" && wire.kind != "donation")
        || wire.expires_on.len() != 10
        || NaiveDate::parse_from_str(&wire.expires_on, "%Y-%m-%d").is_err()
    {
        return Err(IntakeError::new("intake_failed"));
    }
    Ok(Receipt {
        id: wire.id,
        secret: wire.secret,
        kind: wire.kind,
        expires_on: wire.expires_on,
    })
}

/// How long one intake request may take. Feedback keeps the 20 s total it has
/// always had; a donation may carry a picture, so it gets a longer upload.
#[derive(Debug, Clone, Copy)]
pub struct IntakeTimeouts {
    /// The connect phase. `None` leaves reqwest's default (no separate cap).
    pub connect: Option<Duration>,
    /// The whole request, connect included.
    pub total: Duration,
}

/// Feedback, the receipt list and delete keep the original 20 s.
pub const INTAKE_TIMEOUTS: IntakeTimeouts = IntakeTimeouts {
    connect: None,
    total: Duration::from_secs(20),
};

/// A donation connects within 10 s, and a picture gets 60 s to upload.
pub const DONATION_TIMEOUTS: IntakeTimeouts = IntakeTimeouts {
    connect: Some(Duration::from_secs(10)),
    total: Duration::from_secs(60),
};

/// A donation without a picture keeps the 20 s total.
pub const DONATION_TIMEOUTS_WITHOUT_IMAGE: IntakeTimeouts = IntakeTimeouts {
    connect: Some(Duration::from_secs(10)),
    total: Duration::from_secs(20),
};

/// The client every intake request uses: no redirect (one would turn a POST into a
/// GET) and an explicit total timeout. Donations also cap the connect phase.
pub fn intake_client(timeouts: IntakeTimeouts) -> Result<reqwest::Client, IntakeError> {
    let mut builder = reqwest::Client::builder()
        .timeout(timeouts.total)
        .redirect(reqwest::redirect::Policy::none());
    if let Some(connect) = timeouts.connect {
        builder = builder.connect_timeout(connect);
    }
    builder
        .build()
        .map_err(|_| IntakeError::new("intake_failed"))
}

/// The `error` code a refusal body carries, when it carries one.
pub fn error_code_from_body(text: &str) -> Option<String> {
    serde_json::from_str::<serde_json::Value>(text)
        .ok()
        .and_then(|value| {
            value
                .get("error")
                .and_then(serde_json::Value::as_str)
                .map(str::to_string)
        })
}

/// Posts one already-built body with an explicit length and the intake client, and
/// returns its status and text. The multipart donation uses this too, with its own
/// timeouts.
pub async fn post_body(
    base_url: &str,
    path: &str,
    app_version: &str,
    content_type: &str,
    body: Vec<u8>,
    timeouts: IntakeTimeouts,
) -> Result<(u16, String), IntakeError> {
    if !valid_app_version(app_version) {
        return Err(IntakeError::new("intake_failed"));
    }
    let url = format!("{}{}", base_url.trim_end_matches('/'), path);
    let length = body.len();
    let response = intake_client(timeouts)?
        .post(&url)
        .header("X-Intake-Client", format!("openjot/{app_version}"))
        .header(reqwest::header::CONTENT_TYPE, content_type)
        .header(reqwest::header::CONTENT_LENGTH, length)
        .body(body)
        .send()
        .await
        .map_err(|error| {
            if error.is_timeout() || error.is_connect() {
                IntakeError::new("intake_offline")
            } else {
                IntakeError::new("intake_failed")
            }
        })?;

    let status = response.status().as_u16();
    let text = response.text().await.map_err(|error| {
        if error.is_timeout() {
            IntakeError::new("intake_offline")
        } else {
            IntakeError::new("intake_failed")
        }
    })?;
    Ok((status, text))
}

/// Posts one JSON body with the shared client and returns its status and text.
pub async fn post_json_wire(
    base_url: &str,
    path: &str,
    app_version: &str,
    body: &serde_json::Value,
) -> Result<(u16, String), IntakeError> {
    let bytes = serde_json::to_vec(body).map_err(|_| IntakeError::new("intake_failed"))?;
    post_body(
        base_url,
        path,
        app_version,
        "application/json",
        bytes,
        INTAKE_TIMEOUTS,
    )
    .await
}

/// Posts one JSON body and turns the refusal into one of the stable `intake_*` strings.
pub async fn post_json(
    base_url: &str,
    path: &str,
    app_version: &str,
    body: &serde_json::Value,
) -> Result<Receipt, IntakeError> {
    let (status, text) = post_json_wire(base_url, path, app_version, body).await?;
    if status != 201 {
        let code = error_code_from_body(&text);
        return Err(IntakeError::new(error_for_status(status, code.as_deref())));
    }
    receipt_from_json(&text)
}

/// Posts one feedback to the intake Worker, or a local one in a debug build.
pub async fn post_feedback(input: &FeedbackInput, app_version: &str) -> Result<Receipt, String> {
    let body = feedback_body(input, app_version)?;
    let base_url = intake_base_url();
    post_json(&base_url, "/v1/feedback", app_version, &body)
        .await
        .map_err(|error| error.0)
}

/// Stores the receipt the Worker answered with. `sent_on` is the local date, never a time.
pub fn save_intake_receipt(
    conn: &Connection,
    receipt: &Receipt,
    record_id: Option<&str>,
    with_image: bool,
    sent_on: &str,
) -> Result<(), String> {
    conn.execute(
        "INSERT OR REPLACE INTO intake_receipts
            (id, secret, kind, record_id, with_image, sent_on, expires_on)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            &receipt.id,
            &receipt.secret,
            &receipt.kind,
            record_id,
            with_image,
            sent_on,
            &receipt.expires_on,
        ],
    )
    .map(|_| ())
    .map_err(|error| format!("save intake receipt: {error}"))
}

/// Every saved receipt, newest first. Used by the backup (which keeps the secret)
/// and by the Shared list, which drops it before the UI sees it.
pub fn list_stored_receipts(conn: &Connection) -> Result<Vec<StoredReceipt>, String> {
    let mut statement = conn
        .prepare(
            "SELECT id, secret, kind, record_id, with_image, sent_on, expires_on
             FROM intake_receipts
             ORDER BY sent_on DESC, rowid DESC",
        )
        .map_err(|error| format!("prepare intake receipts: {error}"))?;
    let rows = statement
        .query_map([], |row| {
            Ok(StoredReceipt {
                id: row.get(0)?,
                secret: row.get(1)?,
                kind: row.get(2)?,
                record_id: row.get(3)?,
                with_image: row.get::<_, i64>(4)? != 0,
                sent_on: row.get(5)?,
                expires_on: row.get(6)?,
            })
        })
        .map_err(|error| format!("query intake receipts: {error}"))?;
    let mut receipts = Vec::new();
    for row in rows {
        receipts.push(row.map_err(|error| format!("read intake receipt: {error}"))?);
    }
    Ok(receipts)
}

/// One stored receipt, for the proof and for the donation flow that comes next.
pub fn load_intake_receipt(conn: &Connection, id: &str) -> Result<Option<StoredReceipt>, String> {
    conn.query_row(
        "SELECT id, secret, kind, record_id, with_image, sent_on, expires_on
         FROM intake_receipts WHERE id = ?1",
        params![id],
        |row| {
            Ok(StoredReceipt {
                id: row.get(0)?,
                secret: row.get(1)?,
                kind: row.get(2)?,
                record_id: row.get(3)?,
                with_image: row.get::<_, i64>(4)? != 0,
                sent_on: row.get(5)?,
                expires_on: row.get(6)?,
            })
        },
    )
    .optional()
    .map_err(|error| format!("read intake receipt: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "0123456789abcdefghijkl";
    const SECRET: &str = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFG";

    fn input(message: &str) -> FeedbackInput {
        FeedbackInput {
            message: message.to_string(),
            reply_email: None,
            lang: "en".to_string(),
            platform: None,
        }
    }

    #[test]
    fn feedback_body_trims_and_matches_the_closed_schema() {
        let value = feedback_body(
            &FeedbackInput {
                message: "  Hello\nworld  ".to_string(),
                reply_email: Some(" nok@example.com ".to_string()),
                lang: "en".to_string(),
                platform: Some(" Android 14 ".to_string()),
            },
            "1.8.0",
        )
        .expect("valid feedback");

        assert_eq!(
            value,
            serde_json::json!({
                "app": "openjot",
                "appVersion": "1.8.0",
                "platform": "Android 14",
                "lang": "en",
                "message": "Hello\nworld",
                "replyEmail": "nok@example.com",
            })
        );
    }

    #[test]
    fn feedback_body_sends_null_for_an_absent_email_and_platform() {
        let value = feedback_body(&input("A small thing"), "1.8.0").expect("valid feedback");
        assert_eq!(value.get("replyEmail"), Some(&serde_json::Value::Null));
        assert_eq!(value.get("platform"), Some(&serde_json::Value::Null));
        assert_eq!(value.get("lang").and_then(|v| v.as_str()), Some("en"));
    }

    #[test]
    fn feedback_body_refuses_an_empty_or_over_long_message() {
        assert_eq!(
            feedback_body(&input("   \n\t "), "1.8.0").unwrap_err(),
            "feedback_empty"
        );
        let at_limit = "a".repeat(FEEDBACK_MAX_CHARS);
        assert!(feedback_body(&input(&at_limit), "1.8.0").is_ok());
        let over = "a".repeat(FEEDBACK_MAX_CHARS + 1);
        assert_eq!(
            feedback_body(&input(&over), "1.8.0").unwrap_err(),
            "feedback_too_long"
        );
        // Padding is trimmed before the count, like the server.
        assert!(feedback_body(&input(&format!("  {at_limit}  ")), "1.8.0").is_ok());
        // Thai is three bytes a character, so 4,000 of them pass the character cap but
        // would break the server's 8 KiB body limit.
        assert_eq!(
            feedback_body(&input(&"ก".repeat(FEEDBACK_MAX_CHARS)), "1.8.0").unwrap_err(),
            "feedback_too_long"
        );
    }

    #[test]
    fn feedback_body_refuses_control_characters_but_keeps_newline_and_tab() {
        assert_eq!(
            feedback_body(&input("hi\u{0007}"), "1.8.0").unwrap_err(),
            "feedback_control_chars"
        );
        assert_eq!(
            feedback_body(&input("hi\rworld"), "1.8.0").unwrap_err(),
            "feedback_control_chars"
        );
        assert!(feedback_body(&input("one\ntwo\tthree"), "1.8.0").is_ok());
    }

    #[test]
    fn feedback_body_refuses_a_bad_reply_email() {
        for email in [
            "a@b",
            "a b@c.co",
            "\"x\"@c.co",
            "a@b.co\r\nBcc: x@y.co",
            "a,b@c.co",
            "<a@b.co>",
            "โนก@example.com",
        ] {
            let bad = FeedbackInput {
                reply_email: Some(email.to_string()),
                ..input("Hello")
            };
            assert_eq!(
                feedback_body(&bad, "1.8.0").unwrap_err(),
                "feedback_bad_email",
                "{email:?}"
            );
        }
        let too_long = format!("{}@example.com", "a".repeat(243));
        let bad = FeedbackInput {
            reply_email: Some(too_long),
            ..input("Hello")
        };
        assert_eq!(
            feedback_body(&bad, "1.8.0").unwrap_err(),
            "feedback_bad_email"
        );
        assert!(is_reply_email(&format!("{}@example.com", "a".repeat(242))));
    }

    #[test]
    fn feedback_body_refuses_a_language_or_platform_the_server_does_not_take() {
        let lang = FeedbackInput {
            lang: "fr".to_string(),
            ..input("Hello")
        };
        assert_eq!(
            feedback_body(&lang, "1.8.0").unwrap_err(),
            "feedback_bad_lang"
        );

        let platform = FeedbackInput {
            platform: Some("Android\n14".to_string()),
            ..input("Hello")
        };
        assert_eq!(
            feedback_body(&platform, "1.8.0").unwrap_err(),
            "feedback_bad_platform"
        );
        let long = FeedbackInput {
            platform: Some("A".repeat(41)),
            ..input("Hello")
        };
        assert_eq!(
            feedback_body(&long, "1.8.0").unwrap_err(),
            "feedback_bad_platform"
        );
    }

    #[test]
    fn statuses_become_the_stable_error_codes() {
        assert_eq!(error_for_status(429, None), "intake_rate_limited");
        assert_eq!(error_for_status(503, None), "intake_busy");
        assert_eq!(
            error_for_status(400, Some("unknown_field")),
            "intake_rejected:unknown_field"
        );
        assert_eq!(
            error_for_status(403, Some("origin_refused")),
            "intake_rejected:origin_refused"
        );
        assert_eq!(error_for_status(411, None), "intake_rejected:bad_request");
        assert_eq!(error_for_status(500, None), "intake_failed");
        assert_eq!(error_for_status(302, None), "intake_failed");
    }

    #[test]
    fn donations_get_a_longer_timeout_than_feedback() {
        assert_eq!(INTAKE_TIMEOUTS.total, Duration::from_secs(20));
        assert_eq!(INTAKE_TIMEOUTS.connect, None);
        assert_eq!(DONATION_TIMEOUTS.total, Duration::from_secs(60));
        assert_eq!(DONATION_TIMEOUTS_WITHOUT_IMAGE.total, Duration::from_secs(20));
        assert_eq!(DONATION_TIMEOUTS.connect, Some(Duration::from_secs(10)));
        assert_eq!(
            DONATION_TIMEOUTS_WITHOUT_IMAGE.connect,
            Some(Duration::from_secs(10))
        );
    }

    #[test]
    fn a_receipt_must_be_well_formed() {
        let good = serde_json::json!({
            "id": ID,
            "secret": SECRET,
            "kind": "feedback",
            "expiresOn": "2027-05-31",
        });
        let receipt = receipt_from_json(&good.to_string()).expect("valid receipt");
        assert_eq!(receipt.id, ID);
        assert_eq!(receipt.secret, SECRET);
        assert_eq!(receipt.kind, "feedback");
        assert_eq!(receipt.expires_on, "2027-05-31");

        for bad in [
            serde_json::json!({ "id": "short", "secret": SECRET, "kind": "feedback", "expiresOn": "2027-05-31" }),
            serde_json::json!({ "id": ID, "secret": "short", "kind": "feedback", "expiresOn": "2027-05-31" }),
            serde_json::json!({ "id": "0123456789abcdefghij+/", "secret": SECRET, "kind": "feedback", "expiresOn": "2027-05-31" }),
            serde_json::json!({ "id": ID, "secret": "0123456789abcdefghijklmnopqrstuvwxyzABCDEF=", "kind": "feedback", "expiresOn": "2027-05-31" }),
            serde_json::json!({ "id": ID, "secret": SECRET, "kind": "other", "expiresOn": "2027-05-31" }),
            serde_json::json!({ "id": ID, "secret": SECRET, "kind": "feedback", "expiresOn": "2027-5-1" }),
        ] {
            assert_eq!(
                receipt_from_json(&bad.to_string()).unwrap_err().0,
                "intake_failed",
                "{bad}"
            );
        }
        assert_eq!(
            receipt_from_json("not json").unwrap_err().0,
            "intake_failed"
        );
    }

    #[test]
    fn the_receipt_table_stores_and_reads_a_feedback() {
        let path =
            std::env::temp_dir().join(format!("moojot-intake-{}.sqlite3", uuid::Uuid::new_v4()));
        let conn = crate::db::init_db(&path).expect("init db");
        let receipt = Receipt {
            id: ID.to_string(),
            secret: SECRET.to_string(),
            kind: "feedback".to_string(),
            expires_on: "2027-05-31".to_string(),
        };
        save_intake_receipt(&conn, &receipt, None, false, "2026-12-03").expect("save");
        let stored = load_intake_receipt(&conn, ID)
            .expect("read")
            .expect("stored");
        assert_eq!(stored.secret, SECRET);
        assert_eq!(stored.kind, "feedback");
        assert_eq!(stored.record_id, None);
        assert!(!stored.with_image);
        assert_eq!(stored.sent_on, "2026-12-03");
        assert_eq!(stored.expires_on, "2027-05-31");
        drop(conn);
        for suffix in ["", "-wal", "-shm"] {
            let mut file = path.as_os_str().to_os_string();
            file.push(suffix);
            let _ = std::fs::remove_file(file);
        }
    }

    /// Run by hand against a local `wrangler dev`, never in CI:
    /// `OPENJOT_INTAKE_TEST_URL=http://127.0.0.1:8787 cargo test --lib posts_feedback_to_a_local_intake -- --ignored`
    #[test]
    #[ignore = "posts one synthetic feedback to a local wrangler dev"]
    fn posts_feedback_to_a_local_intake() {
        let base_url = std::env::var("OPENJOT_INTAKE_TEST_URL")
            .expect("set OPENJOT_INTAKE_TEST_URL to the local intake origin");
        let value = feedback_body(&input("Synthetic feedback from the OpenJot test."), "1.8.0")
            .expect("valid feedback");
        let receipt =
            tauri::async_runtime::block_on(post_json(&base_url, "/v1/feedback", "1.8.0", &value))
                .expect("the local intake accepts the feedback");
        assert_eq!(receipt.id.len(), 22, "a 22-character id");
        assert_eq!(receipt.secret.len(), 43, "a 43-character secret");
        assert_eq!(receipt.kind, "feedback");
    }
}
