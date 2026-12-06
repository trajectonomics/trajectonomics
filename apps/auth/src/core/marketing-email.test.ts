import { describe, expect, it } from "bun:test"
import { renderUpdateEmail } from "./marketing-send-rules"

const TEMPLATE = { subject: "What is new", text: "Body", html: "<p>Body</p>" }

describe("renderUpdateEmail", () => {
	it("adds the RFC 8058 headers and the visible link", () => {
		const rendered = renderUpdateEmail({
			template: TEMPLATE,
			language: "en",
			baseUrl: "https://auth.example.test",
			token: "a.b",
			postalAddress: "1 Example Road",
		})
		expect(rendered.headers).toEqual({
			"List-Unsubscribe": "<https://auth.example.test/api/marketing/unsubscribe?t=a.b>",
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		})
		expect(rendered.text).toContain("https://auth.example.test/unsubscribe/?t=a.b")
		expect(rendered.text).toContain("1 Example Road")
		expect(rendered.html).toContain('href="https://auth.example.test/unsubscribe/?t=a.b"')
		expect(rendered.html).toContain("1 Example Road")
	})

	it("sends a Thai reader to the Thai page and keeps the template's own body", () => {
		const rendered = renderUpdateEmail({
			template: { subject: "ใหม่", text: "เนื้อหา", html: "<p>เนื้อหา</p>" },
			language: "th",
			baseUrl: "https://auth.example.test",
			token: "a.b",
			postalAddress: "1 Example Road",
		})
		expect(rendered.subject).toBe("ใหม่")
		expect(rendered.text.startsWith("เนื้อหา")).toBe(true)
		expect(rendered.text).toContain("https://auth.example.test/th/unsubscribe/?t=a.b")
		expect(rendered.html).toContain('href="https://auth.example.test/th/unsubscribe/?t=a.b"')
		expect(rendered.html).toContain('lang="th"')
	})

	it("wraps the body in a document with the wordmark and a muted footer", () => {
		const rendered = renderUpdateEmail({
			template: TEMPLATE,
			language: "en",
			baseUrl: "https://auth.example.test",
			token: "a.b",
			postalAddress: "1 Example Road",
		})
		expect(rendered.html.startsWith("<!doctype html>")).toBe(true)
		expect(rendered.html).toContain("Trajectonomics</p>")
		expect(rendered.html).toContain(TEMPLATE.html)
		expect(rendered.html).toContain("'Segoe UI'")
		expect(rendered.html).toContain("font-size:13px")
		expect(rendered.html).not.toContain("background")
	})

	it("escapes the postal address in the HTML footer", () => {
		const rendered = renderUpdateEmail({
			template: TEMPLATE,
			language: "en",
			baseUrl: "https://auth.example.test",
			token: "a.b",
			postalAddress: "1 <Example> & Road",
		})
		expect(rendered.html).toContain("1 &lt;Example&gt; &amp; Road")
		expect(rendered.html).not.toContain("1 <Example>")
	})
})
