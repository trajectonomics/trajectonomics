/** The P&L card of one viewing month (web ADR 0033). Pure: the page passes the month's Read, if one has landed. */
import type { Pnl, Read, Snapshot } from "../../contract"
import { formatMonth } from "../../format/date"
import { pnlMonthRange } from "../../snapshot/pnl-month"
import { mapRead } from "../overview/map-read"
import { type PnlView, pnlView } from "../overview/pnl"

/** The note a future month shows where its P&L would be. */
export const FUTURE_PNL_NOTE = "No ledger figures for a future month."

/** What the Net worth page draws as its P&L card at one viewing month. */
export type PnlMonthState =
	| { kind: "ok"; title: string; view: PnlView; read: Read<PnlView> }
	| { kind: "loading"; title: string }
	| { kind: "failed"; title: string; read: Read<unknown> }
	| { kind: "future"; title: string; note: string }
	| { kind: "none" }

/** The card's title: the As-of month is month to date, every other month is the month itself. */
function titleOf(month: string, asOf: string): string {
	const name = formatMonth(month)
	return month === asOf ? `P&L, ${name} to date` : `P&L, ${name}`
}

/** The state of the P&L card at one month, from the Snapshot and the tab's read of that month. */
export function pnlMonthView(
	snapshot: Snapshot,
	month: string,
	loaded: Read<Pnl> | "loading" | null,
): PnlMonthState {
	const range = pnlMonthRange(snapshot.params)
	if (month < range.first) return { kind: "none" }
	const title = titleOf(month, range.last)
	if (month > range.last) return { kind: "future", title, note: FUTURE_PNL_NOTE }
	if (loaded === null || loaded === "loading") return { kind: "loading", title }
	if (!loaded.ok) return { kind: "failed", title, read: loaded }
	return { kind: "ok", title, view: pnlView(loaded.data), read: mapRead(loaded, pnlView) }
}
