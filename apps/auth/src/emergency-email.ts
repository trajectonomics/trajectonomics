/**
 * `POST /internal/emergency-email`, reached only through the relay's `AUTH` service binding
 * (ADR 0012, decision 7). The two emergency emails are transactional security mail (ADR 0005), so
 * the product-update opt-in is never checked. An address is never logged: a failed send logs the
 * account id and the error code only.
 */

import type { D1Database } from "@cloudflare/workers-types"
import type { EmailLanguage } from "./core/emergency-email-copy"
import { parseEmergencyEmailRequest } from "./core/emergency-email-request"
import { type RenderedEmergencyEmail, renderEmergencyEmail } from "./core/emergency-email-rules"
import { DEFAULT_MARKETING_FROM, DEFAULT_MARKETING_REPLY_TO } from "./core/marketing-send-rules"
import type { Env } from "./env"
import { emailAddressOf, sendErrorCode } from "./marketing/address"
import { json, parseJsonBody } from "./marketing/store"

/** The From line: dedicated transactional sender when set, else the onboarded platform sender. */
function fromOf(env: Env): string {
	return (
		(env.EMERGENCY_FROM_ADDRESS ?? "").trim() ||
		(env.MARKETING_FROM_ADDRESS ?? "").trim() ||
		DEFAULT_MARKETING_FROM
	)
}

/** The `user` row the handler reads: the owner's address, or another account's display name. */
type UserRow = { readonly email: string; readonly name: string }

/** The person's display name and email, or `undefined` when no account has that id. */
async function userRow(db: D1Database, id: string): Promise<UserRow | undefined> {
	const row = await db
		.prepare('select "email", "name" from "user" where "id" = ?')
		.bind(id)
		.first<UserRow>()
	return row ?? undefined
}

/** The language of the owner's latest consent answer, `en` when there is none (ADR 0004). */
async function preferredLanguage(db: D1Database, userId: string): Promise<EmailLanguage> {
	const row = await db
		.prepare(
			'select "language" from "marketingConsent" where "userId" = ? order by "givenAt" desc limit 1',
		)
		.bind(userId)
		.first<{ language: string }>()
	return row?.language === "th" ? "th" : "en"
}

/** The Reply-To line: the operator's override, else the human address every platform mail replies to. */
function replyToOf(env: Env): string {
	return (env.MARKETING_REPLY_TO ?? "").trim() || DEFAULT_MARKETING_REPLY_TO
}

/** Sends one emergency email, or answers why it could not be sent. */
export async function handleEmergencyEmail(request: Request, env: Env): Promise<Response> {
	if (request.method !== "POST") {
		const response = json({ error: "method_not_allowed" }, 405)
		response.headers.set("Allow", "POST")
		return response
	}
	const body = await parseJsonBody(request)
	if (!body.ok) return json({ error: "invalid_body" }, 400)
	const parsed = parseEmergencyEmailRequest(body.value)
	if (!parsed.ok) return json({ error: parsed.error }, 400)
	const { request: emergency } = parsed
	const owner = await userRow(env.DB, emergency.ownerId)
	if (owner === undefined || owner.email.trim() === "") {
		return json({ error: "owner_not_found" }, 404)
	}
	const otherId =
		emergency.kind === "emergency-request" ? emergency.requesterId : emergency.holderId
	const other = await userRow(env.DB, otherId)
	const language = await preferredLanguage(env.DB, emergency.ownerId)
	const email = env.EMAIL
	if (email === undefined) return json({ error: "email_not_configured" }, 503)
	const rendered: RenderedEmergencyEmail = renderEmergencyEmail({
		email: emergency,
		language,
		name: other?.name,
	})
	try {
		await email.send({
			from: emailAddressOf(fromOf(env)),
			to: owner.email,
			subject: rendered.subject,
			text: rendered.text,
			html: rendered.html,
			replyTo: emailAddressOf(replyToOf(env)),
		})
	} catch (error) {
		console.warn("emergency email failed", emergency.kind, emergency.ownerId, sendErrorCode(error))
		return json({ error: "email_send_failed" }, 502)
	}
	return json({ sent: true }, 200)
}
