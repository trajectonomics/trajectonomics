//! What the loading page shows when a start fails, as data: one next step for the person, the
//! exact failure behind Details, and an install link where installing or updating is the step.
//!
//! The Shell owns the window; this module only maps the error it already has, so every sentence
//! below is testable without one. The next step is one sentence (DESIGN_PRINCIPLES rung 4); the
//! raw failure, stderr tail included, is the detail one tap away (rung 5).

use crate::locate::LocateError;
use crate::process::StartError;

/// Where a person installs or updates OpenRetire.
pub const INSTALL_URL: &str = "https://trajectonomics.com/docs";

/// One failed start, as the loading page renders it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartPageError {
    /// The one sentence that says what to do next. Never carries the raw failure.
    pub next_step: String,
    /// The exact failure, shown only inside Details. `None` when there is nothing exact to add.
    pub detail: Option<String>,
    /// The install or update link's address, when that is the next step.
    pub link_url: Option<String>,
    /// What the link does, in the person's words.
    pub link_label: Option<String>,
}

impl StartPageError {
    fn new(next_step: &str, detail: Option<String>) -> Self {
        Self {
            next_step: next_step.to_owned(),
            detail,
            link_url: None,
            link_label: None,
        }
    }

    fn with_link(next_step: &str, detail: Option<String>, link_label: &str) -> Self {
        Self {
            next_step: next_step.to_owned(),
            detail,
            link_url: Some(INSTALL_URL.to_owned()),
            link_label: Some(link_label.to_owned()),
        }
    }
}

/// The loading page for a failed search for `openretire`.
pub fn locate_error(error: &LocateError) -> StartPageError {
    match error {
        LocateError::NotFound => StartPageError::with_link(
            "OpenRetire could not find the openretire command on this machine.",
            Some(error.to_string()),
            "Install OpenRetire",
        ),
        LocateError::OverrideNotExecutable(_) => StartPageError::new(
            "Check TRAJ_DESKTOP_TRAJ points at an executable openretire, then try again.",
            Some(error.to_string()),
        ),
    }
}

/// The loading page for a failed start of `openretire`.
///
/// Known codes in the stderr tail earn their own next step; anything else is the generic
/// try-again step, with the whole failure, exit code and stderr tail, behind Details.
pub fn start_error(error: &StartError) -> StartPageError {
    let detail = Some(error.to_string());
    match error {
        StartError::Spawn(_) => {
            StartPageError::new("OpenRetire could not start its helper — try again.", detail)
        }
        StartError::Exited { stderr, .. } if stderr.contains("ledger_missing") => {
            StartPageError::new(
                "Create your ledger with `openretire init`, then try again.",
                detail,
            )
        }
        StartError::Exited { stderr, .. } if stderr.contains("database_busy") => {
            StartPageError::new(
                "Close the other OpenRetire using your ledger, then try again.",
                detail,
            )
        }
        StartError::Exited { stderr, .. } if stderr.contains("database_too_new") => {
            StartPageError::with_link(
                "Update OpenRetire, which is older than your ledger, then try again.",
                detail,
                "Update OpenRetire",
            )
        }
        StartError::Exited { stderr, .. }
            if stderr.contains("unknown_flag") || stderr.contains("unknown_command") =>
        {
            StartPageError::with_link(
                "Update OpenRetire, then try again.",
                detail,
                "Update OpenRetire",
            )
        }
        StartError::Exited { .. } => StartPageError::new(
            "OpenRetire stopped before your Dashboard opened — try again.",
            detail,
        ),
        StartError::Timeout { .. } => {
            StartPageError::new("OpenRetire took too long to start — try again.", detail)
        }
        StartError::Stopped => {
            StartPageError::new("OpenRetire was stopped before your Dashboard opened.", None)
        }
    }
}

/// The loading page for a Shell failure that is neither a locate nor a start error:
/// its message is the detail, and trying again is the step.
pub fn message_error(message: &str) -> StartPageError {
    StartPageError::new(
        "OpenRetire could not open your Dashboard — try again.",
        Some(message.to_owned()),
    )
}

#[cfg(test)]
mod tests {
    use std::io;

    use super::*;

