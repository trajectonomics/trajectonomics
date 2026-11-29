// The scratch ledger the Milestone form's end-to-end tests run against, through the workspace's own traj: the
// withdrawals test's hand-worked plan (no interest, no inflation, two expenses) with a Milestone of each stored kind,
// a household of one person, and an editor over it (cli ADR 0064, web ADR 0035).

import { join } from "node:path"
import { type HouseholdDocument, scenarioDocument, scenarioShow } from "../src/lib/contract"
import { type EditAnswer, editAnswer } from "../src/lib/edit/answer"
import { type MilestonePlan, milestonePlanOf } from "../src/lib/view/milestones/plan"
import { copyDemoLedger } from "./demo-ledger.test-support"
import { BINARY } from "./edit-fixture.test-support"
import { editRequest, PARAMS, TOKEN } from "./edit-request.test-support"
import { recorded } from "./editor-running.test-support"
import { makeScratch, removeScratch } from "./scratch"
import { createEditor, type Editor } from "./serve-edit"
import { AS_OF, handDocument } from "./withdrawals-document.test-support"

export { AS_OF }
export const PLAN = "milestones"

/** The household: one holder, born January 1990, whose age a Milestone may pin to. */
export const HOUSEHOLD: HouseholdDocument = {
	schemaVersion: 1,
	people: [{ id: "me", role: "holder", born: "1990-01", lifeExpectancy: 90 }],
	anchors: [],
}

/** The Milestones the plan starts with: the kinds a save reads back, and two that form a cycle when one is edited. */
const MILESTONES = [
	{
		id: "retire",
		combine: "all",
		criteria: [{ id: "date", kind: "date", on: "2027-06-01" }],
	},
	{
		id: "wealth",
		combine: "all",
		criteria: [
			{
				id: "amount",
				kind: "metric",
				metric: "netWorth",
				op: "atLeast",
				amount: "1000000.00",
				terms: "nominal",
			},
		],
	},
	{
		id: "cycle-a",
		combine: "all",
		criteria: [{ id: "after", kind: "milestone", milestone: "cycle-b", months: 1 }],
	},
	{
		id: "cycle-b",
		combine: "all",
		criteria: [{ id: "date", kind: "date", on: "2027-07-01" }],
	},
]

let scratch = ""
let home = ""
let editor: Editor | null = null

function env(): NodeJS.ProcessEnv {
	return { ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" }
}

export function traj(argv: string[], stdin?: unknown): string {
	const input = stdin === undefined ? undefined : new TextEncoder().encode(JSON.stringify(stdin))
	const run = Bun.spawnSync([BINARY, ...argv], { env: env(), stdin: input })
	if (run.exitCode !== 0) throw new Error(run.stderr.toString() || run.stdout.toString())
	return run.stdout.toString()
}

/** The plan a Milestone form writes with: its `scenario show` Read, with the document in its decimal form. */
export function planOf(): MilestonePlan {
	const text = traj(["scenario", "show", "--decimal", "--json", "--", PLAN])
	return milestonePlanOf(PLAN, scenarioShow.parse(JSON.parse(text)), AS_OF)
}

/** Builds the ledger, applies the hand plan with its Milestones and household, and starts the editor over it. */
export async function setupMilestones(): Promise<Editor> {
	scratch = await makeScratch("traj-web-milestones-")
	home = join(scratch, "traj-home")
	const demo = await copyDemoLedger({ binary: BINARY, home, scratch })
	const base = scenarioDocument.parse(
		JSON.parse(traj(["scenario", "show", "--decimal", "--json", "--", "base"])).scenario.document,
	)
	const [bank, fund] = base.accounts
	if (bank === undefined || fund === undefined) throw new Error("the demo plan has its accounts")
	const hand = handDocument(base, { bank: bank.id, fund: fund.id, loan: demo.loan })
	const document = { ...hand, milestones: MILESTONES }
	traj(["scenario", "apply", PLAN, "--file", "-", "--decimal", "--json"], document)
	traj(["scenario", "household", PLAN, "--file", "-", "--json"], HOUSEHOLD)
	const next = createEditor({
		traj: { binary: BINARY, env: env() },
		cliVersion: "test",
		params: { ...PARAMS, asOf: AS_OF, horizon: "2030-12-31", scenarios: [PLAN] },
		records: [],
		token: TOKEN,
	})
	const first = await next.refresh()
	if (!first.ok) throw new Error(first.error.message)
	editor = recorded(next)
	return editor
}

/** `POST /edit`: the answer is the new Snapshot, or the error as data. */
export async function post(body: unknown): Promise<EditAnswer> {
	if (editor === null) throw new Error("the editor is not set up")
	const response = await editor.edit(editRequest({}, JSON.stringify(body)), 4321)
	return editAnswer.parse(await response.json())
}

export async function disposeMilestones(): Promise<void> {
	if (scratch !== "") await removeScratch(scratch)
}
