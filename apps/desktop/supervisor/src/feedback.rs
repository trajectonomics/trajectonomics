//! The arguments, client identity and receipt parsing for `traj feedback send`.
//!
//! The Shell owns the window and the clock; this module only builds the argument vector and reads
//! what `traj` printed back, so every rule below is testable without a process.

use crate::date::Ymd;

/// What a successful `traj feedback send --json` reports, as the window shows it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FeedbackSent {
    /// The receipt id the intake service issued.
    pub id: String,
    /// The last day the service keeps the feedback, `YYYY-MM-DD`.
    pub expires_on: String,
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
/// `stdout` is the process's standard output with its standard error appended, because `traj`
/// prints the error JSON on stderr. A success needs the receipt's 22-character `id` and a real
/// `expiresOn` date; a failure is the error's `code`, `traj_too_old` for a `traj` that does not
/// know the command yet, and `traj_failed` when neither can be read.
pub fn parse_feedback_result(exit_code: Option<i32>, stdout: &str) -> Result<FeedbackSent, String> {
    let text = stdout.trim();
    let json: Option<serde_json::Value> = serde_json::from_str(text).ok();

    if let Some(code) = error_code(&json)
        && code == "unknown_command"
    {
        return Err("traj_too_old".to_owned());
    }

    if exit_code == Some(0) {
        let value = json.ok_or_else(|| "traj_failed".to_owned())?;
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

    if let Some(code) = error_code(&json) {
        return Err(code.to_owned());
    }
    // A `traj` older than the feedback command prints its refusal without the JSON envelope.
    if text.contains("Unknown command") {
        return Err("traj_too_old".to_owned());
    }
    Err("traj_failed".to_owned())
}

fn error_code(json: &Option<serde_json::Value>) -> Option<&str> {
    json.as_ref()?.get("error")?.get("code")?.as_str()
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
            parse_feedback_result(Some(0), printed).unwrap(),
            FeedbackSent {
                id: "0000000000000000000001".to_owned(),
                expires_on: "2027-05-31".to_owned(),
            }
        );
    }

    #[test]
    fn reads_the_error_code_traj_printed() {
        let printed = r#"{"error":{"code":"intake_offline","exitCode":3,"message":"The intake service could not be reached.","hint":"Try again."}}"#;
        assert_eq!(
            parse_feedback_result(Some(3), printed).unwrap_err(),
            "intake_offline"
        );
    }

    #[test]
    fn an_error_without_a_code_is_traj_failed() {
        assert_eq!(
            parse_feedback_result(Some(1), "Traceback: boom").unwrap_err(),
            "traj_failed"
        );
        assert_eq!(
            parse_feedback_result(Some(0), "not json").unwrap_err(),
            "traj_failed"
        );
    }

    #[test]
    fn an_unknown_command_means_traj_is_too_old() {
        let printed = r#"{"error":{"code":"unknown_command","exitCode":2,"message":"Unknown command: feedback send"}}"#;
        assert_eq!(
            parse_feedback_result(Some(2), printed).unwrap_err(),
            "traj_too_old"
        );
        assert_eq!(
            parse_feedback_result(Some(2), "Unknown command: feedback").unwrap_err(),
            "traj_too_old"
        );
    }

    #[test]
    fn refuses_a_receipt_that_is_not_the_documented_shape() {
        let bad_id = r#"{"id":"short","expiresOn":"2027-05-31"}"#;
        assert_eq!(
            parse_feedback_result(Some(0), bad_id).unwrap_err(),
            "traj_failed"
        );
        let bad_date = r#"{"id":"0000000000000000000001","expiresOn":"2027-02-30"}"#;
        assert_eq!(
            parse_feedback_result(Some(0), bad_date).unwrap_err(),
            "traj_failed"
        );
    }
}
