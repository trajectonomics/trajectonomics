import { z } from "zod"
import type { TxVoided } from "../store"
import {
	viewTransaction,
	viewTransactionBody,
	type WrittenTransaction,
	type WrittenTransactionBody,
	writtenTransactionBody,
	writtenTransactionSchema,
} from "./view"

/** A void that deleted the row in place: the row as it stands, and when its tombstone was set (cli ADR-0095 §7). */
export type DeletedWrite = {
	dryRun: boolean
	status: "deleted"
	transaction: WrittenTransactionBody
	deletedAt: string | null
}

const deletedWrite: z.ZodType<DeletedWrite> = z.strictObject({
	dryRun: z.boolean().describe("True when the write was rolled back."),
	status: z
		.literal("deleted")
		.describe("Deleted in place in a synced ledger: no reversal was written."),
	transaction: writtenTransactionBody.describe("The row as the delete left it."),
	deletedAt: z.string().nullable().describe("When the tombstone was set."),
})

/** What a void did: the reversal it wrote, the correction already standing, or the row it deleted. */
export type WrittenVoid = WrittenTransaction<"voided" | "already_corrected"> | DeletedWrite

export const writtenVoid: z.ZodType<WrittenVoid> = z.union([
	writtenTransactionSchema(["voided", "already_corrected"], "What the void found."),
	deletedWrite,
])

/** The outcome as the output states it; a deleted row also states when its tombstone was set. */
export function viewVoid(
	outcome: Exclude<TxVoided, { status: "not_found" }>,
	dryRun: boolean,
): WrittenVoid {
	if (outcome.status !== "deleted") return viewTransaction(outcome, dryRun)
	return {
		dryRun,
		status: "deleted",
		transaction: viewTransactionBody(outcome, false),
		deletedAt: outcome.tx.deletedAt,
	}
}
