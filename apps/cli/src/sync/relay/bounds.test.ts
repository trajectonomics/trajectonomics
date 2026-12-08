import { afterAll, describe, expect, it } from "bun:test"
import type { SignedKeyBundle } from "@trajectonomics/sync-core"
import { MAX_REPLY_BYTES } from "./bounded-text"
import { relayClient } from "./client"

const TOKEN = "t".repeat(32)

/** A local stand-in relay: `/redirect` answers 302 to `/target`, `/huge` streams past the cap, and every hit is recorded. */
const hits: { path: string; authorization: string | null }[] = []
const server = Bun.serve({
	port: 0,
	hostname: "127.0.0.1",
	fetch(request) {
		const path = new URL(request.url).pathname
		hits.push({ path, authorization: request.headers.get("Authorization") })
		if (path === "/v1/me" && request.headers.get("X-Case") === "huge") {
			return new Response("x".repeat(MAX_REPLY_BYTES + 1))
		}
		if (path === "/v1/me")
			return new Response(null, { status: 302, headers: { Location: "/target" } })
		return Response.json({ reached: true })
	},
})
const origin = `http://127.0.0.1:${server.port}`

afterAll(() => {
	server.stop(true)
})

describe("relay client bounds", () => {
	it("refuses a malformed bundle before anything is sent", async () => {
		const sent: string[] = []
		const fetcher = (async (url: string) => {
			sent.push(String(url))
			return Response.json({ version: 1 })
		}) as unknown as typeof fetch
		const outcome = await relayClient({ origin, fetcher }).putKeys({} as SignedKeyBundle)
		expect(sent).toEqual([])
		expect(outcome).toMatchObject({ ok: false, code: "sync_relay_refused", status: 400 })
	})

	it("never follows a redirect, so the token never reaches where it points", async () => {
		hits.length = 0
		const outcome = await relayClient({ origin, token: TOKEN }).me()
		expect(outcome).toMatchObject({ ok: false, code: "sync_relay_refused", status: 302 })
		expect(hits.map((hit) => hit.path)).toEqual(["/v1/me"])
	})

	it("gives up on a reply larger than the cap, as an unreachable relay", async () => {
		const fetcher = ((url: string, init?: RequestInit) =>
			fetch(url, {
				...init,
				headers: { ...Object.fromEntries(new Headers(init?.headers)), "X-Case": "huge" },
			})) as unknown as typeof fetch
		const outcome = await relayClient({ origin, fetcher }).me()
		expect(outcome).toEqual({ ok: false, code: "sync_relay_unreachable" })
	})
})
