/**
 * What the Month view shows while it reads another year's months (web ADR 0036, §5). Pure: the tab's cache
 * supplies the entry, and this only chooses the block and the words. The component places the block.
 */
import type { ProjectionRun, Read } from "../../contract"
import { formatMonth } from "../../format/date"

/** The states one Reporting-year read can be in, seen as data by the view. */
export type MonthReadEntry =
	| undefined
	| { status: "loading" }
	| { status: "waiting" }
	| { status: "failed"; message: string; retry: boolean }
	| { status: "done"; read: Read<ProjectionRun> }

/** The block the Month view draws for a live read. */
export type MonthReadBlock =
	| { kind: "status"; message: string }
	| { kind: "failed"; message: string; retry: boolean }
	| { kind: "refused"; read: Read<ProjectionRun> }
	| { kind: "span"; read: Extract<Read<ProjectionRun>, { ok: true }> }

/** Chooses what to show for one read: a status, a failure, a failed Read, or the month's figures. */
export function monthReadBlock(entry: MonthReadEntry, month: string): MonthReadBlock {
	if (entry === undefined || entry.status === "loading")
		return { kind: "status", message: `Reading the year that holds ${formatMonth(month)}…` }
	if (entry.status === "waiting") return { kind: "status", message: "Waiting for traj…" }
	if (entry.status === "failed")
		return { kind: "failed", message: entry.message, retry: entry.retry }
	if (!entry.read.ok) return { kind: "refused", read: entry.read }
	return { kind: "span", read: entry.read }
}
