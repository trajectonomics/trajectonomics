//! The arguments, client identity, one `traj` run and the parsing for `traj feedback`.
//!
//! The Shell owns the window and the clock; this module builds the argument vector, runs `traj`
//! under a deadline and reads what it printed back, so every rule below is testable without a
//! window.

use std::io::Read;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use crate::date::Ymd;

/// How long the readers get to finish after `traj` exits, before the rest of its process group is
/// killed. A grandchild can hold a pipe open long after the process the Shell started has exited.
const DRAIN_GRACE: Duration = Duration::from_secs(1);
/// How long a reader gets to hand over bytes it already read, once the group is gone.
const SETTLE: Duration = Duration::from_millis(200);
const POLL: Duration = Duration::from_millis(25);

/// What a successful `traj feedback send --json` reports, as the window shows it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FeedbackSent {
    /// The receipt id the intake service issued.
    pub id: String,
    /// The last day the service keeps the feedback, `YYYY-MM-DD`.
    pub expires_on: String,
}

/// The identity `traj feedback preview --json` says a send will carry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FeedbackPreview {
    /// The client app the body names, such as `desktop`.
    pub app: String,
    /// The app's version.
    pub app_version: String,
    /// The platform and architecture, such as `linux x64`, when `traj` knows it.
    pub platform: Option<String>,
    /// The language the body is written in.
    pub lang: String,
}

/// The exact argument vector for `traj feedback send`.
///
/// The email flag comes before `--json`, so the trailing `--` leaves the message as the one
/// positional even when it begins with a dash.
pub fn feedback_args(message: &str, reply_email: Option<&str>) -> Vec<String> {
    let mut args = vec!["feedback".to_owned(), "send".to_owned()];
    if let Some(email) = reply_email {
        args.push("--reply-email".to_owned());
        args.push(email.to_owned());
    }
    args.push("--json".to_owned());
    args.push("--".to_owned());
    args.push(message.to_owned());
    args
}

/// The `X-Intake-Client` value the desktop app sends under, or `None` when the version is not one
/// the intake service accepts (`^desktop/[0-9A-Za-z.+-]{1,32}$`).
pub fn feedback_client(version: &str) -> Option<String> {
    let valid = !version.is_empty()
        && version.len() <= 32
        && version.chars().all(|character| {
            character.is_ascii_alphanumeric() || matches!(character, '.' | '+' | '-')
        });
    valid.then(|| format!("desktop/{version}"))
}

/// Read what `traj feedback send --json` reported.
///
/// The two streams are read separately: `traj` prints the receipt JSON on stdout and a refusal on
/// stderr, and it may also print a one-time notice on stderr after a successful send. A success
/// therefore parses stdout alone, and only a failed exit looks for the error envelope, first on
/// stderr and then on stdout. A failure is the error's `code`, `traj_too_old` for a `traj` that
/// does not know the command yet, and `traj_failed` when neither can be read.
pub fn parse_feedback_result(
    exit_code: Option<i32>,
    stdout: &str,
    stderr: &str,
) -> Result<FeedbackSent, String> {
    if exit_code == Some(0) {
        let value = match serde_json::from_str::<serde_json::Value>(stdout.trim()) {
            Ok(value) => value,
            Err(_) => return Err(too_old_or_failed(stdout, stderr)),
        };
        if let Some(code) = json_code(&value) {
            return Err(too_old_or(code));
        }
        let id = value
            .get("id")
            .and_then(serde_json::Value::as_str)
            .filter(|id| id.len() == 22 && !id.chars().any(char::is_whitespace))
            .ok_or_else(|| "traj_failed".to_owned())?;
        let expires_on = value
            .get("expiresOn")
            .and_then(serde_json::Value::as_str)
            .filter(|date| Ymd::parse(date).is_some())
            .ok_or_else(|| "traj_failed".to_owned())?;
        return Ok(FeedbackSent {
            id: id.to_owned(),
            expires_on: expires_on.to_owned(),
        });
    }

    if let Some(code) = error_code(&envelope(stderr).or_else(|| envelope(stdout))) {
        return Err(too_old_or(code));
    }
    Err(too_old_or_failed(stdout, stderr))
}

