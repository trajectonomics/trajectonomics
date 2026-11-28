import { afterEach, describe, expect, test } from "bun:test"
import { EDIT_TOKEN_HEADER, REREAD_PATH } from "../lib/edit/guard"
import { data, request } from "./breakdown-reads.test-support"
import { fetchBreakdown } from "./breakdown-remote"

const realFetch = globalThis.fetch
afterEach(() => {
	globalThis.fetch = realFetch
})

const error = (code: string, message: string) => ({ code, exitCode: 1, message })
const success = { ok: true, breakdown: { argv: [], ok: true, data } }

/** Stubs one answer, counting calls and keeping each call's url and init. */
function serve(answer: { status?: number; body?: unknown; offline?: boolean } = {}): {
	calls: () => { url: unknown; init: RequestInit | undefined }[]
} {
	const calls: { url: unknown; init: RequestInit | undefined }[] = []
	globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
		calls.push({ url, init })
		if (answer.offline) throw new Error("offline")
		return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 })
	}) as unknown as typeof fetch
	return { calls: () => calls }
}

describe("the loopback breakdown transport", () => {
	test("a demo asks nothing and is refused without a retry", async () => {
		const server = serve()
		expect(await fetchBreakdown(request(), "token", "?demo=1")).toEqual({
			kind: "failed",
			message:
				"The demo holds the months of the first year only. Open your own plan to read another year.",
			retry: false,
		})
		expect(server.calls()).toHaveLength(0)
	})

	test("no token asks nothing and waits", async () => {
		const server = serve()
		expect(await fetchBreakdown(request(), null, "")).toEqual({ kind: "waiting" })
		expect(server.calls()).toHaveLength(0)
	})

	test("a failed request is unreachable and may be retried", async () => {
		serve({ offline: true })
		expect(await fetchBreakdown(request(), "token", "")).toEqual({
			kind: "failed",
			message: "The Dashboard could not reach traj. Try again.",
			retry: true,
		})
	})

	test("an unparsable body is unreachable and may be retried", async () => {
		globalThis.fetch = (async () => new Response("not json")) as unknown as typeof fetch
		expect(await fetchBreakdown(request(), "token", "")).toEqual({
			kind: "failed",
			message: "The Dashboard could not reach traj. Try again.",
			retry: true,
		})
	})

	test("a body that fails the answer is unreadable and may be retried", async () => {
		serve({ body: { ok: true } })
		expect(await fetchBreakdown(request(), "token", "")).toEqual({
			kind: "failed",
			message: "The Dashboard could not read the answer to this year.",
			retry: true,
		})
	})

	test("a 409 while an Edit runs is busy", async () => {
		serve({ status: 409, body: { ok: false, error: error("edit_running", "Wait.") } })
		expect(await fetchBreakdown(request(), "token", "")).toEqual({ kind: "busy" })
	})

	test("any other refusal is final and shows the server's message", async () => {
		const message = "The plan changed since these figures were read. Reload the Dashboard."
		serve({ body: { ok: false, error: error("breakdown_of_another_plan", message) } })
		expect(await fetchBreakdown(request(), "token", "")).toEqual({
			kind: "failed",
			message,
			retry: false,
		})
	})

	test("a successful answer is the Read, posted as one breakdown key", async () => {
		const server = serve({ body: success })
		expect(await fetchBreakdown(request(), "token", "")).toMatchObject({
			kind: "read",
			read: { ok: true, data },
		})
		const [call] = server.calls()
		expect(call?.url).toBe(REREAD_PATH)
		expect(call?.init?.method).toBe("POST")
		expect(call?.init?.cache).toBe("no-store")
		expect(call?.init?.headers).toEqual({
			"content-type": "application/json",
			[EDIT_TOKEN_HEADER]: "token",
		})
		expect(JSON.parse(String(call?.init?.body))).toEqual({ breakdown: request() })
	})
})
