import { z } from "zod"
import pkg from "../../../package.json"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { intakeBaseUrl, intakeClient } from "../../feedback/client"
import { stateOf, statusRows } from "../../feedback/intake"
import { readReceipts } from "../../feedback/receipts"
import { PROGRAM_NAME } from "../../program-name"

const OFFLINE =
	"The intake service could not be reached or would not answer, so every state is unknown."

const listedReceipt = z.strictObject({
	id: z.string().describe("The receipt id the service issued."),
	kind: z.string().describe("What the receipt covers."),
	sentOn: z.string().describe("The local date the feedback was sent, YYYY-MM-DD."),
	expiresOn: z.string().describe("The last day the service keeps the feedback, YYYY-MM-DD."),
	state: z.enum(["held", "gone", "unknown"]).describe("What the service says it holds."),
})

export const list: Leaf = defineCommand({
	name: "list",
	summary: "List saved feedback receipts and whether the service still holds them",
	positionals: [],
	input: z.strictObject({}),
	output: z.strictObject({
		receipts: z.array(listedReceipt).describe("Every saved receipt, newest first."),
		note: z
			.string()
			.optional()
			.describe("Why every state is unknown, present only when the service was not reached."),
	}),
	examples: [
		{
			command: `${PROGRAM_NAME} feedback list`,
			description: "Show the saved receipts and states.",
		},
	],
	errorCodes: [
		"intake_client_invalid",
		"intake_url_invalid",
		"receipts_corrupt",
		"disk_full",
		"not_a_directory",
		"permission_denied",
	],
	render: { blocks: (data) => (typeof data["note"] === "string" ? [data["note"]] : []) },
	run: async (_input, ctx) => {
		const client = intakeClient(ctx.env, pkg.version)
		if (isAppError(client)) return client
		const base = intakeBaseUrl(ctx.env)
		if (isAppError(base)) return base
		const saved = readReceipts(ctx.env)
		if (isAppError(saved)) return saved
		const ordered = [...saved].sort((left, right) => right.sentOn.localeCompare(left.sentOn))
		let rows: { id: string; state: string }[] = []
		let note: string | undefined
		if (ordered.length > 0) {
			const fetched = await statusRows(
				{ baseUrl: base, client: client.header },
				ordered.map(({ id, secret }) => ({ id, secret })),
			)
			if (isAppError(fetched)) note = OFFLINE
			else rows = fetched
		}
		return ok({
			receipts: ordered.map((receipt) => ({
				id: receipt.id,
				kind: receipt.kind,
				sentOn: receipt.sentOn,
				expiresOn: receipt.expiresOn,
				state: stateOf(receipt.id, rows),
			})),
			...(note === undefined ? {} : { note }),
		})
	},
})
