import { describe, expect, it } from "bun:test"
import type { Fetcher } from "@cloudflare/workers-types"
import { verifyJWT } from "better-auth/plugins/jwt"
import { RELAY_AUDIENCE } from "./core/resources"
import { entry, KEYS, SPACE, WRITER_A } from "./core/sync-fixtures"
import { jwtPluginOptions } from "./jwt-options"
import { request, sessionCookie } from "./oauth/account-api-auth"
import { insertUser } from "./oauth/account-api-fixtures"
import { TEST_BASE_URL, testAuth } from "./oauth/test-auth"

const USER = "user-a"

/** The signed-in person owns the space and has added one writer, as a relay log would hold them. */
const LOG = [
	entry(0, "genesis", USER, { account_id: USER, public_keys: KEYS }),
	entry(1, "add", USER, {
		account_id: WRITER_A,
		history: "all",
		public_keys: KEYS,
		role: "writer",
	}),
]

/** What the fake relay saw of the platform token the Worker sent it. */
type Seen = { sub?: string; lifetime?: number; token?: string }

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	})
}

/**
 * A relay stand-in that verifies the platform token the way the relay does: the platform's own key
 * set, the relay's issuer and audience, and the life of the token. A refused token gets a 401.
 */
function relayAnswering(answer: (path: string) => Response, seen: Seen): Fetcher {
	return {
		fetch: async (input: string, init?: { headers?: Record<string, string> }) => {
			const token = (init?.headers?.["authorization"] ?? "").replace(/^Bearer /, "")
			const claims = await verifyJWT(
				token,
				jwtPluginOptions({ baseURL: TEST_BASE_URL, audience: RELAY_AUDIENCE }),
			)
			if (claims === null) return json(401, { error: "unauthorized" })
			seen.sub = claims.sub
			seen.token = token
			seen.lifetime = Number(claims.exp) - Number(claims.iat)
			const url = new URL(input)
			return answer(`${url.pathname}${url.search}`)
		},
	} as unknown as Fetcher
}

/** The relay's answers for a person who owns one space with one writer in it. */
function ownedSpace(path: string): Response {
	if (path === "/v1/me") {
		return json(200, {
			account_id: USER,
			generation: 1,
			keys: null,
			keys_held: false,
			spaces: [{ space_id: SPACE, role: "owner" }],
		})
	}
	if (path === `/v1/spaces/${SPACE}/log`) {
		// The envelopes are the relay's sealed keys for the caller; the answer must never carry them.
		const envelopes = [{ recipient: USER, sealed: "ab".repeat(16) }]
		return json(200, { entries: LOG, envelopes, more: false })
	}
	return json(404, { error: "not-found" })
}

async function sessionFor(test: ReturnType<typeof testAuth>): Promise<string> {
	insertUser(test.database, USER)
	return (await sessionCookie(test, USER)).cookie
}

describe("GET /account/sync", () => {
	it("refuses a request without a session", async () => {
		const seen: Seen = {}
		const test = testAuth({ RELAY: relayAnswering(ownedSpace, seen) })
		const response = await test.auth.handler(request("/account/sync"))
		expect(response.status).toBe(401)
		expect(seen.token).toBeUndefined()
	})

	it("answers unavailable, and never caches it, when no relay is bound", async () => {
		const test = testAuth()
		const cookie = await sessionFor(test)
		const response = await test.auth.handler(request("/account/sync", { cookie }))
		expect(response.status).toBe(200)
		expect(response.headers.get("cache-control")).toBe("no-store")
		expect(await response.json()).toEqual({ available: false, spaces: [] })
	})

	it("reads the signed-in person's spaces with a short token only the platform signs", async () => {
		const seen: Seen = {}
		const test = testAuth({ RELAY: relayAnswering(ownedSpace, seen) })
		const cookie = await sessionFor(test)
		const response = await test.auth.handler(request("/account/sync", { cookie }))
		expect(response.status).toBe(200)
		expect(response.headers.get("cache-control")).toBe("no-store")
		expect(await response.json()).toEqual({
			available: true,
			accountId: USER,
			spaces: [
				{
					spaceId: SPACE,
					role: "owner",
					deleted: false,
					readable: true,
					members: [
						{ accountId: USER, role: "owner" },
						{ accountId: WRITER_A, role: "writer" },
					],
				},
			],
		})
		expect(seen.sub).toBe(USER)
		expect(seen.lifetime).toBe(900)
	})

	it("names account ids and roles only: no token, no envelope and no key reaches the page", async () => {
		const seen: Seen = {}
		const test = testAuth({ RELAY: relayAnswering(ownedSpace, seen) })
		const cookie = await sessionFor(test)
		const text = await (await test.auth.handler(request("/account/sync", { cookie }))).text()
		expect(seen.token).toBeString()
		expect(text).not.toContain(seen.token ?? "")
		for (const word of ["envelope", "sealed", "public_keys", "ed25519", "signature"]) {
			expect(text).not.toContain(word)
		}
	})

	it("answers unavailable when the relay fails the person's account list", async () => {
		const test = testAuth({
			RELAY: relayAnswering(() => json(500, { error: "boom" }), {}),
		})
		const cookie = await sessionFor(test)
		const response = await test.auth.handler(request("/account/sync", { cookie }))
		expect(await response.json()).toEqual({ available: false, spaces: [] })
	})

	it("answers available with no spaces for an account the relay has not admitted yet", async () => {
		const test = testAuth({
			RELAY: relayAnswering(() => json(403, { error: "closed-beta" }), {}),
		})
		const cookie = await sessionFor(test)
		const response = await test.auth.handler(request("/account/sync", { cookie }))
		expect(await response.json()).toEqual({ available: true, accountId: USER, spaces: [] })
	})
})
