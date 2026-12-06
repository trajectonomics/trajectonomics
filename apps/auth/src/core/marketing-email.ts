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

const FONT_STACK = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"

/** The HTML escape a footer's postal address needs, so a stray `<` cannot break the email. */
export function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;")
}

/**
 * Wraps the template's own HTML and the compliance footer in a minimal document. No background
 * colour is set on `<body>`, so a light and a dark mail client both render it naturally.
 */
function renderHtmlDocument(input: {
	readonly language: ConsentLanguage
	readonly body: string
	readonly footer: string
}): string {
	return [
		`<!doctype html><html lang="${input.language}">`,
		`<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>`,
		`<body style="margin:0;padding:24px 16px;font-family:${FONT_STACK};line-height:1.6">`,
		`<div style="max-width:560px;margin:0 auto">`,
		`<p style="margin:0 0 24px;font-weight:600;font-size:15px;letter-spacing:0.01em">Trajectonomics</p>`,
		input.body,
		`<hr style="margin:32px 0 16px;border:0;border-top:1px solid rgba(128,128,128,0.35)">`,
		`<div style="font-size:13px;opacity:0.75">${input.footer}</div>`,
		`</div></body></html>`,
	].join("\n")
}

/** The visible footer, kept in muted small text so the body stays the focal point. */
function htmlFooterOf(input: {
	readonly intro: string
	readonly linkLabel: string
	readonly visible: string
	readonly postalAddress: string
}): string {
	return [
		`<p style="margin:0 0 8px">${escapeHtml(input.intro)}</p>`,
		`<p style="margin:0 0 8px"><a href="${escapeHtml(input.visible)}" style="color:inherit">${escapeHtml(input.linkLabel)}</a></p>`,
		`<p style="margin:0">${escapeHtml(input.postalAddress)}</p>`,
	].join("\n")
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
	const htmlFooter = htmlFooterOf({ intro, linkLabel, visible, postalAddress: input.postalAddress })
	return {
		subject: input.template.subject,
		text: `${input.template.text}\n\n—\n${textFooter}`,
		html: renderHtmlDocument({
			language: input.language,
			body: input.template.html,
			footer: htmlFooter,
		}),
		headers: {
			"List-Unsubscribe": `<${oneClick}>`,
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		},
	}
}