    fn cases() -> Vec<StartPageError> {
        vec![
            locate_error(&LocateError::NotFound),
            locate_error(&LocateError::OverrideNotExecutable(
                "/opt/openretire".into(),
            )),
            start_error(&StartError::Spawn(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "permission denied",
            ))),
            start_error(&StartError::Exited {
                code: Some(4),
                stderr: "ledger_missing: no ledger here\n".to_owned(),
            }),
            start_error(&StartError::Exited {
                code: Some(5),
                stderr: "database_busy: another writer holds it\n".to_owned(),
            }),
            start_error(&StartError::Exited {
                code: Some(5),
                stderr: "database_too_new: written by a newer openretire\n".to_owned(),
            }),
            start_error(&StartError::Exited {
                code: Some(2),
                stderr: "unknown_flag: Unknown flag: --horizon\n".to_owned(),
            }),
            start_error(&StartError::Exited {
                code: Some(1),
                stderr: "boom-sentinel\n".to_owned(),
            }),
            start_error(&StartError::Timeout {
                stderr: "still starting\n".to_owned(),
            }),
            start_error(&StartError::Stopped),
            message_error("Could not open the Dashboard: refused"),
        ]
    }

    #[test]
    fn every_next_step_is_one_short_sentence() {
        for case in cases() {
            let step = &case.next_step;
            assert!(step.ends_with('.'), "{step:?} must end with a period");
            assert!(
                !step[..step.len() - 1].contains('.'),
                "{step:?} is one sentence"
            );
            assert!(!step.contains('\n'), "{step:?} is one line");
            let words = step.split_whitespace().count();
            assert!(
                words <= 16,
                "{step:?} is {words} words, over the ~15-word rung"
            );
            assert!(
                !step.contains("https://"),
                "{step:?} leaves the URL to the link"
            );
        }
    }

    #[test]
    fn a_missing_command_links_to_the_install_docs() {
        let page = locate_error(&LocateError::NotFound);
        assert_eq!(page.link_url.as_deref(), Some(INSTALL_URL));
        assert_eq!(page.link_label.as_deref(), Some("Install OpenRetire"));
        assert!(page.next_step.contains("could not find"));
        assert_eq!(
            page.detail.as_deref(),
            Some("No openretire command was found.")
        );
    }

    #[test]
    fn a_bad_override_keeps_its_path_in_the_detail_only() {
        let page = locate_error(&LocateError::OverrideNotExecutable(
            "/opt/openretire".into(),
        ));
        assert!(page.next_step.contains("TRAJ_DESKTOP_TRAJ"));
        assert!(page.link_url.is_none());
        assert!(page.detail.unwrap().contains("/opt/openretire"));
    }

    #[test]
    fn a_missing_ledger_names_the_init_step_without_the_raw_code() {
        let page = start_error(&StartError::Exited {
            code: Some(4),
            stderr: "error: ledger_missing: The data directory holds no ledger.\n".to_owned(),
        });
        assert!(
            page.next_step.contains("`openretire init`"),
            "{}",
            page.next_step
        );
        assert!(!page.next_step.contains("ledger_missing"));
        assert!(page.detail.unwrap().contains("ledger_missing"));
    }

    #[test]
    fn a_busy_ledger_names_closing_the_other_openretire() {
        let page = start_error(&StartError::Exited {
            code: Some(5),
            stderr: "database_busy: another writer holds it\n".to_owned(),
        });
        assert!(page.next_step.contains("Close the other OpenRetire"));
        assert!(!page.next_step.contains("database_busy"));
        assert!(page.detail.unwrap().contains("database_busy"));
    }

    #[test]
    fn a_too_new_ledger_and_an_unknown_flag_link_to_the_update_docs() {
        for stderr in [
            "database_too_new: written by a newer openretire\n",
            "unknown_flag: Unknown flag: --horizon\n",
            "unknown_command: dashboard\n",
        ] {
            let page = start_error(&StartError::Exited {
                code: Some(2),
                stderr: stderr.to_owned(),
            });
            assert!(page.next_step.contains("Update OpenRetire"), "{stderr}");
            assert_eq!(page.link_url.as_deref(), Some(INSTALL_URL), "{stderr}");
            assert_eq!(
                page.link_label.as_deref(),
                Some("Update OpenRetire"),
                "{stderr}"
            );
            assert!(page.detail.unwrap().contains(stderr.trim()), "{stderr}");
        }
    }

    #[test]
    fn an_unknown_exit_keeps_its_stderr_out_of_the_next_step() {
        let page = start_error(&StartError::Exited {
            code: Some(1),
            stderr: "boom-sentinel\nsecond line\n".to_owned(),
        });
        assert!(!page.next_step.contains("boom-sentinel"));
        let detail = page.detail.unwrap();
        assert!(detail.contains("exit code 1"), "{detail}");
        assert!(detail.contains("boom-sentinel"), "{detail}");
    }

    #[test]
    fn a_timeout_keeps_its_stderr_in_the_detail() {
        let page = start_error(&StartError::Timeout {
            stderr: "still starting\n".to_owned(),
        });
        assert!(page.next_step.contains("took too long"));
        assert!(page.detail.unwrap().contains("still starting"));
    }

    #[test]
    fn a_spawn_failure_keeps_the_io_error_in_the_detail() {
        let page = start_error(&StartError::Spawn(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "permission denied",
        )));
        assert!(page.next_step.contains("could not start"));
        assert!(page.detail.unwrap().contains("permission denied"));
    }

    #[test]
    fn a_stopped_start_has_no_detail_to_show() {
        let page = start_error(&StartError::Stopped);
        assert_eq!(page.detail, None);
        assert!(page.link_url.is_none());
    }

    #[test]
    fn a_shell_message_becomes_the_detail() {
        let page = message_error("Could not open the Dashboard: refused");
        assert_eq!(
            page.detail.as_deref(),
            Some("Could not open the Dashboard: refused")
        );
        assert!(page.next_step.contains("try again"));
    }
}
