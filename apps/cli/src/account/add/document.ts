import type { AccountType } from "@trajectonomics/core/ledger"
import { z } from "zod"
import { ACCOUNT_TYPE_VALUES } from "../view"

/** One row of `traj account add --file`, beside the document's date and against account. */
export type AddAccountEntry = {
	name: string
	type: AccountType
	currency: string
	parent?: string | undefined
	value?: string | undefined
}

export type AccountAddDocument = {
	date?: string | undefined
	against?: string | undefined
	accounts: AddAccountEntry[]
}

/** The most accounts one document may create; a larger chart is added in parts. */
export const MAX_ACCOUNTS = 5000

const entry: z.ZodType<AddAccountEntry> = z.strictObject({
	name: z
		.string()
		.min(1)
		.describe("The account's name; exact, case-sensitive and not shaped like a UUID."),
	type: z.enum(ACCOUNT_TYPE_VALUES).describe("asset, liability, equity, income or expense."),
	currency: z.string().describe("ISO 4217 currency; v1 supports THB only."),
	parent: z
		.string()
		.optional()
		.describe("The parent account's name or id; it may be named by an earlier row."),
	value: z
		.string()
		.optional()
		.describe(
			"What the account is worth on `date`: an asset's value, or what a liability still owes as a positive amount.",
		),
})

/**
 * The JSON document `traj account add --file` reads (ADR-0020). Rows are applied in listed order,
 * so a later row's parent and the top-level against may name an account an earlier row created.
 * `date` and `against` are required when any row states a value; the command says which is missing.
 */
export const accountAddDocument: z.ZodType<AccountAddDocument> = z.strictObject({
	date: z
		.string()
		.optional()
		.describe("The YYYY-MM-DD date every value is stated for; no clock is read."),
	against: z
		.string()
		.min(1)
		.optional()
		.describe(
			"The income or equity Leaf Account, in the same currency, that takes each difference; it may be named by a row.",
		),
	accounts: z
		.array(entry)
		.min(1)
		.max(MAX_ACCOUNTS)
		.describe("The accounts to create, in the order they are resolved against one another."),
})

/** The document `--template` prints: complete, so applying it unchanged writes a small chart. */
const TEMPLATE: AccountAddDocument = {
	date: "2026-11-30",
	against: "Opening balances",
	accounts: [
		{ name: "Opening balances", type: "equity", currency: "THB" },
		{ name: "Bank savings", type: "asset", currency: "THB", value: "250000.00" },
		{ name: "Credit card", type: "liability", currency: "THB", value: "12000.00" },
	],
}

export const accountAddTemplate: string = JSON.stringify(TEMPLATE, null, 2)

export const TEMPLATE_DESCRIPTION =
	"Print a document to start from, with Opening balances (equity) as against; opens no data directory."