/// Read the identity line `traj feedback preview --json` printed on stdout.
///
/// The preview sends nothing, so a caller that fails to read it loses only the line that names the
/// send, never the send itself.
pub fn parse_feedback_preview(stdout: &str) -> Result<FeedbackPreview, String> {
    let value: serde_json::Value =
        serde_json::from_str(stdout.trim()).map_err(|_| "traj_failed".to_owned())?;
    let platform = match value.get("platform") {
        Some(serde_json::Value::String(platform)) if !platform.is_empty() => Some(platform.clone()),
        Some(serde_json::Value::Null) | None | Some(_) => None,
    };
    Ok(FeedbackPreview {
        app: text(&value, "app")?,
        app_version: text(&value, "appVersion")?,
        platform,
        lang: text(&value, "lang")?,
    })
}

/// Run `traj` once and collect its two streams under a deadline.
///
/// `traj` gets its own process group, so a launcher it leaves behind can be killed with it. When
/// the deadline passes, the whole group is killed and the call fails with `traj_timeout`. After a
/// normal exit the readers get a short grace before the group is killed too, because a grandchild
/// that inherited a pipe would otherwise keep the readers waiting forever.
pub fn run_traj_json(
    traj: &Path,
    args: &[String],
    env: &[(String, String)],
    timeout: Duration,
) -> Result<(Option<i32>, String, String), String> {
    let mut command = Command::new(traj);
    command
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .envs(env.iter().map(|(name, value)| (name, value)));
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }

    let mut child = command
        .spawn()
        .map_err(|error| format!("traj_failed: {error}"))?;
    #[cfg(unix)]
    let pgid = i32::try_from(child.id()).ok();
    #[cfg(not(unix))]
    let pgid: Option<i32> = None;

    let stdout = Output::default();
    let stderr = Output::default();
    let (done, finished) = mpsc::channel::<Stream>();
    let out_reader = child.stdout.take().expect("stdout is piped");
    let err_reader = child.stderr.take().expect("stderr is piped");
    {
        let sink = stdout.clone();
        let done = done.clone();
        thread::spawn(move || drain(out_reader, sink, done, Stream::Out));
    }
    {
        let sink = stderr.clone();
        thread::spawn(move || drain(err_reader, sink, done, Stream::Err));
    }

    let deadline = Instant::now() + timeout;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {}
            Err(error) => {
                stop(&mut child, pgid);
                return Err(format!("traj_failed: {error}"));
            }
        }
        if Instant::now() >= deadline {
            stop(&mut child, pgid);
            return Err("traj_timeout".to_owned());
        }
        thread::sleep(POLL);
    };

    // The process the Shell started has exited; a descendant may still hold a pipe open.
    let mut waiting = 2;
    loop {
        if waiting == 0 {
            break;
        }
        match finished.recv_timeout(DRAIN_GRACE) {
            Ok(_) => waiting -= 1,
            Err(RecvTimeoutError::Timeout) => {
                kill_group(pgid);
                // A reader that read bytes just before the kill still has to store them.
                while waiting > 0 {
                    match finished.recv_timeout(SETTLE) {
                        Ok(_) => waiting -= 1,
                        Err(_) => break,
                    }
                }
                break;
            }
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }

    Ok((status.code(), stdout.text(), stderr.text()))
}

/// Read a pipe to its end, storing each chunk as it arrives so a reader that never sees EOF still
/// leaves the bytes it did read behind.
fn drain(mut reader: impl Read, output: Output, done: mpsc::Sender<Stream>, stream: Stream) {
    let mut buffer = [0_u8; 8 * 1024];
    loop {
        match reader.read(&mut buffer) {
            Ok(0) | Err(_) => break,
            Ok(count) => output.push(&buffer[..count]),
        }
    }
    let _ = done.send(stream);
}

#[derive(Debug, Clone, Copy)]
enum Stream {
    Out,
    Err,
}

/// One stream's bytes, shared with the reader thread so the caller can report what arrived even
/// when the pipe is never closed.
#[derive(Debug, Clone, Default)]
struct Output(Arc<Mutex<Vec<u8>>>);

