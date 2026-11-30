/**
 * What a refused add or ledger shows: the CLI's words when the CLI refused, the page's words when the server or
 * the browser did. The field a refusal marks comes from the built document's index ([web ADR 0052](../../../docs/adr/0052-the-dashboard-adds-and-closes-accounts.md)).
 */
import type { ErrorBody } from "../../contract"
import { isCliError } from "../../edit/failure"

/** The row Opening balances is prepended as: `document.accounts.0` (web ADR 0052). */
export const ADDED_ROW = 1

/** One refusal as a form shows it. */
export interface Refusal {
	readonly field: "name" | "value" | null
	readonly message: string
	readonly hint: string | null
	readonly fromCli: boolean
}

const ADDED_FIELD = new RegExp(`^document\\.accounts\\.${ADDED_ROW}\\.(name|value)$`)

/** The field an added row's path names, or null for any other path. */
function fieldOf(path: string | undefined): "name" | "value" | null {
	const match = path === undefined ? null : ADDED_FIELD.exec(path)
	return match === null ? null : (match[1] as "name" | "value")
}

/** The refusal of an add, which names the row it could not write. */
export function addRefusal(failure: ErrorBody | null, fallback: string | null): Refusal {
	return refusalOf(failure, fallback, true)
}

/** The refusal of a create-ledger, which names no field of a form. */
export function ledgerRefusal(failure: ErrorBody | null, fallback: string | null): Refusal {
	return { ...refusalOf(failure, fallback, false), field: null }
}

/** The one refusal rule: busy is the page's sentence, a failure keeps the CLI's words and hint. */
function refusalOf(
	failure: ErrorBody | null,
	fallback: string | null,
	withField: boolean,
): Refusal {
	if (failure === null) {
		return {
			field: null,
			message: fallback ?? "Nothing was saved. Try again.",
			hint: null,
			fromCli: false,
		}
	}
	if (failure.code === "database_busy") {
		return {
			field: null,
			message: "Busy with another change — try again.",
			hint: null,
			fromCli: false,
		}
	}
	return {
		field: withField ? fieldOf(failure.path) : null,
		message: failure.message,
		hint: failure.hint ?? null,
		fromCli: isCliError(failure),
	}
}
