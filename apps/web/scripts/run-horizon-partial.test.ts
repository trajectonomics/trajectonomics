// The household horizon on a partial read (cli ADR-0090): after a whole read derived the horizon from the main
// plan, a chance reread, a what-if and a year breakdown run with that effective horizon, never the requested one.
import { afterAll, expect, test } from "bun:test"
import { join } from "node:path"
import type { Snapshot } from "../src/lib/contract"
import { breakdownAnswer } from "../src/lib/snapshot/breakdown"
import { BINARY, SLOW_MS } from "./edit-fixture.test-support"
import { editRequest, PORT } from "./edit-request.test-support"
import {
	horizonEdit as edit,
	horizonEditor as editorFor,
	horizonLedger,
} from "./run-horizon.test-support"
import type { RunContext } from "./run-traj"
import { removeScratch } from "./scratch"

const scrubs: string[] = []

afterAll(async () => {
	for (const dir of scrubs) await removeScratch(dir)
})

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
		const { home } = await horizonLedger("traj-web-horizon-partial-", scrubs)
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
