import { z } from "zod"
import { type WrittenTransactionBody, writtenTransactionBody } from "../../tx/view"
import { type AccountRef, accountRef } from "../view"

/** What a row did: a created account, or one the document found already true. */
export type AddStatus = "created" | "exists"

/** What the row's optional value did: written, already the Balance, or ignored on an existing row. */
export type AddValueStatus = "added" | "unchanged" | "skipped"

export type AddValueRow = {
	status: AddValueStatus
	/** The difference the valuation wrote, in the account's currency; "0.00" when it wrote none. */
	amount: string
	/** The Valuation Transaction, with a null id under --dry-run; null when none was written. */
	transaction: WrittenTransactionBody | null
}

export type AddAccountRow = {
	index: number
	name: string
	/** The account's id, or null when this run minted it under --dry-run. */
	id: string | null
	status: AddStatus
	/** Null when the row stated no value; `skipped` when the account already existed. */
	value: AddValueRow | null
}

/** The one success shape of `account add --file`; a refused document is an error envelope. */
export type AccountsResult = {
	dryRun: boolean
	file: string
	/** The date every value was stated for, or null when the document stated none. */
	date: string | null
	/** The account every value was posted against, or null when the document stated none. */
	against: AccountRef | null
	accounts: AddAccountRow[]
	counts: { created: number; exists: number }
}

const valueRow: z.ZodType<AddValueRow> = z.strictObject({
	status: z
		.enum(["added", "unchanged", "skipped"])
		.describe(
			"added when the valuation wrote a Transaction; unchanged when the new account's Balance already was the value; skipped when the account existed and its value was ignored.",
		),
	amount: z.string().describe("The difference the valuation wrote as a decimal, or 0.00."),
	transaction: writtenTransactionBody
		.nullable()
		.describe("The Valuation Transaction, or null when nothing was written."),
})

const accountRow: z.ZodType<AddAccountRow> = z.strictObject({
	index: z.number().int().describe("The row's zero-based position in the document."),
	name: z.string().describe("The account's exact name as stated."),
	id: z.string().nullable().describe("The account's id; null when --dry-run minted it."),
	status: z
		.enum(["created", "exists"])
		.describe("created when this run added the account; exists when it was already true."),
	value: valueRow.nullable().describe("What the row's optional value did, if it stated one."),
})

export const accountsResult: z.ZodType<AccountsResult> = z.strictObject({
	dryRun: z.boolean().describe("True when every write was rolled back."),
	file: z.string().describe("The document path as given, or - for stdin."),
	date: z.string().nullable().describe("The date every value was stated for, or null."),
	against: accountRef
		.nullable()
		.describe("The account every difference was posted against, or null."),
	accounts: z.array(accountRow).describe("One row per account in the document, in listed order."),
	counts: z.strictObject({
		created: z.number().int().describe("Rows whose account this run created."),
		exists: z.number().int().describe("Rows whose account was already true."),
	}),
})
