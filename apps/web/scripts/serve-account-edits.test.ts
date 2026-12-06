import { afterAll, describe, expect, test } from "bun:test"
import { join } from "node:path"
import { EDIT_TOKEN_HEADER } from "../src/lib/edit/guard"
import { PARAMS } from "./edit-request.test-support"
import { SLOW_MS } from "./edit-slow.test-support"
import { makeScratch, removeScratch } from "./scratch"
import { startDashboard } from "./serve"

// The workspace's own openretire binary, built by `turbo run build --filter=@trajectonomics/cli`.
const BINARY = new URL("../../cli/dist/traj", import.meta.url).pathname
const DATE = "2026-11-30"

const savings = { name: "Savings", type: "asset", currency: "THB", value: "250000.00" }
const card = { name: "Card", type: "liability", currency: "THB", value: "12000.00" }
const addBody = (accounts: unknown[]) => ({ kind: "add-accounts", date: DATE, accounts })

const stops: (() => Promise<void>)[] = []
const dirs: string[] = []

afterAll(async () => {
	for (const stop of stops) await stop()
	for (const dir of dirs) await removeScratch(dir)
})

/** Starts the Dashboard on a fresh scratch TRAJ_HOME with no ledger. */
async function start() {
	const scratch = await makeScratch("traj-web-account-edits-")
	dirs.push(scratch)
	const home = join(scratch, "traj-home")
	const running = await startDashboard({
		traj: { binary: BINARY, env: { ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" } },
		cliVersion: "test",
		params: { ...PARAMS, asOf: DATE },
		records: [],
		port: 0,
	})
	if (!running.ok) throw new Error(running.error.message)
	stops.push(running.server.stop)
	const base = running.server.url.replace(/\/$/, "")
	await fetch(base)
	const session = (await (await fetch(`${base}/edit-session`)).json()) as { token: string }
	return { base, token: session.token, home }
}

/** An Edit posted with the Host, Origin, token and media type the guards read. */
function post(base: string, token: string, body: unknown): Promise<Response> {
	const url = new URL("/edit", base)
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

/** Runs openretire by hand against the scratch ledger, with usage tracking off. */
function cli<T>(home: string, argv: string[]): T {
	const run = Bun.spawnSync([BINARY, ...argv], {
		env: { ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" },
	})
	if (run.exitCode !== 0) throw new Error(run.stderr.toString())
	return JSON.parse(run.stdout.toString()) as T
}

/** The net worth the CLI reports, as the decimal string it printed. */
function netWorth(home: string): string {
	const read = cli<{ totals: { amount: string }[] }>(home, [
		"report",
		"networth",
		"--as-of",
		DATE,
		"--json",
	])
	return read.totals[0]?.amount ?? ""
}

/** The current chart of accounts, as the CLI printed it. */
function accounts(home: string): { id: string; name: string; archivedAt: string | null }[] {
	return cli<{ accounts: { id: string; name: string; archivedAt: string | null }[] }>(home, [
		"account",
		"list",
		"--json",
	]).accounts
}

describe("the account Edits against a real ledger", () => {
	test(
		"writes two valued accounts, and a repeat writes nothing",
		async () => {
			const { base, token, home } = await start()
			expect((await post(base, token, { kind: "create-ledger" })).status).toBe(200)
			const first = await post(base, token, addBody([savings, card]))
			expect(first.status).toBe(200)
			expect(((await first.json()) as { ok: boolean }).ok).toBe(true)
			expect(netWorth(home)).toBe("238000.00")
			const again = await post(base, token, addBody([savings, card]))
			expect(((await again.json()) as { ok: boolean }).ok).toBe(true)
			expect(netWorth(home)).toBe("238000.00")
			expect(accounts(home)).toHaveLength(3)
		},
		SLOW_MS,
	)

	test(
		"refuses a negative liability at its row, and writes nothing",
		async () => {
			const { base, token, home } = await start()
			await post(base, token, { kind: "create-ledger" })
			const answer = await post(base, token, addBody([savings, { ...card, value: "-12000.00" }]))
			const body = (await answer.json()) as { ok: boolean; error: { code: string; path?: string } }
			expect(body.ok).toBe(false)
			expect(body.error.code).toBe("valuation_value_negative")
			expect(body.error.path).toBe("document.accounts.2.value")
			expect(accounts(home)).toHaveLength(0)
		},
		SLOW_MS,
	)

	test(
		"closes a zero-value account, and closing it again is done",
		async () => {
			const { base, token, home } = await start()
			await post(base, token, { kind: "create-ledger" })
			await post(
				base,
				token,
				addBody([savings, { name: "Wallet", type: "asset", currency: "THB" }]),
			)
			const id = accounts(home).find((account) => account.name === "Wallet")?.id ?? ""
			expect(id).not.toBe("")
			const first = await post(base, token, { kind: "close-account", account: id })
			expect(((await first.json()) as { ok: boolean }).ok).toBe(true)
			expect(accounts(home).find((account) => account.name === "Wallet")?.archivedAt).not.toBeNull()
			const again = await post(base, token, { kind: "close-account", account: id })
			expect(((await again.json()) as { ok: boolean }).ok).toBe(true)
		},
		SLOW_MS,
	)

	test(
		"answers 409 no_ledger before a ledger is created",
		async () => {
			const { base, token } = await start()
			const answer = await post(base, token, addBody([savings]))
			const body = (await answer.json()) as { error: { code: string } }
			expect(answer.status).toBe(409)
			expect(body.error.code).toBe("no_ledger")
		},
		SLOW_MS,
	)
})
