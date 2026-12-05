import { z } from "zod"
import pkg from "../../../package.json"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { intakeBaseUrl } from "../../feedback/client"
import { postFeedback } from "../../feedback/intake"
import { checkReceiptsWritable, keepReceipt, localDateOf } from "../../feedback/keep"
import { prepareFeedback } from "../../feedback/prepare"
import { PROGRAM_NAME } from "../../program-name"

const sentOutput = z.strictObject({
	app: z.enum(["traj", "desktop"]).describe("The client app the feedback came from."),
	appVersion: z.string().describe("The app's version."),
	platform: z.string().nullable().describe("The platform and architecture, or null when unknown."),
	lang: z.literal("en").describe("The language the body is written in."),
	message: z.string().describe("The feedback text, trimmed."),
	replyEmail: z.string().nullable().describe("An address the team may reply to, or null."),
	id: z.string().describe("The receipt id the service issued."),
	kind: z.string().describe("What the receipt covers."),
	sentOn: z.string().describe("The local date the feedback was sent, YYYY-MM-DD."),
	expiresOn: z.string().describe("The last day the service keeps the feedback, YYYY-MM-DD."),
})

const NOTICE = "Emailed to the team and kept 180 days at most."

export const send: Leaf = defineCommand({
	name: "send",
	summary: "Send feedback to the team, and save its receipt",
	description:
		"The message is validated as the intake service validates it, posted once, and its receipt is saved in the data directory. The receipt's secret is never printed. Nothing is sent when the receipts file cannot be read or written. After intake_offline the feedback may still have arrived, so a retry can send it twice.",
	positionals: ["message"],
	input: z.strictObject({
		message: z.string().describe("The feedback text, 1 to 4000 characters after trimming."),
		replyEmail: z
			.string()
			.optional()
			.describe("An ASCII email address the team may reply to; it is never shared."),
	}),
	output: sentOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} feedback send "The projection command saved me hours."`,
			description: "Send feedback, then print what was sent and its receipt.",
		},
		{
			command: `${PROGRAM_NAME} feedback send "Please add a monthly report." --reply-email nok@example.com --json`,
			description: "Send feedback with a reply address, as JSON.",
		},
	],
	errorCodes: [
		"feedback_empty",
		"feedback_too_long",
		"feedback_bad_email",
		"feedback_control_chars",
		"intake_client_invalid",
		"intake_url_invalid",
		"intake_offline",
		"intake_rate_limited",
		"intake_busy",
		"intake_rejected",
		"intake_failed",
		"receipts_corrupt",
		"receipt_unsaved",
		"disk_full",
		"not_a_directory",
		"permission_denied",
	],
	render: { blocks: () => [NOTICE] },
	run: async (input, ctx) => {
		const prepared = prepareFeedback(input, ctx.env, pkg.version)
		if (isAppError(prepared)) return prepared
		const base = intakeBaseUrl(ctx.env)
		if (isAppError(base)) return base
		const writable = checkReceiptsWritable(ctx.env)
		if (writable !== undefined) return writable
		const receipt = await postFeedback(
			{ baseUrl: base, client: prepared.client.header },
			prepared.body,
		)
		if (isAppError(receipt)) return receipt
		const sentOn = localDateOf()
		const { id, secret, kind, expiresOn } = receipt
		const saved = keepReceipt(ctx.env, { id, secret, kind, sentOn, expiresOn })
		if (saved !== undefined) return saved
		return ok({ ...prepared.body, id, kind, sentOn, expiresOn })
	},
})
