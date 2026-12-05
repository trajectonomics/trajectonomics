import { describe, expect, it } from "bun:test"
import {
	type ConsentJoinRow,
	MAX_RECIPIENTS_PER_SEND,
	type MarketingSendRequestError,
	parseSendRequest,
	renderUpdateEmail,
	selectOptedInRecipients,
} from "./marketing-send-rules"

const TEMPLATE = { subject: "What is new", text: "Body", html: "<p>Body</p>" }

function body(overrides: Record<string, unknown> = {}): Record<string, unknown> {
	return { updateId: "2026-12-update", en: TEMPLATE, th: TEMPLATE, ...overrides }
}

function row(overrides: Partial<ConsentJoinRow> = {}): ConsentJoinRow {
	return {
		userId: "user-a",
		email: "a@example.test",
		optedIn: 1,
		language: "en",
		givenAt: "2026-12-05T00:00:00.000Z",
		withdrawnAt: null,
		consentId: "consent-a",
		...overrides,
	}
}

describe("parseSendRequest", () => {
	it("accepts the minimum and fills the defaults", () => {
		expect(parseSendRequest(body())).toEqual({
			ok: true,
			request: {
				updateId: "2026-12-update",
				en: TEMPLATE,
				th: TEMPLATE,
				postalAddress: undefined,
				from: undefined,
				replyTo: undefined,
				dryRun: false,
				testTo: undefined,
				testLanguage: "en",
			},
		})
	})

	it("accepts a full operator request and rejects dryRun combined with testTo", () => {
		const parsed = parseSendRequest(
			body({
				postalAddress: "1 Example Road",
				from: "Updates <updates@example.test>",
				replyTo: "help@example.test",
				testTo: "owner@example.test",
				testLanguage: "th",
			}),
		)
		expect(parsed).toMatchObject({
			ok: true,
			request: {
				postalAddress: "1 Example Road",
				from: "Updates <updates@example.test>",
				replyTo: "help@example.test",
				dryRun: false,
				testTo: "owner@example.test",
				testLanguage: "th",
			},
		})
		const combined = parseSendRequest(body({ dryRun: true, testTo: "owner@example.test" }))
		expect(combined).toEqual({ ok: false, error: "test_to_with_dry_run" })
	})

	it("rejects a non-object body and a bad update id", () => {
		expect(parseSendRequest(null)).toEqual({ ok: false, error: "invalid_body" })
		expect(parseSendRequest(body({ updateId: "" }))).toEqual({
			ok: false,
			error: "invalid_update_id",
		})
		expect(parseSendRequest(body({ updateId: "-leading-dash" }))).toEqual({
			ok: false,
			error: "invalid_update_id",
		})
		expect(parseSendRequest(body({ updateId: "a".repeat(129) }))).toEqual({
			ok: false,
			error: "invalid_update_id",
		})
	})

	it("requires both templates and every part of each", () => {
		expect(parseSendRequest(body({ en: undefined }))).toEqual({ ok: false, error: "invalid_en" })
		expect(
			parseSendRequest(body({ th: { subject: " ", text: "body", html: "<p>x</p>" } })),
		).toEqual({ ok: false, error: "invalid_th" })
		expect(parseSendRequest(body({ en: { subject: "s", text: "", html: "<p>x</p>" } }))).toEqual({
			ok: false,
			error: "invalid_en",
		})
	})

	it("rejects a bad optional field under its own code", () => {
		const cases: readonly [Record<string, unknown>, MarketingSendRequestError][] = [
			[{ postalAddress: 1 }, "invalid_postal_address"],
			[{ from: "" }, "invalid_from"],
			[{ replyTo: 1 }, "invalid_reply_to"],
			[{ dryRun: "yes" }, "invalid_dry_run"],
			[{ testTo: "not-an-address" }, "invalid_test_to"],
			[{ testLanguage: "fr" }, "invalid_test_language"],
		]
		for (const [overrides, error] of cases) {
			expect(parseSendRequest(body(overrides))).toEqual({ ok: false, error })
		}
	})
})

describe("selectOptedInRecipients", () => {
	it("keeps only an open opt-in with a usable email", () => {
		const recipients = selectOptedInRecipients([
			row({ userId: "opted-in" }),
			row({ userId: "withdrawn", withdrawnAt: "2026-12-05T01:00:00.000Z" }),
			row({ userId: "opted-out", optedIn: 0 }),
			row({ userId: "blank-email", email: "   " }),
		])
		expect(recipients.map((recipient) => recipient.userId)).toEqual(["opted-in"])
	})

	it("uses the newest answer, so a later opt-in includes and a later opt-out excludes", () => {
		const included = selectOptedInRecipients([
			row({ userId: "user-a", optedIn: 0, givenAt: "2026-12-01T00:00:00.000Z" }),
			row({ userId: "user-a", optedIn: 1, givenAt: "2026-12-02T00:00:00.000Z" }),
		])
		expect(included.map((recipient) => recipient.userId)).toEqual(["user-a"])
		const excluded = selectOptedInRecipients([
			row({ userId: "user-a", optedIn: 1, givenAt: "2026-12-01T00:00:00.000Z" }),
			row({ userId: "user-a", optedIn: 0, givenAt: "2026-12-02T00:00:00.000Z" }),
		])
		expect(excluded).toEqual([])
	})

	it("breaks a same-millisecond tie on the higher consent id", () => {
		const recipients = selectOptedInRecipients([
			row({ userId: "user-a", optedIn: 0, consentId: "consent-a" }),
			row({ userId: "user-a", optedIn: 1, consentId: "consent-b" }),
		])
		expect(recipients).toHaveLength(1)
	})

	it("deduplicates a shared address by lowercase and trims the address it sends", () => {
		const recipients = selectOptedInRecipients([
			row({ userId: "user-a", email: " Same@Example.test " }),
			row({ userId: "user-b", email: "same@example.test" }),
		])
		expect(recipients).toEqual([{ userId: "user-a", email: "Same@Example.test", language: "en" }])
	})

	it("caps at the per-send limit, and at 100 by default", () => {
		const many = Array.from({ length: 150 }, (_, index) =>
			row({ userId: `user-${index}`, email: `user-${index}@example.test` }),
		)
		expect(selectOptedInRecipients(many)).toHaveLength(MAX_RECIPIENTS_PER_SEND)
		expect(selectOptedInRecipients(many, 3)).toHaveLength(3)
		expect(selectOptedInRecipients(many, 0)).toEqual([])
	})

	it("carries the language the person read, defaulting to English", () => {
		const recipients = selectOptedInRecipients([
			row({ userId: "user-a", email: "a@example.test", language: "th" }),
			row({ userId: "user-b", email: "b@example.test", language: "fr" }),
		])
		expect(recipients.map((recipient) => recipient.language)).toEqual(["th", "en"])
	})
})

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
