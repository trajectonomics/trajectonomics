/**
 * One rendered product-update email. Every message carries RFC 8058 one-click headers pointing at
 * the API, and a visible footer with the page link and the postal address, so a person never needs
 * a session or a scroll to leave (ADR 0009).
 */
import type { ConsentLanguage } from "./marketing-consent-rules"
import type { MarketingTemplate } from "./marketing-send-rules"

/** One rendered email: its parts for `EMAIL.send`, plus the two compliance headers. */
export type RenderedEmail = {
	readonly subject: string
	readonly text: string
	readonly html: string
	readonly headers: Readonly<Record<string, string>>
}

/** The HTML escape a footer's postal address needs, so a stray `<` cannot break the email. */
export function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;")
}

/** Renders one update in one language. */
export function renderUpdateEmail(input: {
	readonly template: MarketingTemplate
	readonly language: ConsentLanguage
	readonly baseUrl: string
	readonly token: string
	readonly postalAddress: string
}): RenderedEmail {
	const encodedToken = encodeURIComponent(input.token)
	const oneClick = `${input.baseUrl}/api/marketing/unsubscribe?t=${encodedToken}`
	const visible = `${input.baseUrl}${input.language === "th" ? "/th" : ""}/unsubscribe/?t=${encodedToken}`
	const intro =
		input.language === "th"
			? "คุณได้รับอีเมลนี้เพราะคุณยินยอมรับข่าวสารผลิตภัณฑ์จาก Trajectonomics"
			: "You are receiving this because you opted in to Trajectonomics product updates."
	const linkLabel = input.language === "th" ? "ยกเลิกการรับข่าวสาร" : "Unsubscribe"
	const textFooter = [intro, `${linkLabel}: ${visible}`, input.postalAddress].join("\n")
	const htmlFooter = [
		"<hr>",
		`<p>${escapeHtml(intro)}</p>`,
		`<p><a href="${escapeHtml(visible)}">${escapeHtml(linkLabel)}</a></p>`,
		`<p>${escapeHtml(input.postalAddress)}</p>`,
	].join("\n")
	return {
		subject: input.template.subject,
		text: `${input.template.text}\n\n—\n${textFooter}`,
		html: `${input.template.html}${htmlFooter}`,
		headers: {
			"List-Unsubscribe": `<${oneClick}>`,
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		},
	}
}
