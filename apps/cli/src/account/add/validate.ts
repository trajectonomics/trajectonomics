import { z } from "zod"
import { type AppError, fail, isAppError } from "../../errors"
import type { AccountRow } from "../../store"
import { notFound } from "../errors"
import { invalidName, UUID_SHAPED } from "../name"
import { ACCOUNT_TYPE_VALUES } from "../view"

export const accountType: z.ZodType<(typeof ACCOUNT_TYPE_VALUES)[number]> =
	z.enum(ACCOUNT_TYPE_VALUES)

export type ParentId = { parentId?: string }

/** The account a row names as its parent, by id or exact name; the flag and document forms share this. */
export function parentOf(
	lookup: (ref: string) => AccountRow | null | AppError,
	parent: string | undefined,
): ParentId | AppError {
	if (parent === undefined) return {}
	const row = lookup(parent)
	if (isAppError(row)) return row
	return row === null ? notFound(parent) : { parentId: row.id }
}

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
