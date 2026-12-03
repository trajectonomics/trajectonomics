import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { LEDGER_READ_CODES } from "../../store"
import { buildTransaction } from "../../tx/build"
import { transactionDocument } from "../../tx/document"
import { viewTransaction, writtenTransaction } from "../../tx/view"
import { withStore } from "../../with-store"

export const add: Leaf = defineCommand({
	name: "add",
	summary: "Record a transaction",
	positionals: [],
	input: z.strictObject({
		from: z.string().min(1).describe("The source account's exact name or id."),
		to: z.string().min(1).describe("The destination account's exact name or id."),
		amount: z.string().describe("A magnitude in the accounts' currency, as a decimal string."),
		date: z
			.string()
			.describe(
				"The transaction's YYYY-MM-DD date; the core rejects an impossible date as INVALID_DATE.",
			),
		opening: z
			.boolean()
			.optional()
			.describe("Read --from as equity and --amount as signed: enter a debt as a negative amount."),
		project: z.string().min(1).optional().describe("Tag every posting with this project."),
		memo: z
			.string()
			.optional()
			.describe("Free text kept with the transaction; part of its duplicate identity."),
		externalRef: z
			.string()
			.min(1)
			.optional()
			.describe("An idempotency key; replaying it is a duplicate."),
		dryRun: z.boolean().optional().describe("Report the transaction and roll the write back."),
		postings: z
			.string()
			.min(1)
			.optional()
			.describe("Read a JSON transaction document from this path, or - for stdin."),
	}),
	document: { flag: "postings", schema: transactionDocument, allowed: ["dryRun"] },
	output: writtenTransaction,
	examples: [
		{
			command: `${PROGRAM_NAME} tx add --from Cash --to Food --amount 120.50 --date 2026-03-01`,
			description: "Record a purchase from Cash.",
		},
		{
			command: `${PROGRAM_NAME} tx add --opening --from Opening --to Cash --amount -25.00 --date 2026-01-01`,
			description: "Open an overdrawn asset.",
		},
		{
			command: `${PROGRAM_NAME} tx add --postings -`,
			description: "Read a multi-posting transaction document from stdin.",
		},
	],
	errorCodes: [
		"AMOUNT_OVERFLOW",
		"INVALID_DATE",
		"NEGATIVE_AMOUNT",
		"NON_EQUITY_CONTRA",
		"account_archived",
		"database_busy",
		"external_ref_conflict",
		"invalid_input",
		"liability_opening_positive",
		"same_account",
		"unsupported_currency",
		...LEDGER_READ_CODES,
	],
	run: (input, document, ctx) =>
		withStore(ctx, (store) => {
			const built = buildTransaction(input, document, store)
			if (isAppError(built)) return built
			const dryRun = input.dryRun === true
			const outcome = store.addTransaction(built, { dryRun })
			if (isAppError(outcome)) return outcome
			return ok(viewTransaction(outcome, dryRun))
		}),
})
