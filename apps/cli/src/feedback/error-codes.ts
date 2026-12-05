/**
 * The codes the feedback commands raise (cli ADR-0093), kept beside the module that raises them
 * so the one registry table stays inside its file-size budget.
 */
export const feedbackErrorCodes = {
	feedback_empty: { exit: 2, message: "The feedback is empty." },
	feedback_too_long: { exit: 2, message: "The feedback is longer than the service accepts." },
	feedback_bad_email: { exit: 2, message: "The reply email is not a plain email address." },
	feedback_control_chars: { exit: 2, message: "The feedback holds a control character." },
	intake_client_invalid: {
		exit: 3,
		message: "TRAJ_INTAKE_CLIENT is not an app name and version.",
	},
	intake_url_invalid: { exit: 3, message: "TRAJ_INTAKE_URL is not a URL this CLI accepts." },
	intake_offline: { exit: 3, message: "The intake service could not be reached." },
	intake_rate_limited: { exit: 3, message: "The intake service is rate limiting feedback." },
	intake_busy: { exit: 3, message: "The intake service is not taking feedback right now." },
	intake_rejected: { exit: 3, message: "The intake service rejected the feedback." },
	intake_failed: { exit: 1, message: "The intake service failed to answer." },
	receipt_not_found: { exit: 4, message: "No saved feedback receipt has this id." },
	receipt_unsaved: {
		exit: 1,
		message: "The feedback was sent, but its receipt could not be saved.",
	},
	receipts_corrupt: {
		exit: 1,
		message: "The saved feedback receipts are not a file this CLI wrote.",
	},
} as const
