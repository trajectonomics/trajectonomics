import { describe, expect, test } from "bun:test"
import { MemoryStore, MemoryTokenIndex } from "../sync/memory-store"
import { tokenHashOf } from "../sync/token-index"
import { configFrom } from "./config"
import { createFetchHandler } from "./handler"
import { systemRandom } from "./random"

const PERSON = "acc-person"
const TOKEN = "t".repeat(40)
const SPACE_ID = "a".repeat(32)
const ADMIN_SECRET = "a".repeat(48)
const ISSUED = `mcp_${"i".repeat(43)}`

function handlerWith(overrides: { tokenIndex?: MemoryTokenIndex; admin?: boolean } = {}): {
	handler: ReturnType<typeof createFetchHandler>
} {
	const parsed = configFrom({
		MCP_RELAY_URL: "https://sync.trajectonomics.com",
		MCP_RELAY_AUTH: "platform",
		MCP_RELAY_TOKEN: "relay-token-for-tests",
		MCP_ACCOUNT_ID: "traj-mcp",
		MCP_IDENTITY_X25519_HEX: "ab".repeat(32),
		MCP_IDENTITY_ED25519_SEED_HEX: "cd".repeat(32),
		MCP_TOKENS: `${PERSON}=${TOKEN}`,
		...(overrides.admin === true ? { MCP_ADMIN_SECRET: ADMIN_SECRET } : {}),
	})
	if (!parsed.ok) throw new Error(parsed.errors.join(", "))
	const store = new MemoryStore(new Map([[PERSON, [SPACE_ID]]]))
	return {
		handler: createFetchHandler({
			config: parsed.config,
			store,
			random: systemRandom,
			now: () => 1234,
			...(overrides.tokenIndex === undefined ? {} : { tokenIndex: overrides.tokenIndex }),
		}),
	}
}

describe("issued tokens", () => {
	const admin = (
		handler: ReturnType<typeof createFetchHandler>,
		method: string,
		body?: unknown,
		secret: string = ADMIN_SECRET,
	): Promise<Response> =>
		handler(
			new Request("https://mcp.test/admin/mcp-token", {
				method,
				headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
				...(method === "GET" || body === undefined ? {} : { body: JSON.stringify(body) }),
			}),
		)

	const registerBody = (expiresAt = 10_000): unknown => ({
		accountId: PERSON,
		tokenHash: tokenHashOf(ISSUED),
		issuedAt: 1000,
		expiresAt,
	})

	const toolsList = (handler: ReturnType<typeof createFetchHandler>): Promise<Response> =>
		handler(
			new Request("https://mcp.test/mcp", {
				method: "POST",
				headers: { authorization: `Bearer ${ISSUED}`, "content-type": "application/json" },
				body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
			}),
		)

	test("the admin endpoint refuses without the secret, and answers unavailable unconfigured", async () => {
		const unconfigured = handlerWith({ tokenIndex: new MemoryTokenIndex() })
		expect((await admin(unconfigured.handler, "GET")).status).toBe(503)
		const { handler } = handlerWith({ tokenIndex: new MemoryTokenIndex(), admin: true })
		expect((await admin(handler, "POST", registerBody(), "wrong-secret")).status).toBe(401)
		expect((await admin(handler, "POST", { nope: true })).status).toBe(400)
	})

	test("a registered token authenticates, its status hides the hash, and a revoke refuses it", async () => {
		const index = new MemoryTokenIndex()
		const { handler } = handlerWith({ tokenIndex: index, admin: true })
		expect((await admin(handler, "POST", registerBody())).status).toBe(201)
		expect((await toolsList(handler)).status).toBe(200)

		// The status read names the account in its query.
		expect((await admin(handler, "GET")).status).toBe(400)
		const named = await handler(
			new Request(`https://mcp.test/admin/mcp-token?accountId=${PERSON}`, {
				method: "GET",
				headers: { authorization: `Bearer ${ADMIN_SECRET}` },
			}),
		)
		const text = await named.text()
		expect(text).not.toContain(tokenHashOf(ISSUED))
		const body = JSON.parse(text) as {
			tokens: { active: boolean }[]
			events: { kind: string }[]
		}
		expect(body.tokens).toHaveLength(1)
		expect(body.tokens[0]?.active).toBe(true)
		expect(body.events.map((event) => event.kind)).toEqual(["issued"])

		const revoked = await admin(handler, "DELETE", { accountId: PERSON, at: 2000 })
		expect(((await revoked.json()) as { revoked: boolean }).revoked).toBe(true)
		expect((await toolsList(handler)).status).toBe(401)
	})

	test("an expired issued token refuses, and issuing again revokes the token it replaces", async () => {
		const index = new MemoryTokenIndex()
		const { handler } = handlerWith({ tokenIndex: index, admin: true })
		await admin(handler, "POST", registerBody(1100))
		// now() is 1234 in these tests, past the 1100 expiry.
		expect((await toolsList(handler)).status).toBe(401)

		await admin(handler, "POST", registerBody(10_000))
		const rows = await index.issuedOf(PERSON)
		expect(rows).toHaveLength(2)
		expect(rows[0]?.revokedAt).toBeNull()
	})
})
