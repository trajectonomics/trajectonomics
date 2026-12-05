import { z } from "zod"
import type { Env } from "../command"
import { type AppError, fail, isAppError } from "../errors"
import { type IntakeClient, intakeClient, platformText } from "./client"
import { BODY_MAX_BYTES, checkedEmail, checkedMessage } from "./validate"

/** The exact closed body POST /v1/feedback takes (intake ADR-0001). */
export type FeedbackBody = {
	app: "traj" | "desktop"
	appVersion: string
	platform: string | null
	lang: "en"
	message: string
	replyEmail: string | null
}

/** The exact closed body POST /v1/feedback takes (intake ADR-0001). */
export const feedbackBodySchema: z.ZodType<FeedbackBody> = z.strictObject({
	app: z.enum(["traj", "desktop"]).describe("The client app the feedback came from."),
	appVersion: z.string().describe("The app's version."),
	platform: z.string().nullable().describe("The platform and architecture, or null when unknown."),
	lang: z.literal("en").describe("The language the body is written in."),
	message: z.string().describe("The feedback text, trimmed."),
	replyEmail: z.string().nullable().describe("An address the team may reply to, or null."),
})

/** What a leaf takes from its caller, before the environment settles the rest of the body. */
export type FeedbackInput = {
	message: string
	replyEmail?: string | undefined
}

/** A body ready to post, with the header value and app identity it names. */
export type PreparedFeedback = { body: FeedbackBody; client: IntakeClient }

/** The body as JSON, measured in the bytes the request carries. */
function bytesOf(body: FeedbackBody): number {
	return new TextEncoder().encode(JSON.stringify(body)).length
}

/**
 * The body `send` posts and `preview` prints, built from the input and the environment alone.
 * Pure: the caller passes the version and platform, so a test states them.
 */
export function prepareFeedback(
	input: FeedbackInput,
	env: Env,
	version: string,
	platform: string = process.platform,
	arch: string = process.arch,
): PreparedFeedback | AppError {
	const client = intakeClient(env, version)
	if (isAppError(client)) return client
	const message = checkedMessage(input.message)
	if (isAppError(message)) return message
	const replyEmail = input.replyEmail === undefined ? null : checkedEmail(input.replyEmail)
	if (replyEmail !== null && isAppError(replyEmail)) return replyEmail
	const body: FeedbackBody = {
		app: client.app,
		appVersion: client.appVersion,
		platform: platformText(platform, arch),
		lang: "en",
		message,
		replyEmail,
	}
	const bytes = bytesOf(body)
	if (bytes > BODY_MAX_BYTES) {
		return fail("feedback_too_long", {
			message: `The feedback is ${bytes} bytes as JSON; the service takes at most ${BODY_MAX_BYTES}.`,
			path: "message",
			hint: "Shorten the feedback; Thai and other non-ASCII text take several bytes per character.",
		})
	}
	return { body, client }
}