impl Output {
    fn push(&self, bytes: &[u8]) {
        let mut buffer = self.0.lock().unwrap_or_else(|error| error.into_inner());
        buffer.extend_from_slice(bytes);
    }

    fn text(&self) -> String {
        let buffer = self.0.lock().unwrap_or_else(|error| error.into_inner());
        String::from_utf8_lossy(&buffer).into_owned()
    }
}

#[cfg(unix)]
fn kill_group(pgid: Option<i32>) {
    if let Some(pgid) = pgid {
        // SAFETY: this call only sends a signal to the group the child created for itself.
        unsafe {
            libc::killpg(pgid, libc::SIGKILL);
        }
    }
}

#[cfg(not(unix))]
fn kill_group(_pgid: Option<i32>) {}

fn stop(child: &mut Child, pgid: Option<i32>) {
    #[cfg(unix)]
    kill_group(pgid);
    #[cfg(not(unix))]
    {
        let _ = pgid;
        let _ = child.kill();
    }
    let _ = child.wait();
}

fn text(value: &serde_json::Value, key: &str) -> Result<String, String> {
    value
        .get(key)
        .and_then(serde_json::Value::as_str)
        .filter(|field| !field.is_empty())
        .map(str::to_owned)
        .ok_or_else(|| "traj_failed".to_owned())
}

fn envelope(text: &str) -> Option<serde_json::Value> {
    serde_json::from_str::<serde_json::Value>(text.trim())
        .ok()
        .filter(|value| json_code(value).is_some())
}

fn json_code(value: &serde_json::Value) -> Option<&str> {
    value.get("error")?.get("code")?.as_str()
}

fn error_code(json: &Option<serde_json::Value>) -> Option<&str> {
    json.as_ref().and_then(json_code)
}

fn too_old_or(code: &str) -> String {
    if code == "unknown_command" {
        "traj_too_old".to_owned()
    } else {
        code.to_owned()
    }
}

