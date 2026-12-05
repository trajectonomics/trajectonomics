/**
 * The sending half of the marketing endpoint: one email per recipient, and the one test mail that
 * never touches D1 (ADR 0009). A per-recipient failure is counted, not thrown, so one bad address
 * does not stop the rest of the update.
 */
import type { SendEmail } from "@cloudflare/workers-types"
import {
	type MarketingSendRequest,
	type MarketingTemplate,
	renderUpdateEmail,
	type SendRecipient,
} from "../core/marketing-send-rules"
import { signUnsubscribeToken } from "../core/marketing-unsubscribe"
import { emailAddressOf, logSendFailure } from "./address"

/** The address facts one send resolves once. */
export type SendAddress = {
	readonly from: string
	readonly replyTo: string | undefined
	readonly postalAddress: string
	readonly baseUrl: string
	readonly secret: string
}

/** What one delivery pass achieved. */
export type Delivery = { readonly sentCount: number; readonly failedCount: number }

/** One message, with `replyTo` only when the operator set it (`exactOptionalPropertyTypes`). */
async function sendOne(input: {
	readonly email: SendEmail
	readonly address: SendAddress
	readonly to: string
	readonly template: MarketingTemplate
	readonly language: "en" | "th"
	readonly userId: string
	readonly issuedAt: number
}): Promise<void> {
	const token = await signUnsubscribeToken({
		userId: input.userId,
		language: input.language,
		issuedAt: input.issuedAt,
		secret: input.address.secret,
	})
	const rendered = renderUpdateEmail({
		template: input.template,
		language: input.language,
		baseUrl: input.address.baseUrl,
		token,
		postalAddress: input.address.postalAddress,
	})
	await input.email.send({
		from: emailAddressOf(input.address.from),
		to: input.to,
		subject: rendered.subject,
		text: rendered.text,
		html: rendered.html,
		...(input.address.replyTo === undefined
			? {}
			: { replyTo: emailAddressOf(input.address.replyTo) }),
		headers: { ...rendered.headers },
	})
}

/** Send the whole update, counting each recipient's success or failure. */
export async function deliverUpdate(input: {
	readonly email: SendEmail
	readonly address: SendAddress
	readonly update: MarketingSendRequest
	readonly recipients: readonly SendRecipient[]
	readonly issuedAt: number
}): Promise<Delivery> {
	let sentCount = 0
	let failedCount = 0
	for (const recipient of input.recipients) {
		try {
			await sendOne({
				email: input.email,
				address: input.address,
				to: recipient.email,
				template: recipient.language === "th" ? input.update.th : input.update.en,
				language: recipient.language,
				userId: recipient.userId,
				issuedAt: input.issuedAt,
			})
			sentCount += 1
		} catch (error) {
			failedCount += 1
			logSendFailure(input.update.updateId, recipient.userId, error)
		}
	}
	return { sentCount, failedCount }
}

/** One test mail to one address, signed for the synthetic `test-recipient` capability. */
export async function sendTestMail(input: {
	readonly email: SendEmail
	readonly address: SendAddress
	readonly update: MarketingSendRequest
	readonly to: string
	readonly issuedAt: number
}): Promise<void> {
	await sendOne({
		email: input.email,
		address: input.address,
		to: input.to,
		template: input.update.testLanguage === "th" ? input.update.th : input.update.en,
		language: input.update.testLanguage,
		userId: "test-recipient",
		issuedAt: input.issuedAt,
	})
}
