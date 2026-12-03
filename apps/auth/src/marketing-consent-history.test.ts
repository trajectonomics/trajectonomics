import { describe, expect, it } from "bun:test"
import { request, sessionCookie } from "./oauth/account-api-auth"
import { insertUser, NOW } from "./oauth/account-api-fixtures"
import { testAuth } from "./oauth/test-auth"

describe("GET /marketing-consent/history", () => {
	it("returns every row, newest first, past the adapter's hundred-row page", async () => {
		const test = testAuth()
		insertUser(test.database, "user-a")
		const first = new Date(NOW - 105 * 3_600_000)
		const statement = test.database.query(
			'insert into "marketingConsent" ("id","userId","optedIn","wordingVersion","source","language","givenAt","withdrawnAt") values (?,?,?,?,?,?,?,?)',
		)
		for (let index = 0; index < 105; index += 1) {
			statement.run(
				`marketing-${String(index).padStart(3, "0")}`,
				"user-a",
				1,
				"2026-11-27",
				"account",
				"en",
				new Date(first.getTime() + index * 3_600_000).toISOString(),
				null,
			)
		}
		const session = await sessionCookie(test, "user-a")

		const response = await test.auth.handler(
			request("/marketing-consent/history", { cookie: session.cookie }),
		)
		const body = (await response.json()) as {
			history: Array<{ givenAt: string; optedIn: boolean }>
		}

		expect(response.status).toBe(200)
		expect(body.history).toHaveLength(105)
		expect(body.history[0]?.givenAt).toBe(new Date(first.getTime() + 104 * 3_600_000).toISOString())
		expect(body.history[104]?.givenAt).toBe(first.toISOString())
	})

	it("refuses a request without a session", async () => {
		const test = testAuth()

		const response = await test.auth.handler(request("/marketing-consent/history"))

		expect(response.status).toBe(401)
	})
})
