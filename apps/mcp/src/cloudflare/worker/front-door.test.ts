import { describe, expect, test } from "bun:test"
import { MemoryTokenIndex } from "../../sync/memory-store"
import { tokenHashOf } from "../../sync/token-index"
import type { Env } from "./env"
import { serveFrontDoor } from "./front-door"
import { serveTokenRequest } from "./token-http"

const PERSON = "acc-person"
const ADMIN_SECRET = "a".repeat(48)
const ISSUED = `mcp_${"i".repeat(43)}`
const HASH = tokenHashOf(ISSUED)

type Stub = { fetch(request: Request): Promise<Response> }

/**
 * The hosted seam without a Workers runtime: the `TOKENS` namespace's stub answers through the
 * token object's own routing (`token-http.ts`) over a memory index, and the `ACCOUNTS` stub
 * records who the front door resolved, then answers. Regression coverage for the DELETE
 * translation: the public revoke is a DELETE, the object protocol is POST (auth ADR 0013).
 */
function envWith(
	index: MemoryTokenIndex,
	seen: { account?: string | undefined },
	admin = true,
): Env {
	const accounts: Stub = {
		fetch: (request) => {
			seen.account = request.headers.get("x-mcp-account") ?? undefined
			return Promise.resolve(new Response("{}", { status: 200 }))
		},
	}
	const tokens: Stub = {
		fetch: (request) => serveTokenRequest(index, request),
	}
	const namespace = (stub: Stub): unknown => ({
		idFromName: (name: string) => name,
		get: () => stub,
	})
	return {
		ACCOUNTS: namespace(accounts) as Env["ACCOUNTS"],
		TOKENS: namespace(tokens) as Env["TOKENS"],
		MCP_RELAY_URL: "https://sync.trajectonomics.com",
		MCP_RELAY_AUTH: "platform",
		MCP_RELAY_TOKEN: "relay-token-for-tests",
		MCP_ACCOUNT_ID: "traj-mcp",
		MCP_IDENTITY_X25519_HEX: "ab".repeat(32),
		MCP_IDENTITY_ED25519_SEED_HEX: "cd".repeat(32),
		MCP_TOKENS: `${PERSON}=operator-token-for-tests-1234567890`,
		...(admin ? { MCP_ADMIN_SECRET: ADMIN_SECRET } : {}),
	} as Env
}

function adminCall(
	env: Env,
	method: string,
	body?: unknown,
	secret: string = ADMIN_SECRET,
): Promise<Response> {
	const url =
		method === "GET"
			? `https://mcp.test/admin/mcp-token?accountId=${PERSON}`
			: "https://mcp.test/admin/mcp-token"
	return serveFrontDoor(
		new Request(url, {
			method,
			headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
			...(method === "GET" || body === undefined ? {} : { body: JSON.stringify(body) }),
		}),
		env,
	)
}

async function statusOf(body: unknown): Promise<{ tokens: { active: boolean }[] }> {
	return body as { tokens: { active: boolean }[] }
}

describe("the hosted front door's issued-token admin routes", () => {
	test("register, status, DELETE revoke and status again, through the front door", async () => {
		const seen: { account?: string | undefined } = {}
		const env = envWith(new MemoryTokenIndex(), seen)
		const now = Date.now()

		const registered = await adminCall(env, "POST", {
			accountId: PERSON,
			tokenHash: HASH,
			issuedAt: now - 1000,
			expiresAt: now + 100_000,
		})
		expect(registered.status).toBe(201)

		const active = await adminCall(env, "GET")
		expect(active.status).toBe(200)
		const activeText = await active.text()
		expect(activeText).not.toContain(HASH)
		expect((await statusOf(JSON.parse(activeText))).tokens[0]?.active).toBe(true)

		const revoked = await adminCall(env, "DELETE", { accountId: PERSON, at: now })
		expect(revoked.status).toBe(200)
		expect(await revoked.json()).toEqual({ revoked: true })

		const after = await statusOf(await (await adminCall(env, "GET")).json())
		expect(after.tokens[0]?.active).toBe(false)
		expect(seen.account).toBeUndefined()
	})

	test("an issued token authenticates at the front door, and a revoked one does not", async () => {
		const seen: { account?: string | undefined } = {}
		const env = envWith(new MemoryTokenIndex(), seen)
		const now = Date.now()
		await adminCall(env, "POST", {
			accountId: PERSON,
			tokenHash: HASH,
			issuedAt: now - 1000,
			expiresAt: now + 100_000,
		})
		const call = () =>
			serveFrontDoor(
				new Request("https://mcp.test/mcp", {
					method: "POST",
					headers: { authorization: `Bearer ${ISSUED}` },
				}),
				env,
			)
		expect((await call()).status).toBe(200)
		expect(seen.account).toBe(PERSON)

		await adminCall(env, "DELETE", { accountId: PERSON, at: now })
		expect((await call()).status).toBe(401)
	})

	test("other methods are refused, a wrong secret refuses, and no secret is unavailable", async () => {
		const env = envWith(new MemoryTokenIndex(), {})
		expect((await adminCall(env, "PUT", {})).status).toBe(405)
		expect((await adminCall(env, "DELETE", { accountId: PERSON, at: 1 }, "wrong")).status).toBe(401)
		const unconfigured = envWith(new MemoryTokenIndex(), {}, false)
		expect((await adminCall(unconfigured, "DELETE", { accountId: PERSON, at: 1 })).status).toBe(503)
	})
})
