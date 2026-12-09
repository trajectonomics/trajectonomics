import { describe, expect, it } from "bun:test"
import type { Env } from "./env"
import { BASE_URL, env, insertUser } from "./marketing/marketing-fixtures"
import { migratedSqlite } from "./oauth/sqlite-d1"
import worker from "./worker"

const ASSET_BODY = "static asset"

/** The assets binding stub: a public request that the emergency route does not claim lands here. */
function withAssets(base: Env): Env {
	return {
		...base,
		ASSETS: {
			fetch: async () =>
				new Response(ASSET_BODY, { status: 200, headers: { "content-type": "text/plain" } }),
		},
	}
}

const emergencyBody = JSON.stringify({
	kind: "kit-used",
	owner_id: "owner",
	holder_id: "holder",
	kit_name: "Desk drawer kit",
	used_at: Date.parse("2027-01-10T12:00:00.000Z"),
})

describe("the emergency route on the Worker", () => {
	it("answers POST on auth.internal, and only there", async () => {
		const database = migratedSqlite()
		insertUser(database, "owner")
		const internal = await worker.fetch(
			new Request("https://auth.internal/internal/emergency-email", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: emergencyBody,
			}),
			withAssets(env(database)),
		)
		expect(internal.status).toBe(200)
		expect(await internal.json()).toEqual({ sent: false, reason: "email-not-configured" })
		expect(internal.headers.get("x-frame-options")).not.toBeNull()
	})

	it("answers 405 for a non-POST request on auth.internal", async () => {
		const database = migratedSqlite()
		const response = await worker.fetch(
			new Request("https://auth.internal/internal/emergency-email", { method: "GET" }),
			withAssets(env(database)),
		)
		expect(response.status).toBe(405)
		expect(response.headers.get("allow")).toBe("POST")
	})

	it("does not claim the path on a public hostname, so the request falls through to the assets", async () => {
		const database = migratedSqlite()
		insertUser(database, "owner")
		const response = await worker.fetch(
			new Request(`${BASE_URL}/internal/emergency-email`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: emergencyBody,
			}),
			withAssets(env(database)),
		)
		expect(await response.text()).toBe(ASSET_BODY)
	})
})
