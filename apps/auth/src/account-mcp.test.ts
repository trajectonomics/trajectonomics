import { describe, expect, it } from "bun:test"
import type { Fetcher } from "@cloudflare/workers-types"
import { request, sessionCookie } from "./oauth/account-api-auth"
import { insertUser } from "./oauth/account-api-fixtures"
import { postJson, TEST_BASE_URL, testAuth } from "./oauth/test-auth"

const USER = "user-a"
const SECRET = "s".repeat(40)

type Row = {
	accountId: string
	tokenHash: string
	issuedAt: number
	expiresAt: number
	revokedAt: number | null
	lastUsedAt: number | null
}
type Event = { accountId: string; kind: string; at: number }
type Init = { method?: string; headers?: Record<string, string>; body?: string }

/** The MCP admin contract as a stand-in: hashes register, revoke, and read back without them. */
class FakeMcp {
	readonly rows = new Map<string, Row>()
	readonly events: Event[] = []

	constructor(readonly seen: { readonly bodies: string[] }) {}

	fetch(input: string, init?: Init): Promise<Response> {
		if (init?.headers?.["authorization"] !== `Bearer ${SECRET}`)
			return Promise.resolve(json(401, { error: "unauthorized" }))
		const body = init?.body === undefined ? {} : (JSON.parse(init.body) as Record<string, unknown>)
		this.seen.bodies.push(init?.body ?? "")
		const accountId = String(
			body["accountId"] ?? new URL(input).searchParams.get("accountId") ?? "",
		)
		if (init?.method === "POST") return Promise.resolve(this.register(accountId, body))
		if (init?.method === "DELETE") return Promise.resolve(this.revoke(accountId, body))
		return Promise.resolve(this.status(accountId))
	}

	register(accountId: string, body: Record<string, unknown>): Response {
		this.revokeActive(accountId, Number(body["issuedAt"]))
		this.rows.set(String(body["tokenHash"]), {
			accountId,
			tokenHash: String(body["tokenHash"]),
			issuedAt: Number(body["issuedAt"]),
			expiresAt: Number(body["expiresAt"]),
			revokedAt: null,
			lastUsedAt: null,
		})
		this.events.push({ accountId, kind: "issued", at: Number(body["issuedAt"]) })
		return json(201, { ok: true })
	}

	revoke(accountId: string, body: Record<string, unknown>): Response {
		const revoked = this.revokeActive(accountId, Number(body["at"]))
		return json(200, { revoked })
	}

	status(accountId: string): Response {
		const tokens = [...this.rows.values()]
			.filter((row) => row.accountId === accountId)
			.map(({ accountId: _a, tokenHash: _h, ...row }) => ({
				...row,
				active: row.revokedAt === null && row.expiresAt > Date.now(),
			}))
		return json(200, {
			tokens,
			events: this.events.filter((event) => event.accountId === accountId),
		})
	}

	revokeActive(accountId: string, at: number): boolean {
		let revoked = false
		for (const row of this.rows.values()) {
			if (row.accountId === accountId && row.revokedAt === null) {
				row.revokedAt = at
				revoked = true
			}
		}
		if (revoked) this.events.push({ accountId, kind: "revoked", at })
		return revoked
	}
}

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	})
}

function fakeMcp(seen: { readonly bodies: string[] }): Fetcher {
	const fake = new FakeMcp(seen)
	return {
		fetch: (input: string, init?: Init) => fake.fetch(input, init),
	} as unknown as Fetcher
}

async function signedIn(overrides: Parameters<typeof testAuth>[0] = {}) {
	const test = testAuth(overrides)
	insertUser(test.database, USER)
	const cookie = (await sessionCookie(test, USER)).cookie
	return { test, cookie }
}

describe("the MCP issuance endpoints", () => {
	it("refuses every method without a session", async () => {
		const { test } = await signedIn({ MCP: fakeMcp({ bodies: [] }), MCP_ADMIN_SECRET: SECRET })
		expect((await test.auth.handler(request("/account/mcp"))).status).toBe(401)
		expect((await test.auth.handler(postJson("/account/mcp", {}))).status).toBe(401)
	})

	it("reports unavailable and issues nothing without the binding and secret", async () => {
		const { test, cookie } = await signedIn()
		const status = await test.auth.handler(request("/account/mcp", { cookie }))
		expect(await status.json()).toEqual({ available: false, tokens: [], events: [] })
		const retry = await test.auth.handler(
			new Request(`${TEST_BASE_URL}/api/auth/account/mcp`, {
				method: "POST",
				headers: {
					cookie,
					origin: TEST_BASE_URL,
					"content-type": "application/json",
					"cf-connecting-ip": "127.0.0.1",
				},
				body: "{}",
			}),
		)
		expect(await retry.json()).toEqual({ available: false, tokens: [], events: [] })
	})

	it("issues a token shown once, sends only its hash, rotates and revokes", async () => {
		const seen = { bodies: [] as string[] }
		const { test, cookie } = await signedIn({ MCP: fakeMcp(seen), MCP_ADMIN_SECRET: SECRET })
		const post = () =>
			test.auth.handler(
				new Request(`${TEST_BASE_URL}/api/auth/account/mcp`, {
					method: "POST",
					headers: {
						cookie,
						origin: TEST_BASE_URL,
						"content-type": "application/json",
						"cf-connecting-ip": "127.0.0.1",
					},
					body: "{}",
				}),
			)

		const first = await post()
		expect(first.headers.get("cache-control")).toBe("no-store")
		const firstBody = (await first.json()) as {
			available: boolean
			token?: string
			tokens: { active: boolean }[]
		}
		expect(firstBody.available).toBe(true)
		expect(firstBody.token).toMatch(/^mcp_[A-Za-z0-9_-]{43}$/)
		expect(firstBody.tokens).toHaveLength(1)
		expect(firstBody.tokens[0]?.active).toBe(true)
		// The plaintext crossed only to this response: the MCP server saw its hash alone.
		expect(seen.bodies.join("\n")).not.toContain(firstBody.token ?? "")
		expect(seen.bodies.join("\n")).toContain('"tokenHash":"')

		const statusText = await (await test.auth.handler(request("/account/mcp", { cookie }))).text()
		expect(statusText).not.toContain(firstBody.token ?? "")

		const second = (await (await post()).json()) as {
			token?: string
			tokens: { active: boolean }[]
		}
		expect(second.token).not.toBe(firstBody.token)
		expect(second.tokens.filter((token) => token.active)).toHaveLength(1)

		const revoked = await test.auth.handler(
			new Request(`${TEST_BASE_URL}/api/auth/account/mcp`, {
				method: "DELETE",
				headers: {
					cookie,
					origin: TEST_BASE_URL,
					"content-type": "application/json",
					"cf-connecting-ip": "127.0.0.1",
				},
			}),
		)
		const revokedBody = (await revoked.json()) as {
			tokens: { active: boolean }[]
			events: { kind: string }[]
		}
		expect(revokedBody.tokens.every((token) => !token.active)).toBe(true)
		expect(revokedBody.events.map((event) => event.kind)).toEqual([
			"issued",
			"revoked",
			"issued",
			"revoked",
		])
	})
})
