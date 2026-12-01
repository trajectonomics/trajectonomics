// The answers of the write path that are not an Edit's own result: a refusal, a preview and an error envelope
// ([serve-edit.ts](serve-edit.ts)). The request bodies are read in serve-edit-read.ts.
import type { ErrorBody } from "../src/lib/contract"
import type { Edit } from "../src/lib/edit/edit"
import type { EditRun } from "./edit-run"
import { json } from "./serve-respond"
import type { SaveLeft } from "./serve-setup-resume"
import { resumableAfter } from "./serve-setup-resume"
import type { SnapshotRun } from "./snapshot-run"

/** The exit code a refusal carries: the write path refuses rather than runs, so none of traj's codes fits. */
export const REFUSED_EXIT_CODE = 1

/** An error envelope at a status: a failed Edit answers 200, with its error as data. */
export function failure(status: number, error: ErrorBody): Response {
	return json(status, JSON.stringify({ ok: false, error }))
}

/**
 * Answers a save-setup refusal past the guard: the error, whether the re-read is exactly what this save's own writes
 * left (`resumable`), and the Snapshot read after it, so the page replaces its hashes and main mark before it retries
 * (web ADR 0053). A failed read answers the refusal alone, with no base.
 */
function answerRefused(run: SnapshotRun, error: ErrorBody, written: SaveLeft | null): Response {
	const answer = {
		ok: false,
		error,
		resumable: run.ok && resumableAfter(run.snapshot, written),
	}
	return json(200, JSON.stringify(run.ok ? { ...answer, snapshot: run.snapshot } : answer))
}

/** Answers a refused Edit: a save-setup past its guard re-reads first, and any other refusal stands alone. */
export async function answerEditRefusal(
	failed: EditRun & { ok: false },
	edit: Edit,
	refresh: () => Promise<SnapshotRun>,
): Promise<Response> {
	if (edit.kind !== "save-setup" || failed.guarded === true) return failure(200, failed.error)
	return answerRefused(await refresh(), failed.error, failed.written ?? null)
}

/**
 * Answers a preview: the dry run's own result, with no Snapshot, because nothing was written.
 */
export function answerPreview(result: unknown): Response {
	return json(200, `{"ok":true,"preview":true,"result":${JSON.stringify(result)}}`)
}

/**
 * Answers a `record-actuals` preview: the import's own rows, with no Snapshot, because nothing was written.
 */
export function answerPreviewImport(imported: unknown): Response {
	return json(200, `{"ok":true,"preview":true,"imported":${JSON.stringify(imported)}}`)
}

/** A refused request: its status, its code and the sentence a person reads. */
export function refused(status: number, code: string, message: string): Response {
	return failure(status, { code, exitCode: REFUSED_EXIT_CODE, message })
}
