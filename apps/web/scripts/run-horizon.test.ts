// The household horizon on the real server (cli ADR-0090): every whole read re-derives it from the requested
// `--horizon` and the current main plan's life ends, so it follows the main plan up and down; a failed
// `scenario show` falls back to `--horizon` and the Dashboard still serves with that plan's error on its page.
import { afterAll, expect, test } from "bun:test"
import { join } from "node:path"
import type { Snapshot } from "../src/lib/contract"
import type { HouseholdShown } from "../src/lib/contract/household"
import { breakdownAnswer } from "../src/lib/snapshot/breakdown"
import { demoCarryIn } from "./demo/carry-in"
import { copyDemoLedger } from "./demo-ledger.test-support"
import { BINARY, SLOW_MS } from "./edit-fixture.test-support"
import { editRequest, PARAMS, PORT, TOKEN } from "./edit-request.test-support"
import type { RunContext } from "./run-traj"
import { makeScratch, removeScratch } from "./scratch"
import { startDashboard } from "./serve"
import { createEditor, type Editor } from "./serve-edit"

const HORIZON = "2056-12-01"
const scrubs: string[] = []
const stops: (() => Promise<void>)[] = []

const PARAMS_HERE = {
	...PARAMS,
	horizon: HORIZON,
	horizonFrom: "household" as const,
	scenarios: ["base"],
	carryIn: true,
}

afterAll(async () => {
	for (const stop of stops) await stop()
	for (const dir of scrubs) await removeScratch(dir)
})

