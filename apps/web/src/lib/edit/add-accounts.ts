/**
 * The `add-accounts` Edit: one screen of accounts, each with an optional first value, sent as one
 * `traj account add --file -` document ([cli ADR 0088](../../../../cli/docs/adr/0088-account-add-takes-a-document-of-accounts-each-with-an-optional-first-value.md)).
 * The page strips commas before it sends; a comma left in a value is refused here, not in the ledger.
 */
import { z } from "zod"
import { isValidDate } from "../snapshot/dates"

/** The five account types `traj account add` takes, in the schema's own order. */
export const ACCOUNT_TYPES = ["asset", "liability", "equity", "income", "expense"] as const

/** The most rows one Edit may carry. The CLI takes 5,000; a screen takes a handful. */
export const ADD_ACCOUNTS_MAX_ROWS = 50

/** A plain decimal, with no thousands separator: what `traj` reads and the page sends. */
const plainDecimal = z.string().regex(/^-?\d+(?:\.\d+)?$/)

/** A date as `traj` takes it, one that exists on the calendar. */
const statedDate = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine(isValidDate, { message: "not a date" })

/** One account, with the first value it states if any. Strict: no field the CLI cannot read. */
const account = z.strictObject({
	name: z.string().min(1),
	type: z.enum(ACCOUNT_TYPES),
	currency: z.literal("THB"),
	parent: z.string().min(1).optional(),
	value: plainDecimal.optional(),
})

/** The Edit: `date` is required exactly when a row states a value. Strict, and bounded. */
export const addAccountsSchema = z
	.strictObject({
		kind: z.literal("add-accounts"),
		date: statedDate.optional(),
		accounts: z.array(account).min(1).max(ADD_ACCOUNTS_MAX_ROWS),
	})
	.refine(
		(edit) => edit.date !== undefined || edit.accounts.every((row) => row.value === undefined),
		{ message: "a value needs a date" },
	)

export type AddAccountsEdit = z.infer<typeof addAccountsSchema>

/**
 * The document `traj account add --file -` reads. A value needs a date and an equity to post against,
 * so an equity Opening balances is prepended unless a row already states exactly that account (a row of
 * that name with another type is left to the CLI, which refuses the repeated name at that row). With no values the document is only
 * the rows, in the order the page sent them.
 */
export function accountDocument(edit: AddAccountsEdit): Record<string, unknown> {
	const { accounts } = edit
	if (accounts.every((row) => row.value === undefined)) return { accounts }
	const rows = accounts.some((row) => row.name === "Opening balances" && row.type === "equity")
		? accounts
		: [{ name: "Opening balances", type: "equity", currency: "THB" }, ...accounts]
	return { date: edit.date, against: "Opening balances", accounts: rows }
}
