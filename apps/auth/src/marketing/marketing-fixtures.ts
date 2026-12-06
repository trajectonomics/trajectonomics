/** The mailbox and request helpers the marketing endpoint tests share. */
import type { EmailAddress, SendEmail } from "@cloudflare/workers-types"
import { BASE_URL, EN, SEND_SECRET, TH } from "./marketing-constants"

export {
	BASE_URL,
	EN,
	NOW,
	POSTAL,
	SEND_SECRET,
	TH,
	UNSUBSCRIBE_SECRET,
} from "./marketing-constants"
export {
	consentRows,
	env,
	insertConsent,
	insertUser,
	sendRows,
} from "./marketing-db-fixtures"

export type SentMessage = {
	readonly from: string | EmailAddress
	readonly to: string
	readonly subject: string
	readonly text: string
	readonly html: string
	readonly replyTo?: string | EmailAddress
	readonly headers?: Record<string, string>
}

/** A mailbox that records what the Worker would hand Cloudflare, and can fail every send. */
export function mailbox(): {
	readonly sent: SentMessage[]
	readonly binding: SendEmail
	setFailing: (failing: boolean) => void
} {
	const sent: SentMessage[] = []
	let failing = false
	return {
		sent,
		binding: {
			async send(message: SentMessage) {
				if (failing) throw new Error("smtp is down")
				sent.push(message)
				return { messageId: `message-${sent.length}` }
			},
		} as unknown as SendEmail,
		setFailing: (next: boolean) => {
			failing = next
		},
	}
}

export function sendRequest(body: unknown, authorization = `Bearer ${SEND_SECRET}`): Request {
	const headers: Record<string, string> = { "content-type": "application/json" }
	if (authorization !== "") headers["authorization"] = authorization
	return new Request(`${BASE_URL}/api/marketing/send`, {
		method: "POST",
		headers,
		body: JSON.stringify(body),
	})
}

export function payload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
	return { updateId: "2026-12-update", en: EN, th: TH, ...overrides }
}

export async function bodyOf(response: Response): Promise<Record<string, unknown>> {
	return (await response.json()) as Record<string, unknown>
}
