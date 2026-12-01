// The write path of the loopback server: the session token, and POST /edit, which runs one Edit through
// traj, re-reads the Snapshot and answers it ([ADR 0008](../docs/adr/0008-the-dashboard-edits-scenarios-through-traj-on-loopback.md)).
import type { Snapshot } from "../src/lib/contract"
import { followEdit } from "../src/lib/edit/follow"
import { createEditGate } from "./edit-gate"
import { changedBy, paramsAfter, rereadInputs } from "./run-reread"
import { createAdmit } from "./serve-admit"
import { runEdit } from "./serve-apply"
import { failure, readEdit, readReread } from "./serve-edit-answer"
import type { Editor, EditorOptions } from "./serve-editor"
import { ledgerDenial } from "./serve-ledger-gate"
import { effectiveParams } from "./serve-params"
import { recordActuals } from "./serve-record-actuals"
import { recordValues } from "./serve-record-values"
import { inputsStillReadable } from "./serve-reread-inputs"
import { answerSession } from "./serve-session"
import { answerSingleRead } from "./serve-single-read"
import { answerOf, answerWritten } from "./serve-snapshot-answer"
import { answerWhatIf } from "./serve-what-if"
import { runSnapshot, type SnapshotRun } from "./snapshot-run"

export type { Editor, EditorOptions }

/** Creates the editor for one server. The token is the one the server made at start. */
export function createEditor(options: EditorOptions): Editor {
	let params = options.params
	let body: string | null = null
	let held: Snapshot | null = null
	// True after a whole read failed, as after a write that landed: until a whole read succeeds, no reread keeps reads from before it.
	let behind = false
	// True from a write that landed while its read failed, until a whole read succeeds: the served body lacks that write.
	let unread = false
	const gate = createEditGate()
	const admit = createAdmit({ gate, token: options.token, ready: () => body !== null })
	const { traj, cliVersion, records } = options

	/** Keeps a Snapshot that ran as the served body and as the one a later reread may keep reads of. */
	function keep(run: SnapshotRun): SnapshotRun {
		if (run.ok) {
			// `params` keeps the requested `--horizon` and `horizonFrom`; the Snapshot records the effective horizon a whole read derived from them (cli ADR-0090).
			body = JSON.stringify(run.snapshot)
			held = run.snapshot
			unread = false
		}
		return run
	}

	async function refresh(): Promise<SnapshotRun> {
		const run = keep(await runSnapshot(traj, cliVersion, params, records, true))
		behind = !run.ok
		return run
	}

	/** The read after a write that landed. */
	async function readWritten(): Promise<SnapshotRun> {
		const run = await refresh()
		if (!run.ok) unread = true
		return run
	}

	/** The Edit's own run: dry first, then the real write, then the Snapshot read again. */
	async function apply(request: Request): Promise<Response> {
		const read = await readEdit(request)
		if (!read.ok) return failure(400, read.error)
		const { edit } = read
		const denial = await ledgerDenial({ held, route: "edit", editKind: edit.kind, refresh })
		if (denial !== null) return denial
		if (edit.kind === "record-values")
			return recordValues({ traj: options.traj, held, refresh: readWritten }, edit)
		if (edit.kind === "record-actuals")
			return recordActuals({ traj: options.traj, held, refresh: readWritten }, edit)
		const run = await runEdit(options.traj, edit, held)
		if (!run.ok) return failure(200, run.error)
		// The write is in, so `params` follows it before the read: a failed read still leaves Reload reading what it made.
		params = followEdit(params, edit)
		// An EditRun that ran is a Stated (its `ok` is not read).
		return answerWritten(await readWritten(), run)
	}

	/** Reads the Snapshot again, with the allowance or chance inputs the body states, and answers it, or the CLI's error as data; or reads one path, one Reporting year's breakdown or one month's P&L. */
	async function rereadAnswer(request: Request): Promise<Response> {
		const read = await readReread(request)
		if (!read.ok) return failure(400, read.error)
		// One path, Reporting year or P&L month is read alone: nothing held, served or written changes.
		const effective = effectiveParams(params, held)
		const single = await answerSingleRead(read.reread, effective, held, traj, records)
		if (single !== null) return single
		const stored = held?.reads.scenarios.ok
			? held.reads.scenarios.data.scenarios.map((plan) => plan.name)
			: []
		params = paramsAfter(params, read.reread, stored)
		const changed = changedBy(read.reread)
		// Only those inputs changed: run only the reads that depend on them, if nothing else moved (run-reread.ts).
		if (!inputsStillReadable(changed, held, behind)) return answerOf(await refresh())
		return answerOf(keep(await rereadInputs(traj, cliVersion, params, held, records, changed)))
	}

	return {
		get body() {
			return body
		},
		refresh,
		session: (request, port) => answerSession(request, port, { token: options.token, unread }),
		edit: (request, port) => admit(request, port, () => apply(request)),
		reread: (request, port) =>
			admit(request, port, async () => {
				const denial = await ledgerDenial({ held, route: "reread", refresh })
				return denial ?? rereadAnswer(request)
			}),
		whatIf: (request, port) =>
			admit(
				request,
				port,
				async () =>
					(await ledgerDenial({ held, route: "what-if", refresh })) ??
					answerWhatIf(request, effectiveParams(params, held), traj, records),
			),
	}
}
