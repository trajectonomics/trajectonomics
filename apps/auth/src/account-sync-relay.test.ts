import { describe, expect, it } from "bun:test"
import type { Fetcher } from "@cloudflare/workers-types"
import { readSyncSpaces } from "./account-sync-relay"
import {
	add,
	entry,
	genesis,
	KEYS,
	OTHER_SPACE,
	OWNER,
	SPACE,
	WRITER_A,
} from "./core/sync-fixtures"

const BEARER = "platform-token"

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	})
}

/**
 * A relay stand-in. Each call is answered by its path and query, and recorded with its bearer
 * token, so a test can check the calls the Worker made. A `throw` stands for the binding failing.
 */
function relayAnswering(
	answer: (path: string) => Response | "throw",
	calls: string[] = [],
): Fetcher {
	return {
		fetch: async (input: string, init?: { headers?: Record<string, string> }) => {
			const url = new URL(input)
			calls.push(`${url.pathname}${url.search} ${init?.headers?.["authorization"] ?? ""}`)
			const reply = answer(`${url.pathname}${url.search}`)
			if (reply === "throw") throw new Error("the binding is down")
			return reply
		},
	} as unknown as Fetcher
}

const meWith = (...spaces: Array<{ space_id: string; role: string }>) =>
	json(200, { account_id: OWNER, generation: 1, keys: null, keys_held: false, spaces })

const LOG = `/v1/spaces/${SPACE}/log`

describe("readSyncSpaces", () => {
	it("reads each listed space's members from its log, with the bearer token on every call", async () => {
		const calls: string[] = []
		const relay = relayAnswering((path) => {
			if (path === "/v1/me") return meWith({ space_id: SPACE, role: "owner" })
			return json(200, {
				entries: [genesis(), add(1, WRITER_A, "writer")],
				envelopes: [],
				more: false,
			})
		}, calls)
		const read = await readSyncSpaces(relay, BEARER)
		expect(read?.spaces).toEqual([
			{
				spaceId: SPACE,
				role: "owner",
				deleted: false,
				readable: true,
				members: [
					{ accountId: OWNER, role: "owner" },
					{ accountId: WRITER_A, role: "writer" },
				],
			},
		])
		expect(calls).toEqual([`/v1/me Bearer ${BEARER}`, `${LOG} Bearer ${BEARER}`])
	})

	it("reads a log page by page, each page after the last entry of the one before", async () => {
		const calls: string[] = []
		const relay = relayAnswering((path) => {
			if (path === "/v1/me") return meWith({ space_id: SPACE, role: "owner" })
			if (path === LOG) return json(200, { entries: [genesis()], more: true })
			return json(200, { entries: [add(1, WRITER_A, "writer")], more: false })
		}, calls)
		const read = await readSyncSpaces(relay, BEARER)
		expect(read?.spaces[0]?.members.map((m) => m.accountId)).toEqual([OWNER, WRITER_A])
		expect(calls.map((call) => call.split(" ")[0])).toEqual(["/v1/me", LOG, `${LOG}?after=0`])
	})

	it("marks a space its log says is deleted, and keeps the members its log replays to", async () => {
		const relay = relayAnswering((path) => {
			if (path === "/v1/me") return meWith({ space_id: SPACE, role: "owner" })
			return json(200, { entries: [genesis()], envelopes: [], more: false, notice: { at: 9 } })
		})
		const read = await readSyncSpaces(relay, BEARER)
		expect(read?.spaces[0]).toMatchObject({ deleted: true, readable: true })
	})

	it("marks a 410 for a deleted space as deleted, with no members", async () => {
		const relay = relayAnswering((path) => {
			if (path === "/v1/me") return meWith({ space_id: SPACE, role: "reader" })
			return json(410, { error: "gone", reason: "deleted" })
		})
		const read = await readSyncSpaces(relay, BEARER)
		expect(read?.spaces).toEqual([
			{ spaceId: SPACE, role: "reader", deleted: true, readable: false, members: [] },
		])
	})

	it("marks a 410 for a lapsed space as unreadable, and not as deleted", async () => {
		const relay = relayAnswering((path) => {
			if (path === "/v1/me") return meWith({ space_id: SPACE, role: "owner" })
			return json(410, { error: "gone", reason: "lapsed" })
		})
		const read = await readSyncSpaces(relay, BEARER)
		expect(read?.spaces[0]).toMatchObject({ deleted: false, readable: false })
	})

	it("keeps the other spaces when one space's log fails", async () => {
		const relay = relayAnswering((path) => {
			if (path === "/v1/me") {
				return meWith({ space_id: SPACE, role: "owner" }, { space_id: OTHER_SPACE, role: "owner" })
			}
			if (path.startsWith(`/v1/spaces/${SPACE}/`)) return json(500, { error: "boom" })
			return json(200, {
				entries: [
					entry(0, "genesis", OWNER, { account_id: OWNER, public_keys: KEYS }, OTHER_SPACE),
				],
				more: false,
			})
		})
		const read = await readSyncSpaces(relay, BEARER)
		expect(read?.spaces.map((s) => [s.spaceId, s.readable])).toEqual([
			[SPACE, false],
			[OTHER_SPACE, true],
		])
	})

	it("marks a log that gives no place to continue as unreadable", async () => {
		const relay = relayAnswering((path) => {
			if (path === "/v1/me") return meWith({ space_id: SPACE, role: "owner" })
			return json(200, { entries: [], more: true })
		})
		const read = await readSyncSpaces(relay, BEARER)
		expect(read?.spaces[0]?.readable).toBe(false)
	})

	it("marks a log that is not an entries list as unreadable", async () => {
		const relay = relayAnswering((path) => {
			if (path === "/v1/me") return meWith({ space_id: SPACE, role: "owner" })
			return json(200, { envelopes: [] })
		})
		const read = await readSyncSpaces(relay, BEARER)
		expect(read?.spaces[0]?.readable).toBe(false)
	})

	it("marks a log whose binding call throws as unreadable, not the whole panel", async () => {
		const relay = relayAnswering((path) => {
			if (path === "/v1/me") return meWith({ space_id: SPACE, role: "owner" })
			return "throw"
		})
		const read = await readSyncSpaces(relay, BEARER)
		expect(read?.spaces[0]?.readable).toBe(false)
	})

	it("stops reading a log after its page limit, and marks it unreadable", async () => {
		const calls: string[] = []
		const relay = relayAnswering((path) => {
			if (path === "/v1/me") return meWith({ space_id: SPACE, role: "owner" })
			const after = Number(new URL(`https://x${path}`).searchParams.get("after") ?? "-1")
			const page = after < 0 ? [genesis()] : [entry(after + 1, "rotate", OWNER, {})]
			return json(200, { entries: page, more: true })
		}, calls)
		const read = await readSyncSpaces(relay, BEARER)
		expect(read?.spaces[0]?.readable).toBe(false)
		expect(calls).toHaveLength(21)
	})

	it("gives an account the relay has not admitted yet no spaces, which is an answer and not an outage", async () => {
		const relay = relayAnswering(() => json(403, { error: "closed-beta" }))
		expect(await readSyncSpaces(relay, BEARER)).toEqual({ spaces: [] })
	})

	it("answers nothing when the relay refuses or fails the account list", async () => {
		const refusals: Array<Response | "throw"> = [
			json(500, { error: "boom" }),
			json(401, { error: "unauthorized" }),
			json(200, { spaces: "none" }),
			"throw",
		]
		for (const reply of refusals) {
			expect(
				await readSyncSpaces(
					relayAnswering(() => reply),
					BEARER,
				),
			).toBeUndefined()
		}
	})
})
