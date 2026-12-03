import { z } from "zod"
import pkg from "../../../package.json"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { type AppError, fail, isAppError } from "../../errors"
import { intakeBaseUrl, intakeClient } from "../../feedback/client"
import { deleteReceipts, notRemoved } from "../../feedback/intake"
import { readReceipts, removeReceipt } from "../../feedback/receipts"
import { PROGRAM_NAME } from "../../program-name"

const NOTICE = "The saved receipt was removed; the service no longer holds it."

function notFound(id: string): AppError {
	return fail("receipt_not_found", {
		message: `No saved feedback receipt has the id ${id}.`,
		path: "id",
		hint: `Run "${PROGRAM_NAME} feedback list" to see the saved receipts.`,
	})
}

export const deleteCommand: Leaf = defineCommand({
	name: "delete",
	summary: "Delete a saved feedback receipt from the service and this machine",
	positionals: ["id"],
	input: z.strictObject({
		id: z.string().describe("The receipt id `feedback list` shows."),
	}),
	output: z.strictObject({
		id: z.string().describe("The receipt id that was removed."),
		state: z.enum(["deleted", "gone"]).describe("Whether the service deleted it or had none."),
	}),
	examples: [
		{
			// The help-example stub answers a fresh setup's first send with this id (cli ADR-0093).
			command: `${PROGRAM_NAME} feedback delete 0000000000000000000001`,
			description: "Delete the receipt a setup send saved.",
		},
	],
	errorCodes: [
		"receipt_not_found",
		"receipts_corrupt",
		"intake_client_invalid",
		"intake_url_invalid",
		"intake_offline",
		"intake_rate_limited",
		"intake_busy",
		"intake_rejected",
		"intake_failed",
		"disk_full",
		"not_a_directory",
		"permission_denied",
	],
	render: { blocks: () => [NOTICE] },
	run: async (input, ctx) => {
		const client = intakeClient(ctx.env, pkg.version)
		if (isAppError(client)) return client
		const base = intakeBaseUrl(ctx.env)
		if (isAppError(base)) return base
		const saved = readReceipts(ctx.env)
		if (isAppError(saved)) return saved
		const receipt = saved.find((entry) => entry.id === input.id)
		if (receipt === undefined) return notFound(input.id)
		const answer = await deleteReceipts({ baseUrl: base, client: client.header }, [receipt])
		if (isAppError(answer)) return answer
		const state: "deleted" | "gone" | undefined = answer.deleted.includes(receipt.id)
			? "deleted"
			: answer.gone.includes(receipt.id)
				? "gone"
				: undefined
		if (state === undefined) return notRemoved(receipt.id)
		const removed = removeReceipt(ctx.env, receipt.id)
		if (removed !== undefined) return removed
		return ok({ id: receipt.id, state })
	},
})
