/**
 * The on-demand P&L read of one viewing month (web ADR 0033). The client sends a month only; the server
 * derives both dates from the month and the Snapshot's As-of. Pure: no I/O, no clock, no `Date`.
 */
import { z } from "zod"
import {
	errorBody,
	type Pnl,
	pnl,
	type Read,
	readOf,
	type Snapshot,
	type SnapshotParams,
} from "../contract"
import { addMonthsTo, firstDayOf, lastDayOf, monthOf, parseMonth } from "../view/viewing-date/month"

/** What a page asks for to read one month's profit and loss. */
export const pnlMonthRequest = z.strictObject({
	month: z.string().refine((month) => parseMonth(month) !== null, "a YYYY-MM month"),
})

/** One request to read one month's P&L. */
export type PnlMonthRequest = z.infer<typeof pnlMonthRequest>

/** What the server answers: the Read of that one month, or a refusal. */
export const pnlMonthAnswer = z.discriminatedUnion("ok", [
	z.strictObject({ ok: z.literal(true), pnl: readOf(pnl) }),
	z.strictObject({ ok: z.literal(false), error: errorBody }),
])

/** One P&L month answer, parsed. */
export type PnlMonthAnswer = z.infer<typeof pnlMonthAnswer>

/** What a page's transport returns for one month's P&L read. */
export type PnlMonthReply =
	| { kind: "read"; read: Read<Pnl> }
	| { kind: "busy" }
	| { kind: "waiting" }
	| { kind: "failed"; message: string; retry: boolean }

/** The hosted Demo's P&L files live under this base-free root. */
export const DEMO_PNL_ROOT = "/demo/pnl/"

/** The one file shape a hosted P&L read may name: a month, and no path of its own. */
export const DEMO_PNL_FILE = /^\d{4}-(0[1-9]|1[0-2])\.json$/

/** The first and last months a P&L read may answer: the first history month (else As-of) through As-of. */
export function pnlMonthRange(params: Pick<SnapshotParams, "asOf" | "historyDates">): {
	first: string
	last: string
} {
	return { first: monthOf(params.historyDates[0] ?? params.asOf), last: monthOf(params.asOf) }
}

/** The argv of one month's P&L. The As-of month is read to the As-of date, a past month to its month-end. */
export function pnlMonthRead(asOf: string, month: string): string[] {
	const until = month === monthOf(asOf) ? asOf : lastDayOf(month)
	return ["report", "pnl", "--since", firstDayOf(month), "--until", until, "--json"]
}

/** Every month of the hosted Demo's P&L files: from the first history month to the As-of month, in order. */
export function pnlMonthFiles(snapshot: Snapshot): { month: string; file: string }[] {
	const range = pnlMonthRange(snapshot.params)
	const files: { month: string; file: string }[] = []
	for (let month = range.first; month <= range.last; month = addMonthsTo(month, 1)) {
		files.push({ month, file: `${month}.json` })
	}
	return files
}
