import { afterAll, afterEach, describe, expect, test } from "bun:test"
import { join } from "node:path"
import type { Snapshot } from "../src/lib/contract"
import { EDIT_TOKEN_HEADER } from "../src/lib/edit/guard"
import { demoCarryIn } from "./demo/carry-in"
import { copyDemoLedger } from "./demo-ledger.test-support"
import { BINARY, disposeEditor, SLOW_MS, setupEditor } from "./edit-fixture.test-support"
import { editRequest, getRequest, PARAMS, PORT, TOKEN } from "./edit-request.test-support"
import { settle } from "./editor-running.test-support"
import { makeScratch, removeScratch } from "./scratch"
import { startDashboard } from "./serve"
import { runEdit } from "./serve-apply"
import { createEditor } from "./serve-edit"

const COPY = JSON.stringify({ kind: "copy-plan", from: "base", name: "early" })
const RECORD_ACTUALS =
	'{"kind":"record-actuals","against":"11111111-1111-4111-8111-111111111111","date":"2026-10-31","entries":[{"account":"22222222-2222-4222-8222-222222222222","side":"income","amount":"1.00"}]}'

let scratch = ""
let stop: (() => Promise<void>) | null = null

afterEach(settle, SLOW_MS)
afterAll(async () => {
	if (stop !== null) await stop()
	if (scratch !== "") await removeScratch(scratch)
	await disposeEditor()
})

/** Starts the real loopback server on a fresh fictional ledger, as the page would reach it. */
async function start(): Promise<{ base: string; token: string }> {
	if (stop !== null) await stop()
	if (scratch !== "") await removeScratch(scratch)
	stop = null
	scratch = await makeScratch("traj-web-edit-guard-")
	const home = join(scratch, "traj-home")
	await copyDemoLedger({ binary: BINARY, home, scratch })
	const running = await startDashboard({
		traj: { binary: BINARY, env: { ...process.env, TRAJ_HOME: home } },
		cliVersion: "test",
		params: { ...PARAMS, scenarios: ["base"], carryIn: true },
		records: demoCarryIn(["base"]),
		port: 0,
	})
	if (!running.ok) throw new Error(running.error.message)
	stop = running.server.stop
	const base = running.server.url.replace(/\/$/, "")
	const session = (await (await fetch(`${base}/edit-session`)).json()) as { token: string }
	return { base, token: session.token }
}

/** An editor whose openretire never runs: every test here is refused before a write, or before a read. */
function editor() {
	return createEditor({
		traj: { binary: "/nonexistent/traj" },
		cliVersion: "0.0.0",
		params: PARAMS,
		records: [],
		token: TOKEN,
	})
}

async function refusedWith(response: Response): Promise<{ status: number; code: string }> {
	const body = (await response.json()) as { ok: false; error: { code: string } }
	expect(body.ok).toBe(false)
	return { status: response.status, code: body.error.code }
}

describe("GET /edit-session", () => {
	test("answers the token to this machine, never cached and never readable across origins", async () => {
		const response = editor().session(getRequest("/edit-session"), PORT)
		expect(response.status).toBe(200)
		expect(await response.json()).toEqual({ token: TOKEN })
		expect(response.headers.get("cache-control")).toBe("no-store")
		expect(response.headers.get("access-control-allow-origin")).toBeNull()
		expect(response.headers.get("cross-origin-resource-policy")).toBe("same-origin")
	})

	test("refuses a bad Host, and the token is not in the refusal", async () => {
		const response = editor().session(getRequest("/edit-session", "evil.example:4321"), PORT)
		expect(response.status).toBe(403)
		expect(await response.text()).not.toContain(TOKEN)
	})
})

describe("POST /edit refusals", () => {
	test("refuses a bad Host", async () => {
		const response = editor().edit(editRequest({ host: "evil.example:4321" }, COPY), PORT)
		expect(await refusedWith(await response)).toEqual({ status: 403, code: "bad_host" })
	})

	test("refuses an Origin other than this server's own", async () => {
		const response = editor().edit(editRequest({ origin: "http://evil.example" }, COPY), PORT)
		expect(await refusedWith(await response)).toEqual({ status: 403, code: "bad_origin" })
	})

	test("refuses a missing token header", async () => {
		const response = editor().edit(editRequest({ [EDIT_TOKEN_HEADER]: null }, COPY), PORT)
		expect(await refusedWith(await response)).toEqual({ status: 403, code: "bad_token" })
	})

	test("refuses a wrong token header", async () => {
		const response = editor().edit(editRequest({ [EDIT_TOKEN_HEADER]: "guess" }, COPY), PORT)
		expect(await refusedWith(await response)).toEqual({ status: 403, code: "bad_token" })
	})

	test("refuses a Content-Type other than application/json", async () => {
		const response = editor().edit(editRequest({ "content-type": "text/plain" }, COPY), PORT)
		expect(await refusedWith(await response)).toEqual({
			status: 415,
			code: "unsupported_media_type",
		})
	})

	test("refuses an Edit before the first Snapshot is read", async () => {
		const response = editor().edit(editRequest({}, COPY), PORT)
		expect(await refusedWith(await response)).toEqual({ status: 503, code: "not_ready" })
	})

	test("refuses a GET of the Edit path", async () => {
		const response = await editor().edit(getRequest("/edit"), PORT)
		expect(response.status).toBe(405)
	})
})

