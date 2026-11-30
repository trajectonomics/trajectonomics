import { z } from "zod"
import { type AppError, fail } from "../../errors"
import type { AccountRow } from "../../store"
import { invalidName, UUID_SHAPED } from "../name"
import { ACCOUNT_TYPE_VALUES } from "../view"
import type { AccountAddDocument } from "./document"
import { rowPath } from "./shared"

export const accountType: z.ZodType<(typeof ACCOUNT_TYPE_VALUES)[number]> =
	z.enum(ACCOUNT_TYPE_VALUES)

/** The refusal one row's name already belongs to another account, at the caller's own path. */
export function taken(account: AccountRow, path = "name"): AppError {
	return fail("account_name_taken", {
		path,
		message: `An account named "${account.name}" already exists.`,
		details: { accountId: account.id },
	})
}

/** A name shaped like an id would make the account unreachable by the word that named it. */
export function checkName(name: string): AppError | undefined {
	return UUID_SHAPED.test(name) ? invalidName() : undefined
}

/** Two rows of one document may not share a name; the ledger's idempotency rule is not this one. */
export function repeatedName(document: AccountAddDocument): AppError | undefined {
	const seen = new Map<string, number>()
	for (const [index, row] of document.accounts.entries()) {
		const first = seen.get(row.name)
		if (first === undefined) {
			seen.set(row.name, index)
			continue
		}
		const path = rowPath(index, "name")
		return fail("invalid_input", {
			path,
			message: `${path}: "${row.name}" already named by entry ${first}`,
			hint: "State each account name once in a document.",
		})
	}
	return undefined
}
