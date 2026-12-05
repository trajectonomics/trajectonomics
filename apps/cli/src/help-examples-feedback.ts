import type { Setup } from "./help-examples-setup"

/**
 * Each feedback leaf starts without a ledger; `list` and `delete` save one receipt first, which
 * the help-example intake stub issues with the same first id every time.
 */
export const FEEDBACK_SETUPS: Record<string, Setup> = {
	"feedback list": {
		ledger: "none",
		steps: [["feedback", "send", "A receipt the list example reads."]],
	},
	"feedback delete": {
		ledger: "none",
		steps: [["feedback", "send", "A receipt the delete example removes."]],
	},
}
