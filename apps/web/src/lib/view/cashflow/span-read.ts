/**
 * What a Cash flow view shows while it reads another Reporting year or month (web ADR 0036, §5). Pure: the tab's
 * cache supplies the entry, and this only chooses the block and the words. The component places the block.
 */
import type { ProjectionRun, Read } from "../../contract"
import { formatMonth } from "../../format/date"

/** The states one Reporting-year read can be in, seen as data by the view. */
export type ReadEntry =
	| undefined
	| { status: "loading" }
	| { status: "waiting" }
	| { status: "notInDemo" }
	| { status: "failed"; message: string; retry: boolean }
	| { status: "done"; read: Read<ProjectionRun> }

/** The block either view draws for a live read. */
export type ReadBlock =
	| { kind: "status"; message: string }
	| { kind: "notInDemo" }
	| { kind: "failed"; message: string; retry: boolean }
	| { kind: "refused"; read: Read<ProjectionRun> }
	| { kind: "span"; read: Extract<Read<ProjectionRun>, { ok: true }> }

/**
 * Chooses what to show for one read: a status, a failure, a failed Read, or the run's figures. In Year view a
 * finished read of the same plan and start states every year, so `held` serves the view before its own entry.
 */
export function readBlock(
	entry: ReadEntry,
	month: string,
	held: Extract<Read<ProjectionRun>, { ok: true }> | null,
): ReadBlock {
	if (held !== null) return { kind: "span", read: held }
	if (entry === undefined || entry.status === "loading")
		return { kind: "status", message: `Reading the year that holds ${formatMonth(month)}…` }
	if (entry.status === "waiting") return { kind: "status", message: "Waiting for openretire…" }
	if (entry.status === "notInDemo") return { kind: "notInDemo" }
	if (entry.status === "failed")
		return { kind: "failed", message: entry.message, retry: entry.retry }
	if (!entry.read.ok) return { kind: "refused", read: entry.read }
	return { kind: "span", read: entry.read }
}
