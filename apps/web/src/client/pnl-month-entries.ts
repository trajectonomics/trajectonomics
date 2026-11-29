/** The small, non-reactive pieces of the tab's P&L month reads (web ADR 0042). */
import type { Pnl, Read } from "../lib/contract"
import type { PnlMonthReply, PnlMonthRequest } from "../lib/snapshot/pnl-month"

/** Copied from ADR 0020's path read, not shared: five asks in all, outlasting an Edit. */
export const BUSY_WAITS_MS: readonly number[] = [1000, 2000, 4000, 8000]

/** What this tab holds of one month's P&L. */
export type PnlMonthEntry =
	| { status: "loading" }
	| { status: "waiting" }
	| { status: "done"; read: Read<Pnl> }
	| { status: "failed"; message: string; retry: boolean }

/** How a read asks the server; a test passes a transport that does not use the browser. */
export type Transport = (
	request: PnlMonthRequest,
	token: string | null,
	search: string,
) => Promise<PnlMonthReply>

/** Lets a read wait between two asks of a busy server; a test passes one that does not wait. */
export function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

/** The failed Read the page shows when no answer could be had. No command is invented for it. */
export function failedRead(message: string): Read<Pnl> {
	return {
		argv: [],
		ok: false,
		error: { code: "unreachable", exitCode: 1, message },
	}
}

/** Turns a settled transport reply into the entry the tab holds for that month. */
export function settle(reply: Exclude<PnlMonthReply, { kind: "busy" }>): PnlMonthEntry {
	if (reply.kind === "read") return { status: "done", read: reply.read }
	if (reply.kind === "waiting") return { status: "waiting" }
	return { status: "failed", message: reply.message, retry: reply.retry }
}

/** Whether a month's failure may be asked again: a refusal the server made final may not. */
export function canRetry(entry: PnlMonthEntry | undefined): boolean {
	return entry?.status === "failed" && entry.retry
}
