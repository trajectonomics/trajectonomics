import { type AppError, fail, isAppError } from "../errors"
import type { AccountRow } from "./types"

/** The parent a document row names, resolved where the write can see earlier inserts. */
export function resolveParent(
	parent: string | undefined,
	lookup: (ref: string) => AccountRow | null | AppError,
): string | undefined | AppError {
	if (parent === undefined) return undefined
	const row = lookup(parent)
	if (isAppError(row)) return row
	return row === null
		? fail("not_found", {
				message: `No account matches "${parent}".`,
				details: { resource: "account" },
				hint: 'Run "traj account list" to see the chart.',
			})
		: row.id
}
