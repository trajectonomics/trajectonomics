import { afterEach, describe, expect, test } from "bun:test"
import { request } from "./breakdown-reads.test-support"
import { fetchBreakdown } from "./breakdown-remote"

const realFetch = globalThis.fetch
afterEach(() => {
	globalThis.fetch = realFetch
})

const error = (code: string, message: string) => ({ code, exitCode: 1, message })

/** Stubs one answer with a status, counting calls. */
function serve(status: number, body: unknown): () => number {
	let calls = 0
	globalThis.fetch = (async () => {
		calls++
		return new Response(JSON.stringify(body), { status })
	}) as unknown as typeof fetch
	return () => calls
}

const DEMO_REFUSAL =
	"The demo holds the months of the first year only. Open your own plan to read another year."

describe("the loopback breakdown transport's remaining rows", () => {
	test("a 409 with another code is final and shows the server's message", async () => {
		const message =
			"The Dashboard now reads with other dates or Carry-in than these figures. Reload the Dashboard."
		const calls = serve(409, { ok: false, error: error("breakdown_params_changed", message) })
		expect(await fetchBreakdown(request(), "token", "")).toEqual({
			kind: "failed",
			message,
			retry: false,
		})
		expect(calls()).toBe(1)
	})

	test("edit_running in a 200 answer is a refusal, not busy", async () => {
		const message = "Wait."
		serve(200, { ok: false, error: error("edit_running", message) })
		expect(await fetchBreakdown(request(), "token", "")).toEqual({
			kind: "failed",
			message,
			retry: false,
		})
	})

	test("a demo with another query parameter sends nothing", async () => {
		const calls = serve(200, {})
		expect(await fetchBreakdown(request(), "token", "?cash=month&demo=1")).toEqual({
			kind: "failed",
			message: DEMO_REFUSAL,
			retry: false,
		})
		expect(calls()).toBe(0)
	})
})
