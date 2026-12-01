/**
 * Whether an error is the CLI's own words, which alone the page marks as `data-cli`. The loopback server's own
 * answers are the page's words: the request guards ([guard.ts](guard.ts)), a taken name (`serve-apply.ts`), a
 * body it cannot read (`serve-edit-answer.ts`), an Account it does not hold (`serve-record-values.ts`), a CLI
 * it cannot start (`run-traj.ts`), a holder swap (`tax-swap.ts`), and a write that landed while the Snapshot
 * read that answers it failed. So are the Dashboard's own Reads (`contract_mismatch`, `unparsed_error`), its
 * parameters' codes and a preview it cannot send (`unreachable`). A guided plan answers `contract_mismatch` too,
 * when the CLI's template is not the document it expects (web ADR 0031).
 */
import type { ErrorBody } from "../contract"
import { CONTRACT_MISMATCH } from "../snapshot/decode-read"

/**
 * The code the server answers when a write landed but the Snapshot read that answers it failed. Distinct from
 * the read's own error, because the ledger did change: the plan the page shows is the one that is out of date.
 */
export const WRITTEN_REREAD_FAILED = "written_reread_failed"

/** The sentence the server and the page say for a write that landed but could not be read again. */
export const WRITTEN_REREAD_FAILED_MESSAGE =
	"Your change was saved, but the page could not show it. Reload to see it."

/** The error a write that landed answers when the Snapshot read after it failed: never the read's own error. */
export function writtenRereadFailed(): ErrorBody {
	return {
		code: WRITTEN_REREAD_FAILED,
		exitCode: 1,
		message: WRITTEN_REREAD_FAILED_MESSAGE,
	}
}

/** The error codes the Dashboard's own server or client answers with, never the CLI. */
export const SERVER_CODES: ReadonlySet<string> = new Set([
	"method_not_allowed",
	"bad_host",
	"bad_origin",
	"bad_token",
	"unsupported_media_type",
	"not_ready",
	"edit_running",
	"invalid_edit",
	"invalid_what_if",
	"invalid_reread",
	WRITTEN_REREAD_FAILED,
	// The server's no-ledger refusal and create-ledger's refusal once one exists (web ADR 0050). The CLI's
	// `ledger_missing` in reads.accounts is its own code and stays out of this set.
	"no_ledger",
	"ledger_exists",
	"no_accounts",
	"unknown_account",
	// The record-actuals Edit's checks before traj runs (web ADR 0041).
	"bad_against",
	"wrong_side",
	"currency_mismatch",
	"bad_date",
	"tax_claims_recorded_elsewhere",
	"traj_unavailable",
	"port_unavailable",
	"unreachable",
	"no_chance",
	"unknown_plan",
	"no_chance_read",
	"chance_changed",
	"invalid_path_index",
	"path_of_another_run",
	// A Reporting-year breakdown read, as a new key of POST /reread (web ADR 0036, §3).
	"no_projection_read",
	"breakdown_params_changed",
	"invalid_breakdown_year",
	"breakdown_of_another_plan",
	// The on-demand P&L month read, as a new key of POST /reread (web ADR 0033).
	"pnl_month_params_changed",
	"invalid_pnl_month",
	"unparsed_error",
	CONTRACT_MISMATCH,
	"as_of_required",
	"invalid_as_of",
	"horizon_required",
	"invalid_horizon",
	"horizon_before_as_of",
	"compare_needs_two_names",
	"invalid_birth_date",
	"age_needs_birth_date",
	"invalid_age",
	"invalid_allowances",
	"chance_needs_paths_and_seed",
	"invalid_return_model",
	"invalid_paths",
	"invalid_seed",
	// A guided plan's own refusals: the template no longer lines up, no row is kept, or its household was refused and the plan would not go (web ADR 0031).
	"guided_ledger_changed",
	"guided_no_flow",
	"guided_plan_half_saved",
	// The setup's own refusals: the CLI's as-of template is not the document the contract states, and the ledger's
	// main plan is not the setup's (design E).
	"setup_template_mismatch",
	"setup_not_setup_plan",
])

/**
 * Plain words for the loopback server's `record-actuals` refusals (web ADR 0041). The page says these, not the
 * codes. Null for any other code: the page says only that nothing was saved.
 */
export function actualsFailureWords(code: string): string | null {
	switch (code) {
		case "no_accounts":
			return "The Dashboard has no chart of accounts to check this month against."
		case "unknown_account":
			return "An account in this month is no longer in the ledger."
		case "bad_against":
			return "Choose a current asset account to post against."
		case "wrong_side":
			return "An entry does not match its account's type."
		case "currency_mismatch":
			return "An entry uses a different currency from the account you post against."
		case "bad_date":
			return "Choose a day in the month shown."
		default:
			return null
	}
}

/**
 * Whether an error is the CLI's own, so a page may mark it as the CLI's text. Null is no error.
 * `scenario_name_taken` is both: the CLI names its `path` as `name`, and the server's own refusal of a
 * guided plan (`serve-guided.ts`) names none.
 */
export function isCliError(error: Pick<ErrorBody, "code" | "path"> | null): boolean {
	if (error === null) return false
	if (error.code === "scenario_name_taken") return error.path === "name"
	return !SERVER_CODES.has(error.code)
}
