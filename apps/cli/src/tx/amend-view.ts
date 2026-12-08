import { z } from "zod"
import type { TxAmended } from "../store"
import { viewTransactionBody, type WrittenTransactionBody, writtenTransactionBody } from "./view"

/** What an amend did, a union on `status`: the two rows it wrote, the row it rewrote, or the correction already standing. */
export type WrittenAmendment =
	| {
			dryRun: boolean
			status: "amended"
			reversal: WrittenTransactionBody
			replacement: WrittenTransactionBody
			correction: null
	  }
	| {
			dryRun: boolean
			status: "already_corrected"
			reversal: null
			replacement: null
			correction: WrittenTransactionBody
	  }
	| { dryRun: boolean; status: "amended_in_place"; transaction: WrittenTransactionBody }

const dryRunFlag = z.boolean().describe("True when the write was rolled back.")

export const writtenAmendment: z.ZodType<WrittenAmendment> = z.union([
	z.strictObject({
		dryRun: dryRunFlag,
		status: z.literal("amended").describe("The reversal and the replacement were written."),
		reversal: writtenTransactionBody.describe("The reversal written."),
		replacement: writtenTransactionBody.describe("The replacement written."),
		correction: z.null().describe("Always null: the amend wrote no correction of its own."),
	}),
	z.strictObject({
		dryRun: dryRunFlag,
		status: z
			.literal("already_corrected")
			.describe("A correction already stands, so the amend wrote nothing."),
		reversal: z.null().describe("Always null: nothing was written."),
		replacement: z.null().describe("Always null: nothing was written."),
		correction: writtenTransactionBody.describe("The correction already standing."),
	}),
	z.strictObject({
		dryRun: dryRunFlag,
		status: z
			.literal("amended_in_place")
			.describe("Rewritten in place in a synced ledger: same id, new version, no reversal."),
		transaction: writtenTransactionBody.describe("The transaction as it now stands."),
	}),
])

/** The human form's line for an amend that rewrote the row in place (cli ADR-0095 §7). */
const AMENDED_IN_PLACE =
	"Amended in place: this ledger is synced, so no reversal or replacement was written."

/** The human-only sentence an in-place amend prints after its body: the JSON status alone does not say it. */
export function amendBlocks(data: Record<string, unknown>): string[] {
	return data["status"] === "amended_in_place" ? [AMENDED_IN_PLACE] : []
}

/** The result an amend reports; a row rewritten in place keeps its id, so only minted ids are null. */
export function viewAmendment(
	amended: Exclude<TxAmended, { status: "not_found" }>,
	dryRun: boolean,
): WrittenAmendment {
	if (amended.status === "already_corrected") {
		return {
			dryRun,
			status: "already_corrected",
			reversal: null,
			replacement: null,
			correction: viewTransactionBody(amended, false),
		}
	}
	if (amended.status === "amended_in_place") {
		return { dryRun, status: "amended_in_place", transaction: viewTransactionBody(amended, false) }
	}
	return {
		dryRun,
		status: "amended",
		reversal: viewTransactionBody(amended.reversal, dryRun),
		replacement: viewTransactionBody(amended.replacement, dryRun),
		correction: null,
	}
}
