import { type AppError, fail, isAppError } from "../errors"
import { PROGRAM_NAME } from "../program-name"
import type { AccountRow } from "./types"

/** The one refusal for an account reference that names no account; `account/errors` re-exports it. */
export function accountNotFound(account: string): AppError {
	return fail("not_found", {
		message: `No account matches "${account}".`,
		details: { resource: "account" },
		hint: `Run "${PROGRAM_NAME} account list" to see the chart.`,
	})
}

/** The parent a document row names, resolved where the write can see earlier inserts. */
export function resolveParent(
	parent: string | undefined,
	lookup: (ref: string) => AccountRow | null | AppError,
): string | undefined | AppError {
	if (parent === undefined) return undefined
	const row = lookup(parent)
	if (isAppError(row)) return row
	return row === null ? accountNotFound(parent) : row.id
}
