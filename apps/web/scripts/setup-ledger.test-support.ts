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

/** The CLI's refusal, as an Edit's answer states it. */
export type Refusal = { code: string; message: string; path?: string }

export type Answer =
	| { ok: true; snapshot: Snapshot }
	| { ok: false; error: Refusal; snapshot?: Snapshot; resumable?: boolean }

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

async function freshHome(prefix: string): Promise<void> {
	const dir = await makeScratch(prefix)
	made.push(dir)
	home = join(dir, "traj-home")
	await traj(["init"])
}

/** A new scratch ledger after `init`, its held Snapshot read at the given horizon, and its editor. */
export function openLedger(horizon: string = HORIZON): Promise<Editor> {
	return openScriptedLedger("traj-web-setup-", undefined, horizon)
}

/** A `traj` around the workspace binary that makes "My plan" just before the create's dry apply, as another process could. */
const MADE_WHILE_SAVED = `
if [ "$1" = scenario ] && [ "$2" = apply ] && [ "$3" = "My plan" ]; then
	case " $* " in *" --dry-run "*) "$TRAJ_REAL" scenario apply "My plan" --template --as-of ${AS_OF} --json >/dev/null ;; esac
fi
exec "$TRAJ_REAL" "$@"
`

/** A `traj` around the workspace binary whose plan list fails busy once `busy` sits beside the ledger. */
const BUSY_LIST = `
if [ "$1" = scenario ] && [ "$2" = list ] && [ -e "$TRAJ_HOME/../busy" ]; then
	printf '%s\\n' '{"error":{"code":"database_busy","exitCode":2,"message":"The ledger is busy."}}' >&2; exit 2
fi
exec "$TRAJ_REAL" "$@"
`

/** A new scratch ledger whose `traj` makes "My plan" just before the save's dry apply. */
export function openRacedLedger(): Promise<Editor> {
	return openScriptedLedger("traj-web-setup-raced-", MADE_WHILE_SAVED)
}

/** A new scratch ledger read once by the workspace `traj`, or through a `/bin/sh` `script` around it. */
export async function openScriptedLedger(
	prefix: string,
	script?: string,
	horizon: string = HORIZON,
): Promise<Editor> {
	await freshHome(prefix)
	const editor = createEditor({
		traj:
			script === undefined
				? { binary: BINARY, env: env() }
				: {
						binary: "/bin/sh",
						prefix: ["-c", script, "traj"],
						env: { ...env(), TRAJ_REAL: BINARY },
					},
		cliVersion: "test",
		params: { ...PARAMS, asOf: AS_OF, horizon },
		records: [],
		token: TOKEN,
	})
	const run = await editor.refresh()
	return run.ok ? editor : Promise.reject(new Error(run.error.message))
}

/** Sets a flag file beside the current scratch ledger, which a wrapping `traj` reads. */
export function flag(name: string): Promise<number> {
	return Bun.write(join(home, "..", name), "")
}

/** A new scratch ledger, read once, whose plan list fails busy from then on: the save's own guard read. */
export async function openBusyListLedger(): Promise<Editor> {
	const editor = await openScriptedLedger("traj-web-setup-busy-", BUSY_LIST)
	await Bun.write(join(home, "..", "busy"), "")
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

/** The plan the answer's Snapshot holds, refused or not; throws when it carries none. */
export function planOf(answer: Answer): ScenarioShow["scenario"] {
	if (!answer.ok && answer.snapshot === undefined) {
		throw new Error(`${answer.error.code}: ${answer.error.message}`)
	}
	if (answer.snapshot === undefined) throw new Error("the answer carries no Snapshot")
	const read = answer.snapshot.reads.documents[PLAN]
	if (read?.ok !== true) throw new Error(`the Snapshot holds no ${PLAN} read`)
	return read.data.scenario
}

export async function hashesNow(editor: Editor): Promise<Hashes> {
	const run = await editor.refresh()
	if (!run.ok) throw new Error(run.error.message)
	const read = run.snapshot.reads.documents[PLAN]
	if (read?.ok !== true) throw new Error(`the Snapshot holds no ${PLAN} read`)
	return hashesOf(read.data.scenario)
}

export function hashesOf(plan: ScenarioShow["scenario"]): Hashes {
	return { contentHash: plan.contentHash, householdHash: plan.householdHash }
}

/** `traj scenario show`, with the household, anchors, owners, milestone and tax the save wrote. */
export async function show(): Promise<ScenarioShow["scenario"]> {
	const text = await traj(["scenario", "show", "--decimal", "--json", "--", PLAN])
	return scenarioShow.parse(JSON.parse(text)).scenario
}