describe("POST /reread refusals", () => {
	test("refuses a wrong token, as an Edit does", async () => {
		const response = editor().reread(editRequest({ [EDIT_TOKEN_HEADER]: "guess" }, "{}"), PORT)
		expect(await refusedWith(await response)).toEqual({ status: 403, code: "bad_token" })
	})

	test("refuses a bad Host", async () => {
		const response = editor().reread(editRequest({ host: "evil.example:4321" }, "{}"), PORT)
		expect(await refusedWith(await response)).toEqual({ status: 403, code: "bad_host" })
	})

	test("refuses a reread before the first Snapshot is read", async () => {
		const response = editor().reread(editRequest({}, "{}"), PORT)
		expect(await refusedWith(await response)).toEqual({ status: 503, code: "not_ready" })
	})
})

describe("a new plan from the ledger's accounts", () => {
	test("is the template write, dry then real, with no read before them", async () => {
		const scratch = await makeScratch("traj-web-new-plan-")
		try {
			const calls = join(scratch, "calls")
			// A stand-in for openretire that records each call and answers as a write that created the plan.
			const script = `echo "$*" >>"$CALLS"; echo '{"status":"created"}'`
			const context = { binary: "/bin/sh", prefix: ["-c", script, "traj"], env: { CALLS: calls } }
			const template = { asOf: "2026-10-31" }
			const run = await runEdit(context, { kind: "apply-plan", name: "fresh", template })
			expect(run).toEqual({ ok: true, replaced: false, droppedAnchors: [], droppedOwners: [] })
			const write = "scenario apply fresh --template --as-of 2026-10-31"
			expect((await Bun.file(calls).text()).trim().split("\n")).toEqual([
				`${write} --dry-run --json`,
				`${write} --json`,
			])
		} finally {
			await removeScratch(scratch)
		}
	})
})

/** Posts the record-actuals Edit with one header changed to an editor that never runs traj. */
async function refusedWithBody(change: Record<string, string | null>) {
	return refusedWith(await editor().edit(editRequest(change, RECORD_ACTUALS), PORT))
}

describe("POST /edit with a record-actuals body", () => {
	test("refuses a bad Host", async () =>
		expect(await refusedWithBody({ host: "evil.example:4321" })).toEqual({
			status: 403,
			code: "bad_host",
		}))

	test("refuses an Origin other than this server's own", async () =>
		expect(await refusedWithBody({ origin: "http://evil.example" })).toEqual({
			status: 403,
			code: "bad_origin",
		}))

	test("refuses a missing token", async () =>
		expect(await refusedWithBody({ [EDIT_TOKEN_HEADER]: null })).toEqual({
			status: 403,
			code: "bad_token",
		}))

	test("refuses a Content-Type other than application/json", async () =>
		expect(await refusedWithBody({ "content-type": "text/plain" })).toEqual({
			status: 415,
			code: "unsupported_media_type",
		}))

	test("refuses an Edit before the first Snapshot is read", async () =>
		expect(await refusedWithBody({})).toEqual({ status: 503, code: "not_ready" }))

	test(
		"refuses a second Edit while one runs with 409",
		async () => {
			const editor = await setupEditor()
			const read = (JSON.parse(editor.body ?? "null") as Snapshot).reads.accounts
			if (!read.ok) throw new Error(read.error.message)
			const idOf = (name: string) => read.data.accounts.find((a) => a.name === name)?.id ?? ""
			const body = `{"kind":"record-actuals","against":"${idOf("Bank")}","date":"2026-10-31","entries":[{"account":"${idOf("Salary")}","side":"income","amount":"1.00"}],"preview":true}`
			const first = editor.edit(editRequest({}, body), PORT)
			expect(await refusedWith(await editor.edit(editRequest({}, body), PORT))).toEqual({
				status: 409,
				code: "edit_running",
			})
			expect((await first).status).toBe(200)
		},
		SLOW_MS,
	)

	test(
		"refuses a body over 1 MiB with 413 before it is read",
		async () => {
			const { base, token } = await start()
			const response = await fetch(`${base}/edit`, {
				method: "POST",
				headers: { "content-type": "application/json", origin: base, [EDIT_TOKEN_HEADER]: token },
				body: `${RECORD_ACTUALS.slice(0, -1)},"pad":"${"x".repeat(1024 * 1024 + 1)}"}`,
			})
			expect(response.status).toBe(413)
		},
		SLOW_MS,
	)
})
