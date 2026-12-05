import { z } from "zod"
import pkg from "../../../package.json"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { feedbackBodySchema, prepareFeedback } from "../../feedback/prepare"
import { PROGRAM_NAME } from "../../program-name"

const NOTICE = "It is emailed to the team and kept 180 days at most. Nothing was sent."

export const preview: Leaf = defineCommand({
	name: "preview",
	summary: "Print the feedback body send would post, and send nothing",
	positionals: ["message"],
	input: z.strictObject({
		message: z.string().describe("The feedback text, 1 to 4000 characters after trimming."),
		replyEmail: z
			.string()
			.optional()
			.describe("An ASCII email address the team may reply to; it is never shared."),
	}),
	output: feedbackBodySchema,
	examples: [
		{
			command: `${PROGRAM_NAME} feedback preview "The projection command saved me hours."`,
			description: "Show the body a send would post, without sending it.",
		},
		{
			command: `${PROGRAM_NAME} feedback preview "Please add a monthly report." --reply-email nok@example.com --json`,
			description: "Show the exact JSON body, with a reply address.",
		},
	],
	errorCodes: [
		"feedback_empty",
		"feedback_too_long",
		"feedback_bad_email",
		"feedback_control_chars",
		"intake_client_invalid",
	],
	render: { blocks: () => [NOTICE] },
	run: (input, ctx) => {
		const prepared = prepareFeedback(input, ctx.env, pkg.version)
		return isAppError(prepared) ? prepared : ok(prepared.body)
	},
})
