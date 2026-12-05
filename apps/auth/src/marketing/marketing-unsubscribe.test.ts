import { describe, expect, it } from "bun:test"
import { signUnsubscribeToken } from "../core/marketing-unsubscribe"
import { migratedSqlite } from "../oauth/sqlite-d1"
import {
	BASE_URL,
	bodyOf,
	consentRows,
	env,
	insertConsent,
	insertUser,
	NOW,
	UNSUBSCRIBE_SECRET,
} from "./marketing-fixtures"
import { handleMarketingUnsubscribe } from "./unsubscribe"

async function token(userId: string, language: "en" | "th"): Promise<string> {
	return signUnsubscribeToken({
		userId,
		language,
		issuedAt: Date.parse(NOW),
		secret: UNSUBSCRIBE_SECRET,
	})
}

function post(value: string): Request {
	return new Request(`${BASE_URL}/api/marketing/unsubscribe`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ t: value }),
	})
}

describe("GET /api/marketing/unsubscribe", () => {
	it("redirects to the page without mutating D1", async () => {
		const database = migratedSqlite()
		insertUser(database, "user-a")
		insertConsent(database, { id: "c1", userId: "user-a", optedIn: true })
		const before = consentRows(database)
		const valid = await token("user-a", "th")

		const response = await handleMarketingUnsubscribe(
			new Request(`${BASE_URL}/api/marketing/unsubscribe?t=${encodeURIComponent(valid)}`),
			env(database),
		)
		expect(response.status).toBe(302)
		expect(response.headers.get("location")).toBe(`/th/unsubscribe/?t=${encodeURIComponent(valid)}`)
		expect(response.headers.get("cache-control")).toBe("no-store")
		expect(consentRows(database)).toEqual(before)
	})
})

describe("POST /api/marketing/unsubscribe", () => {
	it("withdraws atomically, and a second click writes no duplicate row", async () => {
		const database = migratedSqlite()
		insertUser(database, "user-a")
		insertConsent(database, { id: "c1", userId: "user-a", optedIn: true, language: "en" })
		const valid = await token("user-a", "th")

		const first = await handleMarketingUnsubscribe(post(valid), env(database))
		expect(first.status).toBe(200)
		expect(await bodyOf(first)).toEqual({ ok: true, alreadyUnsubscribed: false })
		const afterFirst = consentRows(database)
		expect(afterFirst).toEqual([
			{ source: "account", optedIn: 1 },
			{ source: "email-link", optedIn: 0 },
		])
		const closed = database
			.query('select "withdrawnAt" from "marketingConsent" where "id" = ?')
			.get("c1") as { withdrawnAt: string | null }
		expect(closed.withdrawnAt).not.toBeNull()

		const second = await handleMarketingUnsubscribe(post(valid), env(database))
		expect(second.status).toBe(200)
		expect(await bodyOf(second)).toEqual({ ok: true, alreadyUnsubscribed: true })
		expect(consentRows(database)).toEqual(afterFirst)
	})

	it("accepts the token in the query and the form body too", async () => {
		const database = migratedSqlite()
		insertUser(database, "user-a")
		insertConsent(database, { id: "c1", userId: "user-a", optedIn: true })
		const fromQuery = await handleMarketingUnsubscribe(
			new Request(
				`${BASE_URL}/api/marketing/unsubscribe?t=${encodeURIComponent(await token("user-a", "en"))}`,
				{ method: "POST" },
			),
			env(database),
		)
		expect(fromQuery.status).toBe(200)

		insertUser(database, "user-b")
		insertConsent(database, { id: "c2", userId: "user-b", optedIn: true })
		const formToken = await token("user-b", "en")
		const fromForm = await handleMarketingUnsubscribe(
			new Request(`${BASE_URL}/api/marketing/unsubscribe`, {
				method: "POST",
				headers: { "content-type": "application/x-www-form-urlencoded" },
				body: `t=${encodeURIComponent(formToken)}`,
			}),
			env(database),
		)
		expect(fromForm.status).toBe(200)
	})

	it("answers 503 without a secret and 400 for a missing or invalid token", async () => {
		const database = migratedSqlite()
		const noSecret = env(database, { MARKETING_UNSUBSCRIBE_SECRET: "" })
		expect((await handleMarketingUnsubscribe(post("anything"), noSecret)).status).toBe(503)
		expect((await handleMarketingUnsubscribe(post(""), env(database))).status).toBe(400)
		expect((await handleMarketingUnsubscribe(post("not-a-token"), env(database))).status).toBe(400)
	})

	it("is idempotent for a user already opted out and for an unknown user", async () => {
		const database = migratedSqlite()
		insertUser(database, "opted-out")
		insertConsent(database, { id: "c1", userId: "opted-out", optedIn: false })
		const optedOut = await handleMarketingUnsubscribe(
			post(await token("opted-out", "en")),
			env(database),
		)
		expect(await bodyOf(optedOut)).toEqual({ ok: true, alreadyUnsubscribed: true })

		const unknown = await handleMarketingUnsubscribe(
			post(await token("no-such-user", "en")),
			env(database),
		)
		expect(unknown.status).toBe(200)
		expect(await bodyOf(unknown)).toEqual({ ok: true, alreadyUnsubscribed: true })
		expect(consentRows(database)).toEqual([{ source: "account", optedIn: 0 }])
	})

	it("answers 405 to another method, with no-store", async () => {
		const database = migratedSqlite()
		const response = await handleMarketingUnsubscribe(
			new Request(`${BASE_URL}/api/marketing/unsubscribe`, { method: "DELETE" }),
			env(database),
		)
		expect(response.status).toBe(405)
		expect(response.headers.get("cache-control")).toBe("no-store")
	})
})
