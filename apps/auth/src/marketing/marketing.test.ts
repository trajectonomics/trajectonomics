import { describe, expect, it } from "bun:test"
import { migratedSqlite } from "../oauth/sqlite-d1"
import {
	bodyOf,
	consentRows,
	env,
	insertConsent,
	insertUser,
	mailbox,
	NOW,
	payload,
	sendRequest,
	sendRows,
	TH,
} from "./marketing-fixtures"
import { handleMarketingSend } from "./send"

describe("POST /api/marketing/send", () => {
	it("refuses a bad or missing bearer before it reads the body", async () => {
		const database = migratedSqlite()
		const test = env(database)
		expect((await handleMarketingSend(sendRequest(payload(), ""), test)).status).toBe(401)
		expect((await handleMarketingSend(sendRequest(payload(), "Bearer wrong"), test)).status).toBe(
			401,
		)
	})

	it("answers 503 when either secret is missing", async () => {
		const database = migratedSqlite()
		const noSend = env(database, { MARKETING_SEND_SECRET: "" })
		expect((await handleMarketingSend(sendRequest(payload()), noSend)).status).toBe(503)
		const noUnsubscribe = env(database, { MARKETING_UNSUBSCRIBE_SECRET: "" })
		expect((await handleMarketingSend(sendRequest(payload()), noUnsubscribe)).status).toBe(503)
	})

	it("counts only an opted-in, still-open, non-empty address", async () => {
		const database = migratedSqlite()
		insertUser(database, "included")
		insertConsent(database, { id: "c1", userId: "included", optedIn: true })
		insertUser(database, "withdrawn")
		insertConsent(database, { id: "c2", userId: "withdrawn", optedIn: true, withdrawnAt: NOW })
		insertUser(database, "opted-out")
		insertConsent(database, { id: "c3", userId: "opted-out", optedIn: false })
		insertUser(database, "blank", "   ")
		insertConsent(database, { id: "c4", userId: "blank", optedIn: true })
		// A deleted account takes its consent with it through the foreign-key cascade.
		insertUser(database, "deleted")
		insertConsent(database, { id: "c5", userId: "deleted", optedIn: true })
		database.query('delete from "user" where "id" = ?').run("deleted")

		const response = await handleMarketingSend(
			sendRequest(payload({ dryRun: true })),
			env(database),
		)
		expect(response.status).toBe(200)
		expect(await bodyOf(response)).toEqual({
			mode: "dry-run",
			updateId: "2026-12-update",
			recipientCount: 1,
			eligibleCount: 1,
			maxRecipients: 100,
			languages: { en: 1, th: 0 },
		})
	})

	it("includes a re-opt-in and uses the newest answer", async () => {
		const database = migratedSqlite()
		insertUser(database, "user-a")
		insertConsent(database, {
			id: "c1",
			userId: "user-a",
			optedIn: false,
			givenAt: "2026-12-01T00:00:00.000Z",
		})
		insertConsent(database, {
			id: "c2",
			userId: "user-a",
			optedIn: true,
			givenAt: "2026-12-02T00:00:00.000Z",
		})
		const response = await handleMarketingSend(
			sendRequest(payload({ dryRun: true })),
			env(database),
		)
		expect(await bodyOf(response)).toMatchObject({ recipientCount: 1 })
	})

	it("breaks a same-millisecond tie on the higher consent id", async () => {
		const database = migratedSqlite()
		insertUser(database, "user-a")
		insertConsent(database, { id: "c-a", userId: "user-a", optedIn: true })
		insertConsent(database, { id: "c-b", userId: "user-a", optedIn: false })
		insertUser(database, "user-b")
		insertConsent(database, { id: "c-c", userId: "user-b", optedIn: false })
		insertConsent(database, { id: "c-d", userId: "user-b", optedIn: true })

		const response = await handleMarketingSend(
			sendRequest(payload({ dryRun: true })),
			env(database),
		)
		expect(await bodyOf(response)).toMatchObject({ recipientCount: 1 })
	})

	it("returns 409 for a duplicate update id and sends nothing", async () => {
		const database = migratedSqlite()
		insertUser(database, "user-a")
		insertConsent(database, { id: "c1", userId: "user-a", optedIn: true })
		database
			.query(
				'insert into "marketingSend" ("id","startedAt","completedAt","recipientCount","sentCount","failedCount") values (?,?,?,?,?,?)',
			)
			.run("2026-12-update", NOW, NOW, 1, 1, 0)
		const mail = mailbox()
		const response = await handleMarketingSend(
			sendRequest(payload()),
			env(database, { email: mail.binding }),
		)
		expect(response.status).toBe(409)
		expect(await bodyOf(response)).toEqual({ error: "update_already_sent" })
		expect(mail.sent).toEqual([])
	})

	it("deletes the ledger row when nothing was delivered, so the retry works", async () => {
		const database = migratedSqlite()
		insertUser(database, "user-a")
		insertConsent(database, { id: "c1", userId: "user-a", optedIn: true })
		const mail = mailbox()
		mail.setFailing(true)
		const first = await handleMarketingSend(
			sendRequest(payload()),
			env(database, { email: mail.binding }),
		)
		expect(first.status).toBe(502)
		expect(sendRows(database)).toEqual([])

		mail.setFailing(false)
		const retried = await handleMarketingSend(
			sendRequest(payload()),
			env(database, { email: mail.binding }),
		)
		expect(retried.status).toBe(200)
		expect(await bodyOf(retried)).toMatchObject({ sentCount: 1, failedCount: 0 })
		expect(mail.sent).toHaveLength(1)
	})

	it("sends a test mail without touching D1 or the ledger", async () => {
		const database = migratedSqlite()
		const mail = mailbox()
		const response = await handleMarketingSend(
			sendRequest(payload({ testTo: "owner@example.test", testLanguage: "th" })),
			env(database, { email: mail.binding }),
		)
		expect(response.status).toBe(200)
		expect(await bodyOf(response)).toEqual({ mode: "test", to: "owner@example.test", sent: 1 })
		expect(mail.sent).toHaveLength(1)
		expect(mail.sent[0]?.subject).toBe(TH.subject)
		expect(sendRows(database)).toEqual([])
		expect(consentRows(database)).toEqual([])
	})

	it("requires a postal address and a configured mailbox", async () => {
		const database = migratedSqlite()
		insertUser(database, "user-a")
		insertConsent(database, { id: "c1", userId: "user-a", optedIn: true })
		const withoutPostal = await handleMarketingSend(
			sendRequest(payload()),
			env(database, { MARKETING_POSTAL_ADDRESS: "" }),
		)
		expect(withoutPostal.status).toBe(400)
		expect(await bodyOf(withoutPostal)).toEqual({ error: "missing_postal_address" })
		const withoutEmail = await handleMarketingSend(sendRequest(payload()), env(database))
		expect(withoutEmail.status).toBe(503)
		expect(await bodyOf(withoutEmail)).toEqual({ error: "email_unavailable" })
	})

	it("allows only POST", async () => {
		const database = migratedSqlite()
		const response = await handleMarketingSend(
			new Request("https://auth.example.test/api/marketing/send", { method: "GET" }),
			env(database),
		)
		expect(response.status).toBe(405)
		expect(response.headers.get("cache-control")).toBe("no-store")
	})
})
