// A scratch ledger for the setup's save-setup tests: its editor, and the reads that check what the save wrote.

import { join } from "node:path"
import { type ScenarioShow, type Snapshot, scenarioShow } from "../src/lib/contract"
import type { SetupEdit } from "../src/lib/edit/setup-edit"
import { BINARY } from "./edit-fixture.test-support"
import { editRequest, PARAMS, PORT, TOKEN } from "./edit-request.test-support"
import { makeScratch, removeScratch } from "./scratch"
import { createEditor, type Editor } from "./serve-edit"
import { spawnCapture } from "./spawn"

/** The Snapshot's As-of the fixtures state, and a horizon past every life end they name. */
export const AS_OF = "2026-12-01"
export const HORIZON = "2115-12-31"
export const PLAN = "My plan"

/** An Edit's answer as the page parses it: the Snapshot, or the CLI's or server's error as data. */
export type Answer =
	| { ok: true; snapshot: Snapshot }
	| { ok: false; error: { code: string; message: string; path?: string } }

/** The two hashes a re-save sends, as the Snapshot states them. */
export type Hashes = { contentHash: string; householdHash: string }

let home = ""
const made: string[] = []

const env = () => ({ ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" })

/** Runs one traj call on the current scratch ledger, answering its stdout or throwing the CLI's words. */
export async function traj(argv: string[], stdin?: string): Promise<string> {
	const run = await spawnCapture([BINARY, ...argv], { env: env(), stdin })
	if (run.code !== 0) throw new Error(run.stderr.trim() || run.stdout.trim())
	return run.stdout
}

/** A new scratch ledger after `init`, its held Snapshot read, and its editor. */
export async function openLedger(): Promise<Editor> {
	const dir = await makeScratch("traj-web-setup-")
	made.push(dir)
	home = join(dir, "traj-home")
	await traj(["init"])
	const editor = createEditor({
		traj: { binary: BINARY, env: env() },
		cliVersion: "test",
		params: { ...PARAMS, asOf: AS_OF, horizon: HORIZON },
		records: [],
		token: TOKEN,
	})
	const run = await editor.refresh()
	if (!run.ok) throw new Error(run.error.message)
	return editor
}

/** Removes every scratch ledger this file made. */
export async function disposeLedgers(): Promise<void> {
	for (const dir of made) await removeScratch(dir)
}

/** Posts one save-setup body, as the page does. */
export async function save(editor: Editor, body: SetupEdit): Promise<Answer> {
	const response = await editor.edit(editRequest({}, JSON.stringify(body)), PORT)
	return (await response.json()) as Answer
}

/** The plan the Snapshot answer holds; throws when the save did not answer with it. */
export function planOf(answer: Answer): ScenarioShow["scenario"] {
	if (!answer.ok) throw new Error(`${answer.error.code}: ${answer.error.message}`)
	const read = answer.snapshot.reads.documents[PLAN]
	if (read?.ok !== true) throw new Error(`the Snapshot holds no ${PLAN} read`)
	return read.data.scenario
}

/** The two hashes a re-save sends, from the plan a Snapshot states. */
export function hashesOf(plan: ScenarioShow["scenario"]): Hashes {
	return { contentHash: plan.contentHash, householdHash: plan.householdHash }
}

/** `traj scenario show`, with the household, anchors, owners, milestone and tax the save wrote. */
export async function show(): Promise<ScenarioShow["scenario"]> {
	const text = await traj(["scenario", "show", "--decimal", "--json", "--", PLAN])
	return scenarioShow.parse(JSON.parse(text)).scenario
}

/** The stop-work Milestone's date, which the household's age anchor wrote. */
export function stopDate(plan: ScenarioShow["scenario"]): string | undefined {
	const milestone = (plan.document.milestones ?? []).find(
		(entry) => (entry as { id?: string }).id === "stop-work",
	) as { criteria?: { on?: string }[] } | undefined
	return milestone?.criteria?.[0]?.on
}
