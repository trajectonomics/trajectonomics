import { describe, expect, test } from "bun:test"
import {
	formatClock,
	formatInviteLink,
	type LogState,
	type RecordState,
} from "@trajectonomics/sync-core"
import { MemoryStore } from "../sync/memory-store"
import { freshSpace, type SpaceState } from "../sync/store"
import { configFrom } from "./config"
import { createFetchHandler } from "./handler"
import { systemRandom } from "./random"

const PERSON = "acc-person"
const TOKEN = "t".repeat(40)
const SPACE_ID = "a".repeat(32)
const CLOCK = formatClock({ ms: 1, counter: 0, device: "0123456789abcdef" })

function seededState(): SpaceState {
	const fields: RecordState["fields"] = {
		name: ["Kasikorn", CLOCK],
		type: ["asset", CLOCK],
		currency: ["THB", CLOCK],
		archived: [false, CLOCK],
		deleted: [false, CLOCK],
	}
	const log: LogState = {
		space_id: SPACE_ID,
		owner: PERSON,
		epoch: 1,
		n: 0,
		head: "00".repeat(32),
		members: [
			{
				account_id: PERSON,
				role: "owner",
				public_keys: { x25519: "aa", ed25519: "bb" },
				vouchedBy: PERSON,
			},
		],
		commitments: [],
		rotationPending: [],
	}
	return {
		...freshSpace(SPACE_ID),
		log,
		wasMember: true,
		records: [{ type: "ledger.account", id: "wallet-1", fields }],
	}
}

function handlerWith(overrides: { fetchFn?: typeof fetch; state?: SpaceState } = {}): {
	handler: ReturnType<typeof createFetchHandler>
	store: MemoryStore
} {
	const parsed = configFrom({
		MCP_RELAY_URL: "https://sync.trajectonomics.com",
		MCP_RELAY_AUTH: "platform",
		MCP_RELAY_TOKEN: "relay-token-for-tests",
		MCP_ACCOUNT_ID: "traj-mcp",
		MCP_IDENTITY_X25519_HEX: "ab".repeat(32),
		MCP_IDENTITY_ED25519_SEED_HEX: "cd".repeat(32),
		MCP_TOKENS: `${PERSON}=${TOKEN}`,
	})
	if (!parsed.ok) throw new Error(parsed.errors.join(", "))
	const store = new MemoryStore(new Map([[PERSON, [SPACE_ID]]]))
	const state = overrides.state ?? seededState()
	const handler = createFetchHandler({
		config: parsed.config,
		store,
		random: systemRandom,
		now: () => 1234,
		...(overrides.fetchFn === undefined ? {} : { fetchFn: overrides.fetchFn }),
		syncSpaceFn: async () => state,
	})
	return { handler, store }
}

const rpc = async (
	handler: ReturnType<typeof createFetchHandler>,
	method: string,
	params?: unknown,
): Promise<Response> =>
	handler(
		new Request("https://mcp.test/mcp", {
			method: "POST",
			headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
			body: JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method,
				...(params === undefined ? {} : { params }),
			}),
		}),
	)

describe("the MCP endpoint", () => {
	test("healthz needs no token, and /mcp refuses without one", async () => {
		const { handler } = handlerWith()
		const health = await handler(new Request("https://mcp.test/healthz"))
		expect(health.status).toBe(200)
		const bare = await handler(new Request("https://mcp.test/mcp", { method: "POST", body: "{}" }))
		expect(bare.status).toBe(401)
	})

	test("initialize negotiates the protocol version", async () => {
		const { handler } = handlerWith()
		const reply = await rpc(handler, "initialize", { protocolVersion: "2025-03-26" })
		const body = (await reply.json()) as {
			result: { protocolVersion: string; serverInfo: { name: string } }
		}
		expect(body.result.protocolVersion).toBe("2025-03-26")
		expect(body.result.serverInfo.name).toBe("openjot-mcp")
	})

	test("a notification is accepted silently", async () => {
		const { handler } = handlerWith()
		const reply = await handler(
			new Request("https://mcp.test/mcp", {
				method: "POST",
				headers: { authorization: `Bearer ${TOKEN}` },
				body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
			}),
		)
		expect(reply.status).toBe(202)
	})

	test("tools/list and a tool call answer from the synced state", async () => {
		const { handler } = handlerWith()
		const list = (await (await rpc(handler, "tools/list")).json()) as {
			result: { tools: { name: string }[] }
		}
		expect(list.result.tools.map((tool) => tool.name)).toContain("wallet_balances")
		const call = (await (
			await rpc(handler, "tools/call", { name: "wallet_balances", arguments: {} })
		).json()) as {
			result: { structuredContent: { balances: { balance: string }[] }; isError: boolean }
		}
		expect(call.result.isError).toBe(false)
		expect(call.result.structuredContent.balances).toEqual([
			expect.objectContaining({ balance: "0.00" }),
		])
	})

	test("an ungranted space_id is a tool error, not a leak", async () => {
		const { handler } = handlerWith()
		const call = (await (
			await rpc(handler, "tools/call", {
				name: "wallet_balances",
				arguments: { space_id: "b".repeat(32) },
			})
		).json()) as {
			result: { isError: boolean; content: { text: string }[] }
		}
		expect(call.result.isError).toBe(true)
		expect(call.result.content[0]?.text).toContain("not granted")
	})
})

describe("the invite setup", () => {
	const linkWith = (relay?: string): string =>
		formatInviteLink({
			spaceId: SPACE_ID,
			genesisHash: new Uint8Array(32).fill(3),
			inviter: "acc-owner",
			secret: new Uint8Array(32).fill(7),
			...(relay === undefined ? {} : { relay }),
		})

	test("a matching invite joins the space and records the grant", async () => {
		const seen: string[] = []
		const fetchFn = (async (url: string | Request | URL) => {
			seen.push(String(url))
			return new Response(JSON.stringify({ status: "pending" }), { status: 200 })
		}) as typeof fetch
		const { handler, store } = handlerWith({ fetchFn })
		const reply = await handler(
			new Request("https://mcp.test/setup/invite", {
				method: "POST",
				headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
				body: JSON.stringify({ link: linkWith("https://sync.trajectonomics.com") }),
			}),
		)
		expect(reply.status).toBe(201)
		const body = (await reply.json()) as { status: string; safetyCode: string }
		expect(body.status).toBe("pending-approval")
		expect(body.safetyCode.length).toBeGreaterThan(0)
		expect(seen[0]).toContain(`/v1/spaces/${SPACE_ID}/invites/`)
		expect(await store.grantsOf(PERSON)).toContain(SPACE_ID)
	})

	test("an invite for another relay is refused before any join request", async () => {
		const { handler } = handlerWith()
		const reply = await handler(
			new Request("https://mcp.test/setup/invite", {
				method: "POST",
				headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
				body: JSON.stringify({ link: linkWith("https://relay.example.com") }),
			}),
		)
		expect(reply.status).toBe(400)
		const body = (await reply.json()) as { error: string }
		expect(body.error).toBe("relay-mismatch")
	})
})
