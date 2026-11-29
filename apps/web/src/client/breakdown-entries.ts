/** The small, non-reactive pieces of the tab's Reporting-year reads (web ADR 0036, §4). */
import type { ProjectionRun, Read } from "../lib/contract"
import type { BreakdownReply, BreakdownRequest } from "../lib/snapshot/breakdown"

/** Copied from ADR 0020's path read, not shared: five asks in all, outlasting an Edit. */
export const BUSY_WAITS_MS: readonly number[] = [1000, 2000, 4000, 8000]

/** What this tab holds of one Reporting year. */
export type BreakdownEntry =
	| { status: "loading" }
	| { status: "waiting" }
	| { status: "notInDemo" }
	| { status: "done"; read: Read<ProjectionRun> }
	| { status: "failed"; message: string; retry: boolean }

/** How a read asks the server; a test passes a transport that does not use the browser. */
export type Transport = (
	request: BreakdownRequest,
	token: string | null,
	search: string,
) => Promise<BreakdownReply>

/** Lets a read wait between two asks of a busy server; a test passes one that does not wait. */
export function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

/** The one cache key of a request: its plan, year start and year, in that order. */
export function keyOf({ plan, yearStart, year }: BreakdownRequest): string {
	return JSON.stringify([plan, yearStart, year])
}

/** A tab's entries with one key taken out, so a dropped or retried read is not held. */
export function without(
	entries: Record<string, BreakdownEntry>,
	key: string,
): Record<string, BreakdownEntry> {
	const next = { ...entries }
	delete next[key]
	return next
}

/** Turns a settled transport reply into the entry the tab holds for that key. */
export function settle(reply: Exclude<BreakdownReply, { kind: "busy" }>): BreakdownEntry {
	if (reply.kind === "read") return { status: "done", read: reply.read }
	if (reply.kind === "waiting") return { status: "waiting" }
	if (reply.kind === "notInDemo") return { status: "notInDemo" }
	return { status: "failed", message: reply.message, retry: reply.retry }
}
