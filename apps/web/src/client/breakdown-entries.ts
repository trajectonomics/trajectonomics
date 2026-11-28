/** The small, non-reactive pieces of the tab's Reporting-year reads (web ADR 0036, §4). */
import type { ProjectionRun, Read } from "../lib/contract"
import type { BreakdownReply, BreakdownRequest } from "../lib/snapshot/breakdown"

/** Copied from ADR 0020's path read, not shared: five asks in all, outlasting an Edit. */
export const BUSY_WAITS_MS: readonly number[] = [1000, 2000, 4000, 8000]

/** What this tab holds of one Reporting year. */
export type BreakdownEntry =
	| { status: "loading" }
	| { status: "waiting" }
	| { status: "done"; read: Read<ProjectionRun> }
	| { status: "failed"; message: string; retry: boolean }

/** How a read asks the server; a test passes a transport that does not use the browser. */
export type Transport = (
	request: BreakdownRequest,
	token: string | null,
	search: string,
) => Promise<BreakdownReply>

export function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

export function keyOf({ plan, yearStart, year }: BreakdownRequest): string {
	return JSON.stringify([plan, yearStart, year])
}

export function settle(reply: Exclude<BreakdownReply, { kind: "busy" }>): BreakdownEntry {
	if (reply.kind === "read") return { status: "done", read: reply.read }
	if (reply.kind === "waiting") return { status: "waiting" }
	return { status: "failed", message: reply.message, retry: reply.retry }
}
