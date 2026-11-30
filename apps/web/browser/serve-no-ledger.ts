// Serves an editable Dashboard whose TRAJ_HOME holds no ledger: the first-run Start screens' browser check. It makes its
// own scratch directory and leaves it on exit or a signal, and it never writes a ledger before the page asks for one.
import { join } from "node:path"
import { makeScratch } from "../scripts/scratch"
import { startDashboard } from "../scripts/serve"
import type { PlanParams } from "../src/lib/snapshot"
import { resolveScratchTraj } from "./scratch-cli"

const PARAMS: PlanParams = {
	asOf: "2026-11-30",
	horizon: "2053-12-31",
	scenarios: [],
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

const scratch = await makeScratch("traj-web-start-")
const home = join(scratch, "traj-home")
const traj = await resolveScratchTraj(scratch)
const running = await startDashboard({
	traj: { binary: traj, env: { ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" } },
	cliVersion: "browser",
	params: PARAMS,
	records: [],
	port: 0,
})
if (!running.ok) {
	console.error(`The no-ledger Dashboard did not start: ${running.error.message}`)
	process.exit(1)
}
console.log(JSON.stringify({ url: running.server.url, home, traj }))
