import { describe, expect, it } from "bun:test"
import { migratedSqlite } from "../oauth/sqlite-d1"
import {
	bodyOf,
	EN,
	env,
	insertConsent,
	insertUser,
	mailbox,
	POSTAL,
	payload,
	sendRequest,
	sendRows,
	TH,
} from "./marketing-fixtures"
import { handleMarketingSend } from "./send"

describe("the live send", () => {
	it("reports eligibleCount past 100 in dry-run and refuses live sends without burning updateId", async () => {
		const database = migratedSqlite()
		for (let index = 0; index < 120; index += 1) {
			insertUser(database, `user-${index}`)
			insertConsent(database, { id: `consent-${index}`, userId: `user-${index}`, optedIn: true })
		}
		const dryRun = await handleMarketingSend(sendRequest(payload({ dryRun: true })), env(database))
		expect(dryRun.status).toBe(200)
		expect(await bodyOf(dryRun)).toMatchObject({
			recipientCount: 100,
			eligibleCount: 120,
			maxRecipients: 100,
		})

		const mail = mailbox()
		const live = await handleMarketingSend(
			sendRequest(payload()),
			env(database, { email: mail.binding }),
		)
		expect(live.status).toBe(400)
		expect(await bodyOf(live)).toEqual({
			error: "too_many_recipients",
			eligibleCount: 120,
			maxRecipients: 100,
		})
		expect(mail.sent).toEqual([])
		expect(sendRows(database)).toEqual([])
	})

	it("rejects testTo combined with dryRun", async () => {
		const database = migratedSqlite()
		const mail = mailbox()
		const response = await handleMarketingSend(
			sendRequest(payload({ testTo: "owner@example.test", dryRun: true })),
			env(database, { email: mail.binding }),
		)
		expect(response.status).toBe(400)
		expect(await bodyOf(response)).toEqual({ error: "test_to_with_dry_run" })
		expect(mail.sent).toEqual([])
	})

	it("sends one email per language with its template, headers and postal address", async () => {
		const database = migratedSqlite()
		insertUser(database, "english", "english@example.test")
		insertConsent(database, { id: "c-en", userId: "english", optedIn: true, language: "en" })
		insertUser(database, "thai", "thai@example.test")
		insertConsent(database, { id: "c-th", userId: "thai", optedIn: true, language: "th" })
		const mail = mailbox()

		const response = await handleMarketingSend(
			sendRequest(payload()),
			env(database, { email: mail.binding }),
		)
		expect(response.status).toBe(200)
		expect(await bodyOf(response)).toEqual({
			mode: "live",
			updateId: "2026-12-update",
			recipientCount: 2,
			sentCount: 2,
			failedCount: 0,
		})
		const byAddress = new Map(mail.sent.map((message) => [message.to, message]))
		const english = byAddress.get("english@example.test")
		const thai = byAddress.get("thai@example.test")
		expect(english?.subject).toBe(EN.subject)
		expect(thai?.subject).toBe(TH.subject)
		for (const message of [english, thai]) {
			expect(message?.from).toEqual({
				name: "Trajectonomics",
				email: "release@updates.trajectonomics.com",
			})
			expect(message?.replyTo).toBe("hello@trajectonomics.com")
			expect(message?.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click")
			expect(message?.headers?.["List-Unsubscribe"]).toMatch(
				/^<https:\/\/auth\.example\.test\/api\/marketing\/unsubscribe\?t=/,
			)
			expect(message?.text).toContain(POSTAL)
			expect(message?.html).toContain(POSTAL)
		}
		expect(english?.text).toContain("/unsubscribe/?t=")
		expect(thai?.text).toContain("/th/unsubscribe/?t=")
		expect(sendRows(database)).toEqual([{ id: "2026-12-update" }])
	})
})
