/**
 * The subject, plain text and HTML of one emergency email (ADR 0012, decision 7). Pure: the parsed
 * request, the language and the display name arrive as arguments. A display name is user-controlled,
 * so the email always also shows the account id, and every interpolated value is escaped for HTML.
 */

import { COPY, type EmailLanguage } from "./emergency-email-copy"
import type { EmergencyEmailRequest } from "./emergency-email-request"
import { escapeHtml } from "./marketing-email"

export type RenderedEmergencyEmail = {
	readonly subject: string
	readonly text: string
	readonly html: string
}

export type RenderEmergencyEmailInput = {
	readonly email: EmergencyEmailRequest
	readonly language: EmailLanguage
	/** The other account's display name, when the account has one. */
	readonly name: string | undefined
}

/** A display name, kit name or id on one line, with control and bidi format characters stripped. */
function oneLine(value: string | undefined): string | undefined {
	if (value === undefined) return undefined
	const collapsed = value
		.replace(/\s+/g, " ")
		.replace(/\p{Cc}|\p{Cf}/gu, "")
		.trim()
	return collapsed === "" ? undefined : collapsed
}

/** The ISO timestamp the email shows, in UTC. */
function isoOf(milliseconds: number): string {
	return new Date(milliseconds).toISOString()
}

/** Each paragraph becomes one `<p>`; the line breaks inside it become `<br>`, after escaping. */
function toHtml(paragraphs: readonly string[]): string {
	return paragraphs
		.map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
		.join("")
}

/** Renders the email for one request in one language. */
export function renderEmergencyEmail(input: RenderEmergencyEmailInput): RenderedEmergencyEmail {
	const copy = COPY[input.language]
	const name = oneLine(input.name)
	if (input.email.kind === "emergency-request") {
		const who = copy.identify(oneLine(input.email.requesterId) ?? input.email.requesterId, name)
		const paragraphs = copy.requestBody({
			who,
			waitDays: input.email.waitDays,
			releaseAt: isoOf(input.email.releaseAt),
		})
		return compose(copy.requestSubject, paragraphs)
	}
	const who = copy.identify(oneLine(input.email.holderId) ?? input.email.holderId, name)
	const paragraphs = copy.kitBody({
		kitName: oneLine(input.email.kitName) ?? "",
		who,
		usedAt: isoOf(input.email.usedAt),
	})
	return compose(copy.kitSubject, paragraphs)
}

function compose(subject: string, paragraphs: readonly string[]): RenderedEmergencyEmail {
	return {
		subject,
		text: paragraphs.join("\n\n"),
		html: toHtml(paragraphs),
	}
}
