// Serves an editable Dashboard over a scratch TRAJ_HOME for the first-run browser checks. As `none` (the default) the
// home holds no ledger; `empty`, `plan` or `accounts` seeds one with the workspace command line before the server
// starts, so the start gate is checked against a real ledger. The scratch directory goes on exit or a signal, and no
// seed ever touches the owner's ~/.traj.
import { join } from "node:path"
import { makeScratch } from "../scripts/scratch"
import { startDashboard } from "../scripts/serve"
import { spawnCapture } from "../scripts/spawn"
import type { PlanParams } from "../src/lib/snapshot"
import { resolveScratchTraj } from "./scratch-cli"

/** What the scratch home holds before the server starts. */
type Seed = "none" | "empty" | "plan" | "accounts"

const AS_OF = "2026-11-30"
const seed = (process.argv[2] ?? "none") as Seed

/** The setup plan's household: one adult in a version 3 household, the mark the setup's own plan carries (design I). */
const HOUSEHOLD = {
	schemaVersion: 3,
	people: [
		{
			id: "me",
			displayLabel: "Ploy",
			role: "holder",
			born: "2003-06",
			lifeExpectancy: 90,
			gender: "woman",
			work: "teacher",
		},
	],
	anchors: [],
	owners: [],
}

const scratch = await makeScratch("traj-web-start-")
const home = join(scratch, "traj-home")
const traj = await resolveScratchTraj(scratch)
const env = { ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" }

/** Runs one `traj` write the seed needs, and stops with its message when it fails. */
async function seedRun(argv: string[], stdin?: string): Promise<void> {
	const made = await spawnCapture([traj, ...argv, "--json"], { env, stdin })
	if (made.code !== 0) {
		console.error(`The ${seed} start home could not run ${argv.join(" ")}: ${made.stderr.trim()}`)
		process.exit(1)
	}
}

if (seed !== "none") await seedRun(["init"])
if (seed === "plan") {
	await seedRun(["scenario", "apply", "My plan", "--template", "--as-of", AS_OF])
	// The as-of template carries a zero spending Stream too. This ledger stopped after Work, so Spending is next.
	await seedRun(["scenario", "apply", "My plan", "--without", "flows.spending"])
	await seedRun(["scenario", "main", "My plan"])
	await seedRun(["scenario", "household", "My plan", "--file", "-"], JSON.stringify(HOUSEHOLD))
}
if (seed === "accounts") {
	await seedRun(["account", "add", "Bank", "--type", "asset", "--currency", "THB"])
}

const PARAMS: PlanParams = {
	asOf: AS_OF,
	horizon: "2053-12-31",
	horizonFrom: null,
	scenarios: seed === "plan" ? ["My plan"] : [],
	compare: null,
	birthDate: null,
	ages: [],
	monthly: false,
	carryIn: false,
	chance: null,
	allowances: null,
	futures: false,
	readPaths: false,
}

const running = await startDashboard({
	traj: { binary: traj, env },
	cliVersion: "browser",
	params: PARAMS,
	records: [],
	port: 0,
})
if (!running.ok) {
	console.error(`The ${seed} start Dashboard did not start: ${running.error.message}`)
	process.exit(1)
}
console.log(JSON.stringify({ url: running.server.url, home, traj }))
