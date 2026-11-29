import { afterEach, describe, expect, test } from "bun:test"
import { EDIT_TOKEN_HEADER, REREAD_PATH } from "../lib/edit/guard"
import { fetchPnlMonth } from "./pnl-month-remote"

const realFetch = globalThis.fetch
afterEach(() => {
	globalThis.fetch = realFetch
})

const error = (code: string, message: string) => ({ code, exitCode: 1, message })
const data = { since: "2025-06-01", until: "2025-06-30", project: null, rows: [], totals: [] }
const request = { month: "2025-06" }
const success = { ok: true, pnl: { argv: [], ok: true, data } }

/** Stubs one answer, counting calls and keeping each call's url and init. */
function serve(answer: { status?: number; body?: unknown; offline?: boolean } = {}) {
	const calls: { url: unknown; init: RequestInit | undefined }[] = []
	globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
		calls.push({ url, init })
		if (answer.offline) throw new Error("offline")
		return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 })
	}) as unknown as typeof fetch
	return { calls: () => calls }
}

describe("the loopback P&L month transport", () => {
	test("a demo asks nothing and fails once, final: its figures are the hosted build's own files", async () => {
		const server = serve()
		expect(await fetchPnlMonth(request, "token", "?demo=1")).toMatchObject({
			kind: "failed",
			retry: false,
		})
		expect(server.calls()).toHaveLength(0)
	})

	test("no token asks nothing and waits", async () => {
		const server = serve()
		expect(await fetchPnlMonth(request, null, "")).toEqual({ kind: "waiting" })
		expect(server.calls()).toHaveLength(0)
	})

	test("a failed request is unreachable and may be retried", async () => {
		serve({ offline: true })
		expect(await fetchPnlMonth(request, "token", "")).toEqual({
			kind: "failed",
			message: "The Dashboard could not reach traj. Try again.",
			retry: true,
		})
	})

	test("a body that fails the answer is unreadable and may be retried", async () => {
		serve({ body: { ok: true } })
		expect(await fetchPnlMonth(request, "token", "")).toEqual({
			kind: "failed",
			message: "The Dashboard could not read the answer to this month.",
			retry: true,
		})
	})

	test("a 409 while an Edit runs is busy", async () => {
		serve({ status: 409, body: { ok: false, error: error("edit_running", "Wait.") } })
		expect(await fetchPnlMonth(request, "token", "")).toEqual({ kind: "busy" })
	})

	test("any other refusal is final and shows the server's message", async () => {
		const message = "P&L months run from 2025-06 to 2026-10."
		serve({ body: { ok: false, error: error("invalid_pnl_month", message) } })
		expect(await fetchPnlMonth(request, "token", "")).toEqual({
			kind: "failed",
			message,
			retry: false,
		})
	})

	test("a successful answer is the Read, posted as one pnlMonth key", async () => {
		const server = serve({ body: success })
		expect(await fetchPnlMonth(request, "token", "")).toMatchObject({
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
		expect(JSON.parse(String(call?.init?.body))).toEqual({ pnlMonth: request })
	})
})
