import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { transactionNotFound } from "../../tx/errors"
import { viewVoid, writtenVoid } from "../../tx/void-view"
import { withStore } from "../../with-store"

/** The human form's line for a void that deleted the row in place (cli ADR-0095 §7). */
const DELETED_IN_PLACE = "Deleted in place: this ledger is synced, so no reversal was written."

export const voidTx: Leaf = defineCommand({
	name: "void",
	summary: "Reverse a transaction, keeping both rows",
	description:
		"In a ledger with sync turned on, the transaction is deleted in place and no reversal is written, so --date is accepted but not used. Without sync, --date is required for the reversal.",
	positionals: ["id"],
	input: z.strictObject({
		id: z.string().min(1).describe("The transaction's id."),
		date: z
			.string()
			.optional()
			.describe(
				"The reversal's YYYY-MM-DD date; it may not precede the original's. Required without sync; a synced ledger does not use it.",
			),
		dryRun: z.boolean().optional().describe("Report the reversal and roll the write back."),
	}),
	output: writtenVoid,
	render: { blocks: (data) => (data["status"] === "deleted" ? [DELETED_IN_PLACE] : []) },
	examples: [
		{
			command: `${PROGRAM_NAME} tx void 0194b000-0002-7000-8000-000000000002 --date 2026-03-02 --dry-run`,
			description: "Show the reversal without writing it.",
		},
		{
			command: `${PROGRAM_NAME} tx void 0194b000-0002-7000-8000-000000000002 --date 2026-03-02`,
			description: "Reverse a transaction by id.",
		},
	],
	errorCodes: [
		"INVALID_ACCOUNT_HIERARCHY",
		"INVALID_AMOUNT",
		"CURRENCY_MISMATCH",
		"INVALID_CURRENCY",
		"INVALID_DATE",
		"INVALID_DIMENSION",
		"NON_LEAF_ACCOUNT",
		"SINGLE_POSTING",
		"UNBALANCED_TRANSACTION",
		"UNKNOWN_ACCOUNT",
		"ZERO_AMOUNT_POSTING",
		"DUPLICATE_TRANSACTION_ID",
		"REVERSAL_BEFORE_ORIGINAL",
		"account_archived",
		"database_busy",
		"invalid_input",
		"not_found",
	],
	run: (input, ctx) =>
		withStore(ctx, (store) => {
			const dryRun = input.dryRun === true
			const date = input.date === undefined ? {} : { date: input.date }
			const outcome = store.voidTransaction(input.id, date, { dryRun })
			if (isAppError(outcome)) return outcome
			if (outcome.status === "not_found") return transactionNotFound(input.id)
			return ok(viewVoid(outcome, dryRun))
		}),
})
