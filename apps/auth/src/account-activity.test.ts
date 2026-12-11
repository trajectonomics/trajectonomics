import { describe, expect, it } from "bun:test"
import type { Fetcher } from "@cloudflare/workers-types"
import { request, sessionCookie } from "./oauth/account-api-auth"
import { insertUser } from "./oauth/account-api-fixtures"
import { testAuth } from "./oauth/test-auth"

const USER = "user-a"

/** A status-only MCP stand-in: one issued event newer than every auth row. */
function fakeMcp(): Fetcher {
	return {
		fetch: async () =>
			new Response(
				JSON.stringify({
					tokens: [],
					events: [{ kind: "issued", at: Date.parse("2027-01-01T00:00:00.000Z") }],
				}),
				{ status: 200, headers: { "content-type": "application/json" } },
			),
	} as unknown as Fetcher
}

describe("GET /account/activity", () => {
	it("refuses a request without a session", async () => {
		const test = testAuth()
		expect((await test.auth.handler(request("/account/activity"))).status).toBe(401)
	})

	it("merges sign-ins, grants, consent answers and MCP events newest first", async () => {
		const test = testAuth({ MCP: fakeMcp(), MCP_ADMIN_SECRET: "s".repeat(40) })
		insertUser(test.database, USER)
		const cookie = (await sessionCookie(test, USER)).cookie
		test.database.run(
			'insert into "oauthConsent" ("id","clientId","userId","scopes","createdAt","updatedAt") values (?, ?, ?, ?, ?, ?)',
			["consent-1", "openjot", USER, "[]", "2026-06-01T00:00:00.000Z", "2026-06-01T00:00:00.000Z"],
		)
		test.database.run(
			'insert into "marketingConsent" ("id","userId","optedIn","wordingVersion","source","language","givenAt","withdrawnAt") values (?, ?, ?, ?, ?, ?, ?, ?)',
			["mc-1", USER, 1, "2026-01-01", "account", "en", "2026-02-01T00:00:00.000Z", null],
		)

		const response = await test.auth.handler(request("/account/activity", { cookie }))
		expect(response.status).toBe(200)
		expect(response.headers.get("cache-control")).toBe("no-store")
		const body = (await response.json()) as {
			events: { kind: string; at: string; detail?: string }[]
		}
		const kinds = body.events.map((event) => event.kind)
		expect(kinds).toContain("sign-in")
		expect(kinds).toContain("grant")
		expect(kinds).toContain("consent-yes")
		expect(kinds[0]).toBe("mcp-issued")
		const times = body.events.map((event) => Date.parse(event.at))
		expect(times).toEqual([...times].sort((a, b) => b - a))
		const grant = body.events.find((event) => event.kind === "grant")
		expect(grant?.detail).toBeTruthy()
	})
})
