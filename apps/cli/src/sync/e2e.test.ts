import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { buildArtifact } from "../compiled-artifact-test-support"
import { makeTempDir } from "../temp-dir"
import { startTestRelay, type TestRelay } from "./relay/test-relay"

/** A sync password that passes `checkPassword` (ADR-0095 §2). It guards nothing: a test relay is a scratch one. */
const PASSWORD = "marble quilt fennel orbit sawdust"

/** One run of the built `traj`: its exit code and both streams. */
type Run = { code: number; out: string; err: string }

let bin = ""
let relay: TestRelay | undefined
let origin = ""
let envA: Record<string, string> = {}
let envB: Record<string, string> = {}

/** The environment one device's `traj` runs in: its own data directory, and no usage telemetry (AGENTS.md rule 7). */
function deviceOf(name: string): Record<string, string> {
	return {
		HOME: makeTempDir("traj-sync-home-"),
		TRAJ_HOME: join(makeTempDir("traj-sync-data-"), name),
		DO_NOT_TRACK: "1",
	}
}

/** Runs the built `traj` with `args`, the way a shell would, with `stdin` when a secret is read from it. */
async function traj(
	env: Record<string, string>,
	args: readonly string[],
	stdin?: string,
): Promise<Run> {
	const child = Bun.spawn([bin, ...args], {
		env,
		stdin: stdin === undefined ? "ignore" : new Blob([stdin]),
		stdout: "pipe",
		stderr: "pipe",
	})
	const [out, err, code] = await Promise.all([
		new Response(child.stdout).text(),
		new Response(child.stderr).text(),
		child.exited,
	])
	return { code, out, err }
}

/** The run's stdout when it exited 0; otherwise the test fails with the run's own error text. */
function okOut(run: Run, what: string): string {
	if (run.code !== 0) throw new Error(`${what} exited ${run.code}: ${run.err || run.out}`)
	return run.out
}

/** The JSON Lines export of one device's ledger, read back from the directory `export` wrote. */
async function exportOf(env: Record<string, string>, name: string): Promise<string> {
	const dir = join(makeTempDir("traj-sync-export-"), name)
	okOut(await traj(env, ["export", "--out", dir]), `export ${name}`)
	return readFileSync(join(dir, "traj.jsonl"), "utf8")
}

describe("two devices of one account, on the built traj and a relay", () => {
	beforeAll(async () => {
		bin = (await buildArtifact()).path
		relay = await startTestRelay()
		origin = relay.origin
		envA = deviceOf("a")
		envB = deviceOf("b")
	}, 120_000)

	afterAll(async () => {
		await relay?.stop()
	})

	it("a join gives the second device the first device's ledger, byte for byte", async () => {
		okOut(await traj(envA, ["init"]), "init A")
		okOut(
			await traj(envA, ["account", "add", "Cash", "--type", "asset", "--currency", "THB"]),
			"account Cash",
		)
		okOut(
			await traj(envA, ["account", "add", "Food", "--type", "expense", "--currency", "THB"]),
			"account Food",
		)
		for (const amount of ["120.50", "45.00"]) {
			const args = [
				"tx",
				"add",
				"--from",
				"Cash",
				"--to",
				"Food",
				"--amount",
				amount,
				"--date",
				"2026-03-01",
			]
			okOut(await traj(envA, args), `tx add ${amount}`)
		}
		const setUp = JSON.parse(
			okOut(await traj(envA, ["sync", "init", "--relay", origin, "--json"], PASSWORD), "sync init"),
		)
		expect(setUp.seeded).toBe(true)

		okOut(await traj(envB, ["init"]), "init B")
		const joined = JSON.parse(
			okOut(await traj(envB, ["sync", "join", "--relay", origin, "--json"], PASSWORD), "sync join"),
		)
		expect(joined.spaceId).toBe(setUp.spaceId)
		expect(joined.pulled).toBeGreaterThan(0)
		const first = await exportOf(envA, "first")
		expect(first).toContain("2026-03-01")
		expect(await exportOf(envB, "joined")).toBe(first)
	}, 120_000)

	it("an edit on the second device reaches the first, and the two ledgers stay identical", async () => {
		const args = [
			"tx",
			"add",
			"--from",
			"Cash",
			"--to",
			"Food",
			"--amount",
			"10.00",
			"--date",
			"2026-03-03",
		]
		okOut(await traj(envB, args), "tx add on B")
		okOut(await traj(envB, ["sync", "push"]), "sync push on B")
		okOut(await traj(envA, ["sync", "pull"]), "sync pull on A")

		const fromA = await exportOf(envA, "after-pull")
		expect(fromA).toContain("2026-03-03")
		expect(fromA).toBe(await exportOf(envB, "after-push"))
	}, 120_000)

	it("sync status names the same space on both devices and nothing ledger-side is unpushed", async () => {
		const statusA = JSON.parse(okOut(await traj(envA, ["sync", "status", "--json"]), "status A"))
		const statusB = JSON.parse(okOut(await traj(envB, ["sync", "status", "--json"]), "status B"))
		expect(statusA.setUp).toBe(true)
		expect(statusB.spaceId).toBe(statusA.spaceId)
		// The device's own comparison record may be pending; every other record must have been pushed.
		const ledgerSide = (status: { unpushed: { records: { type: string }[] } }): unknown[] =>
			status.unpushed.records.filter((record) => record.type !== "sync.device")
		expect(ledgerSide(statusA)).toEqual([])
		expect(ledgerSide(statusB)).toEqual([])
	}, 120_000)
})
