import { afterAll, describe, expect, test } from "bun:test"
import { statSync } from "node:fs"
import { join } from "node:path"
import type { Snapshot } from "../src/lib/contract"
import { EDIT_TOKEN_HEADER } from "../src/lib/edit/guard"
import { PARAMS } from "./edit-request.test-support"
import { SLOW_MS } from "./edit-slow.test-support"
import type { RunContext } from "./run-traj"
import { makeScratch, removeScratch } from "./scratch"
import { startDashboard } from "./serve"

// The workspace's own openretire binary, built by `turbo run build --filter=@trajectonomics/cli`.
const BINARY = new URL("../../cli/dist/traj", import.meta.url).pathname

const stops: (() => Promise<void>)[] = []
const scratchDirs: string[] = []

afterAll(async () => {
	for (const stop of stops) await stop()
	for (const dir of scratchDirs) await removeScratch(dir)
})

/** A openretire stand-in that runs the real binary with a shell prefix that sees every call. */
function wrapping(prefix: string, vars: Record<string, string>): RunContext {
	return {
		binary: "/bin/sh",
		prefix: ["-c", prefix, "traj"],
		env: { ...process.env, TRAJ: BINARY, DO_NOT_TRACK: "1", ...vars },
	}
}

/** Starts a Dashboard on a fresh scratch TRAJ_HOME with no ledger, with an optional openretire stand-in. */
async function startWithoutLedger(
	traj: RunContext = { binary: BINARY },
): Promise<{ base: string; token: string; home: string }> {
	const scratch = await makeScratch("traj-web-no-ledger-")
	scratchDirs.push(scratch)
	const home = join(scratch, "traj-home")
	const running = await startDashboard({
		traj: { ...traj, env: { ...traj.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" } },
		cliVersion: "test",
		params: PARAMS,
		records: [],
		port: 0,
	})
	if (!running.ok) throw new Error(running.error.message)
	stops.push(running.server.stop)
	const base = running.server.url.replace(/\/$/, "")
	const session = (await (await fetch(`${base}/edit-session`)).json()) as { token: string }
	return { base, token: session.token, home }
}

function post(base: string, token: string, path: string, body: unknown): Promise<Response> {
	const url = new URL(path, base)
	return fetch(url, {
		method: "POST",
		headers: {
			host: url.host,
			origin: base,
			"content-type": "application/json",
			[EDIT_TOKEN_HEADER]: token,
		},
		body: JSON.stringify(body),
	})
}

async function refusedWith(response: Response): Promise<{ status: number; code: string }> {
	const body = (await response.json()) as { ok: false; error: { code: string } }
	expect(body.ok).toBe(false)
	return { status: response.status, code: body.error.code }
}

describe("a Dashboard with no ledger", () => {
	test(
		"serves a no-ledger Snapshot and refuses every Edit but create-ledger",
		async () => {
			const { base, token, home } = await startWithoutLedger()
			expect((await fetch(base)).status).toBe(200)
			const snapshot = (await (await fetch(`${base}/snapshot.json`)).json()) as Snapshot
			const accounts = snapshot.reads.accounts
			expect(accounts.ok).toBe(false)
			if (!accounts.ok) {
				expect(accounts.error.code).toBe("ledger_missing")
				expect(accounts.error.details).toEqual({ database: join(home, "traj.db") })
			}
			for (const body of [
				{ kind: "set-main-plan", name: "base" },
				{ kind: "copy-plan", from: "base", name: "early" },
			])
				expect(await refusedWith(await post(base, token, "/edit", body))).toEqual({
					status: 409,
					code: "no_ledger",
				})
			expect(await refusedWith(await post(base, token, "/reread", {}))).toEqual({
				status: 409,
				code: "no_ledger",
			})
			expect(
				await refusedWith(
					await post(base, token, "/what-if", {
						name: "base",
						sets: [],
						removals: [],
						additions: [],
					}),
				),
			).toEqual({ status: 409, code: "no_ledger" })
		},
		SLOW_MS,
	)

	test(
		"create-ledger makes the ledger once, re-reads, and is then refused",
		async () => {
			const { base, token, home } = await startWithoutLedger()
			const database = join(home, "traj.db")
			const created = await post(base, token, "/edit", { kind: "create-ledger" })
			expect(created.status).toBe(200)
			const answer = (await created.json()) as { ok: boolean }
			expect(answer.ok).toBe(true)
			expect(statSync(database).mode & 0o777).toBe(0o600)
			const after = (await (await fetch(`${base}/snapshot.json`)).json()) as Snapshot
			expect(after.reads.accounts.ok).toBe(true)
			const before = Bun.spawnSync(["sha256sum", database]).stdout.toString()
			const again = await post(base, token, "/edit", { kind: "create-ledger" })
			expect(await refusedWith(again)).toEqual({ status: 409, code: "ledger_exists" })
			expect(Bun.spawnSync(["sha256sum", database]).stdout.toString()).toBe(before)
		},
		SLOW_MS,
	)

	test(
		"create-ledger succeeds when an agent ran init in the meantime",
		async () => {
			const { base, token, home } = await startWithoutLedger()
			const external = Bun.spawnSync([BINARY, "init", "--json"], {
				env: { ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" },
			})
			expect(external.exitCode).toBe(0)
			const answer = await post(base, token, "/edit", { kind: "create-ledger" })
			expect(answer.status).toBe(200)
			const parsed = (await answer.json()) as { ok: boolean; snapshot?: Snapshot }
			expect(parsed.ok).toBe(true)
			expect(parsed.snapshot?.reads.accounts.ok).toBe(true)
		},
		SLOW_MS,
	)

	test(
		"a ledger made out of band is seen by reread, which then admits an Edit",
		async () => {
			const { base, token, home } = await startWithoutLedger()
			const external = Bun.spawnSync([BINARY, "init", "--json"], {
				env: { ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" },
			})
			expect(external.exitCode).toBe(0)
			const reread = await post(base, token, "/reread", {})
			expect(reread.status).toBe(200)
			const answer = (await reread.json()) as { ok: boolean; snapshot: Snapshot }
			expect(answer.ok).toBe(true)
			expect(answer.snapshot.reads.accounts.ok).toBe(true)
			const edit = await post(base, token, "/edit", { kind: "set-main-plan", name: "base" })
			expect(edit.status).toBe(200)
			const body = (await edit.json()) as { error?: { code: string } }
			expect(body.error?.code ?? "").not.toBe("no_ledger")
		},
		SLOW_MS,
	)

	test(
		"reread sees a ledger whose create-ledger write could not be read back",
		async () => {
			const scratch = await makeScratch("traj-web-reread-")
			scratchDirs.push(scratch)
			const prefix = `if [ "$1" = init ]; then touch "$INITED"; exec "$TRAJ" "$@"; fi; if [ -e "$INITED" ] && [ ! -e "$FAILED" ]; then touch "$FAILED"; printf '{"error":{"code":"internal","exitCode":1,"message":"Read failed once."}}' >&2; exit 1; fi; exec "$TRAJ" "$@"`
			const { base, token } = await startWithoutLedger(
				wrapping(prefix, {
					INITED: join(scratch, "inited"),
					FAILED: join(scratch, "failed"),
				}),
			)
			const created = await post(base, token, "/edit", { kind: "create-ledger" })
			expect(created.status).toBe(200)
			const failed = (await created.json()) as { error?: { code: string } }
			expect(failed.error?.code).toBe("written_reread_failed")
			const reread = await post(base, token, "/reread", {})
			expect(reread.status).toBe(200)
			const answer = (await reread.json()) as { ok: boolean; snapshot: Snapshot }
			expect(answer.ok).toBe(true)
			expect(answer.snapshot.reads.accounts.ok).toBe(true)
		},
		SLOW_MS,
	)

	test(
		"create-ledger runs init exactly once, with no dry run",
		async () => {
			const scratch = await makeScratch("traj-web-init-argv-")
			scratchDirs.push(scratch)
			const calls = join(scratch, "calls")
			const { base, token } = await startWithoutLedger(
				wrapping(`printf '%s\\n' "$*" >> "$CALLS"; exec "$TRAJ" "$@"`, { CALLS: calls }),
			)
			expect((await post(base, token, "/edit", { kind: "create-ledger" })).status).toBe(200)
			const initCalls = (await Bun.file(calls).text())
				.trim()
				.split("\n")
				.map((line) => line.split(" "))
				.filter((argv) => argv.includes("init"))
			expect(initCalls.filter((argv) => argv.join(" ") === "init --json")).toHaveLength(1)
			expect(initCalls.some((argv) => argv.includes("--dry-run"))).toBe(false)
		},
		SLOW_MS,
	)
})