fn too_old_or_failed(stdout: &str, stderr: &str) -> String {
    // A `traj` older than the feedback command prints its refusal without the JSON envelope.
    if stdout.contains("Unknown command") || stderr.contains("Unknown command") {
        "traj_too_old".to_owned()
    } else {
        "traj_failed".to_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_send_arguments_with_the_email_before_the_json_flag() {
        assert_eq!(
            feedback_args("The projection is wrong.", Some("nok@example.com")),
            [
                "feedback",
                "send",
                "--reply-email",
                "nok@example.com",
                "--json",
                "--",
                "The projection is wrong.",
            ]
        );
    }

    #[test]
    fn builds_send_arguments_without_a_reply_email() {
        assert_eq!(
            feedback_args("Please add a monthly report.", None),
            [
                "feedback",
                "send",
                "--json",
                "--",
                "Please add a monthly report.",
            ]
        );
    }

    #[test]
    fn keeps_a_message_that_starts_with_a_dash_after_the_terminator() {
        let args = feedback_args("-starts with a dash", None);
        assert_eq!(args.last().unwrap(), "-starts with a dash");
        assert_eq!(args[args.len() - 2], "--");
    }

    #[test]
    fn names_the_desktop_client_only_for_a_version_the_service_accepts() {
        assert_eq!(feedback_client("0.0.0"), Some("desktop/0.0.0".to_owned()));
        assert_eq!(
            feedback_client("1.2.3-beta.4+build"),
            Some("desktop/1.2.3-beta.4+build".to_owned())
        );
        assert_eq!(feedback_client(""), None);
        assert_eq!(feedback_client("0.0 0"), None);
        assert_eq!(feedback_client("1/2"), None);
        assert_eq!(feedback_client(&"9".repeat(33)), None);
    }

    #[test]
    fn reads_the_receipt_from_a_successful_send() {
        let printed = r#"{"app":"desktop","appVersion":"0.0.0","platform":"linux x64","lang":"en","message":"Hello","replyEmail":null,"id":"0000000000000000000001","kind":"feedback","sentOn":"2026-12-03","expiresOn":"2027-05-31"}
"#;
        assert_eq!(
            parse_feedback_result(Some(0), printed, "").unwrap(),
            FeedbackSent {
                id: "0000000000000000000001".to_owned(),
                expires_on: "2027-05-31".to_owned(),
            }
        );
    }

    #[test]
    fn a_notice_on_stderr_does_not_spoil_a_successful_send() {
        let printed = r#"{"id":"0000000000000000000001","expiresOn":"2027-05-31"}"#;
        let notice = "Emailed to the team and kept 180 days at most.\n";
        assert_eq!(
            parse_feedback_result(Some(0), printed, notice).unwrap(),
            FeedbackSent {
                id: "0000000000000000000001".to_owned(),
                expires_on: "2027-05-31".to_owned(),
            }
        );
    }

    #[test]
    fn reads_the_error_code_traj_printed_on_stderr() {
        let printed = r#"{"error":{"code":"intake_offline","exitCode":3,"message":"The intake service could not be reached.","hint":"Try again."}}"#;
        assert_eq!(
            parse_feedback_result(Some(3), "", printed).unwrap_err(),
            "intake_offline"
        );
        assert_eq!(
            parse_feedback_result(Some(1), printed, "").unwrap_err(),
            "intake_offline"
        );
    }

    #[test]
    fn an_error_without_a_code_is_traj_failed() {
        assert_eq!(
            parse_feedback_result(Some(1), "Traceback: boom", "").unwrap_err(),
            "traj_failed"
        );
        assert_eq!(
            parse_feedback_result(Some(0), "not json", "").unwrap_err(),
            "traj_failed"
        );
    }

    #[test]
    fn an_unknown_command_means_traj_is_too_old() {
        let printed = r#"{"error":{"code":"unknown_command","exitCode":2,"message":"Unknown command: feedback send"}}"#;
        assert_eq!(
            parse_feedback_result(Some(2), "", printed).unwrap_err(),
            "traj_too_old"
        );
        assert_eq!(
            parse_feedback_result(Some(2), printed, "").unwrap_err(),
            "traj_too_old"
        );
        assert_eq!(
            parse_feedback_result(Some(2), "", "Unknown command: feedback").unwrap_err(),
            "traj_too_old"
        );
    }

    #[test]
    fn refuses_a_receipt_that_is_not_the_documented_shape() {
        let bad_id = r#"{"id":"short","expiresOn":"2027-05-31"}"#;
        assert_eq!(
            parse_feedback_result(Some(0), bad_id, "").unwrap_err(),
            "traj_failed"
        );
        let bad_date = r#"{"id":"0000000000000000000001","expiresOn":"2027-02-30"}"#;
        assert_eq!(
            parse_feedback_result(Some(0), bad_date, "").unwrap_err(),
            "traj_failed"
        );
    }

    #[test]
    fn reads_the_identity_line_the_preview_prints() {
        let printed = r#"{"app":"desktop","appVersion":"0.1.0","platform":"linux x64","lang":"en","message":".","replyEmail":null}"#;
        assert_eq!(
            parse_feedback_preview(printed).unwrap(),
            FeedbackPreview {
                app: "desktop".to_owned(),
                app_version: "0.1.0".to_owned(),
                platform: Some("linux x64".to_owned()),
                lang: "en".to_owned(),
            }
        );
    }

    #[test]
    fn a_preview_with_no_platform_still_names_the_app() {
        let printed = r#"{"app":"desktop","appVersion":"0.1.0","platform":null,"lang":"en"}"#;
        let preview = parse_feedback_preview(printed).unwrap();
        assert_eq!(preview.platform, None);
        assert_eq!(preview.app, "desktop");
    }

    #[test]
    fn refuses_a_preview_that_is_not_the_documented_shape() {
        assert_eq!(
            parse_feedback_preview("not json").unwrap_err(),
            "traj_failed"
        );
        assert_eq!(
            parse_feedback_preview(r#"{"app":"desktop"}"#).unwrap_err(),
            "traj_failed"
        );
        assert_eq!(
            parse_feedback_preview(r#"{"app":"","appVersion":"0.1.0","lang":"en"}"#).unwrap_err(),
            "traj_failed"
        );
    }
}