/** A fresh copy of the demo ledger, and the `traj` that reads it. */
async function ledger(prefix: string): Promise<{ home: string; traj: RunContext }> {
	const scratch = await makeScratch(prefix)
	scrubs.push(scratch)
	const home = join(scratch, "traj-home")
	await copyDemoLedger({ binary: BINARY, home, scratch })
	return {
		home,
		traj: { binary: BINARY, env: { ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" } },
	}
}

/** An editor whose requests go through the loopback guards with the test token. */
function editorFor(traj: RunContext): Editor {
	return createEditor({
		traj,
		cliVersion: "test",
		params: PARAMS_HERE,
		records: demoCarryIn(["base"]),
		token: TOKEN,
	})
}

/** Runs one Edit and answers its Snapshot, or throws the refusal. */
async function edit(editor: Editor, body: unknown): Promise<Snapshot> {
	const response = await editor.edit(editRequest({}, JSON.stringify(body)), PORT)
	const answer = (await response.json()) as {
		ok: boolean
		snapshot?: Snapshot
		error?: { code: string; message: string }
	}
	if (!answer.ok || answer.snapshot === undefined) {
		throw new Error(`the Edit failed: ${answer.error?.code ?? "no snapshot"}`)
	}
	return answer.snapshot
}

/** A `traj` run on the scratch ledger, for a value the Snapshot does not hold. */
function trajJson(home: string, argv: string[]): Record<string, unknown> {
	const run = Bun.spawnSync([BINARY, ...argv], {
		env: { ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" },
	})
	if (run.exitCode !== 0) throw new Error(run.stderr.toString())
	return JSON.parse(run.stdout.toString()) as Record<string, unknown>
}

/** The hash a household write of `name` sends. */
function householdHashOf(home: string, name: string): string {
	const shown = trajJson(home, ["scenario", "show", "--json", "--", name]) as {
		scenario: { householdHash: string }
	}
	return shown.scenario.householdHash
}

/** The household with the holder's life expectancy changed, as the page sends it back. */
function withLifeExpectancy(household: HouseholdShown, age: number): HouseholdShown {
	return {
		...household,
		people: household.people.map((person) =>
			person.id === "me" ? { ...person, lifeExpectancy: age } : person,
		),
	}
}

/** The household a Snapshot holds for a plan, or throws when its document read failed. */
function householdOf(snapshot: Snapshot, name: string) {
	const read = snapshot.reads.documents[name]
	if (read === undefined || !read.ok) throw new Error(`no document read for ${name}`)
	const { household, householdHash } = read.data.scenario
	if (household === null) throw new Error(`${name} has no household`)
	return { household, householdHash }
}

test(
	"a whole read re-derives the horizon from the main plan, down to --horizon and both ways with life expectancy",
	async () => {
		const { home, traj } = await ledger("traj-web-horizon-")
		const editor = editorFor(traj)
		const first = await editor.refresh()
		if (!first.ok) throw new Error(first.error.message)
		// No main plan yet, so the requested --horizon is the horizon.
		expect(first.snapshot.params.horizon).toBe(HORIZON)

		const main = await edit(editor, { kind: "set-main-plan", name: "base" })
		expect(main.params.horizon).toBe("2080-06-30")

		const removed = await edit(editor, {
			kind: "remove-household",
			name: "retire-early",
			householdHash: householdHashOf(home, "retire-early"),
		})
		expect(removed.params.horizon).toBe("2080-06-30")

		const switched = await edit(editor, { kind: "set-main-plan", name: "retire-early" })
		expect(switched.params.horizon).toBe(HORIZON)

		const back = await edit(editor, { kind: "set-main-plan", name: "base" })
		expect(back.params.horizon).toBe("2080-06-30")

		const lowerBase = householdOf(back, "base")
		const lower = await edit(editor, {
			kind: "set-household",
			name: "base",
			householdHash: lowerBase.householdHash,
			household: withLifeExpectancy(lowerBase.household, 70),
		})
		expect(lower.params.horizon).toBe("2080-02-29")

		const higherBase = householdOf(lower, "base")
		const higher = await edit(editor, {
			kind: "set-household",
			name: "base",
			householdHash: higherBase.householdHash,
			household: withLifeExpectancy(higherBase.household, 95),
		})
		expect(higher.params.horizon).toBe("2085-06-30")
	},
	SLOW_MS,
)

/** The `--horizon` each logged `traj` call named, for the calls that start with `prefix`. */
async function horizonsOf(log: string, prefix: string): Promise<string[]> {
	const file = Bun.file(log)
	const lines = (await file.exists()) ? (await file.text()).split("\n") : []
	return lines
		.filter((line) => line.startsWith(prefix))
		.map((line) => line.match(/--horizon (\S+)/)?.[1] ?? "none")
}

test(
	"a partial reread, a what-if and a breakdown read with the effective horizon, not --horizon",
	async () => {
		const { home } = await ledger("traj-web-horizon-partial-")
		const log = join(home, "..", "argv.log")
		const traj: RunContext = {
			binary: "/bin/sh",
			prefix: ["-c", `printf '%s\\n' "$*" >> "$LOG"; exec "$TRAJ" "$@"`, "traj"],
			env: { ...process.env, TRAJ: BINARY, LOG: log, TRAJ_HOME: home, DO_NOT_TRACK: "1" },
		}
		const editor = editorFor(traj)
		const first = await editor.refresh()
		if (!first.ok) throw new Error(first.error.message)
		const main = await edit(editor, { kind: "set-main-plan", name: "base" })
		expect(main.params.horizon).toBe("2080-06-30")

		await Bun.write(log, "")
		const chance = await editor.reread(
			editRequest({}, JSON.stringify({ chance: { paths: 200, seed: "0123456789abcdef" } })),
			PORT,
		)
		const reread = (await chance.json()) as { ok: boolean; snapshot?: Snapshot }
		expect(reread.ok).toBe(true)
		expect(reread.snapshot?.params.horizon).toBe("2080-06-30")
		const chanceRuns = await horizonsOf(log, "projection chance")
		expect(chanceRuns.length).toBeGreaterThan(0)
		expect(new Set(chanceRuns)).toEqual(new Set(["2080-06-30"]))

		await Bun.write(log, "")
		const whatIf = await editor.whatIf(
			editRequest({}, JSON.stringify({ plan: "base", sets: [], removals: ["flows.car"] })),
			PORT,
		)
		expect(((await whatIf.json()) as { ok: boolean }).ok).toBe(true)
		const whatIfRuns = await horizonsOf(log, "projection run")
		expect(whatIfRuns.length).toBeGreaterThan(0)
		expect(new Set(whatIfRuns)).toEqual(new Set(["2080-06-30"]))

		// A year past the requested --horizon exists only on the effective one.
		const breakdown = await editor.reread(
			editRequest({}, JSON.stringify({ breakdown: { plan: "base", yearStart: 1, year: 2070 } })),
			PORT,
		)
		const answer = breakdownAnswer.parse(await breakdown.json())
		expect(answer.ok && answer.breakdown.ok).toBe(true)
	},
	SLOW_MS,
)

test(
	"a failed scenario show falls back to --horizon and the Dashboard still serves",
	async () => {
		const { home } = await ledger("traj-web-horizon-fallback-")
		trajJson(home, ["scenario", "main", "base", "--json"])
		const prefix = `if [ "$1" = "scenario" ] && [ "$2" = "show" ]; then printf '%s\\n' '{"error":{"code":"internal","exitCode":1,"message":"The household cannot be read."}}' >&2; exit 1; fi; exec "$TRAJ" "$@"`
		const running = await startDashboard({
			traj: {
				binary: "/bin/sh",
				prefix: ["-c", prefix, "traj"],
				env: { ...process.env, TRAJ: BINARY, TRAJ_HOME: home, DO_NOT_TRACK: "1" },
			},
			cliVersion: "test",
			params: PARAMS_HERE,
			records: demoCarryIn(["base"]),
			port: 0,
		})
		if (!running.ok) throw new Error(`the Dashboard did not serve: ${running.error.message}`)
		stops.push(running.server.stop)
		expect(running.server.snapshot.params.horizon).toBe(HORIZON)
		const base = running.server.snapshot.reads.documents["base"]
		expect(base?.ok).toBe(false)
		if (base !== undefined && !base.ok) expect(base.error.code).toBe("internal")
	},
	SLOW_MS,
)
