import { toChartNumber } from "../../chart/number"
import type { AmountRow, CurrencyTotal, Pnl } from "../../contract"
import { formatDate } from "../../format"
import { directedAmount } from "../../format/direction"
import { ONE_PLAN_MVP } from "../mvp"

/** The P&L card's state for the change the CLI states over the period. */
export type PnlChange = "ok" | "info" | null

/** The profit and loss card: the period, the CLI's totals, and its three largest rows. */
export interface PnlView {
	readonly period: string
	readonly totals: readonly CurrencyTotal[]
	readonly largest: readonly AmountRow[]
	readonly hasRows: boolean
	/** Set when the total is not stated because the rows' sum is out of range; the rows are still stated. */
	readonly note: string | null
	/** The sign of the CLI's net total: "ok" for money in, "info" for money out (spending is not bad news), null when zero, absent, or the currencies disagree. */
	readonly change: PnlChange
}

/** The P&L card's reading of one `report pnl` Read. */
export function pnlView(data: Pnl): PnlView {
	const totals = data.totals ?? []
	return {
		period: periodOf(data),
		totals,
		note: unavailableTotalNote(data),
		largest: largestRows(data.rows, 3),
		hasRows: data.rows.length > 0,
		change: changeOf(totals),
	}
}

/**
 * The direction of the CLI's net total, read from the amount's sign as ADR 0030 reads it: a leading
 * minus is money out, no sign is money in, and zero has no direction. Null when the currencies disagree.
 */
function changeOf(totals: readonly CurrencyTotal[]): PnlChange {
	const words = totals.map((total) => directedAmount(total.amount, "net").word)
	const first = words[0]
	if (first === undefined || first === null) return null
	if (!words.every((word) => word === first)) return null
	return first === "Money in" ? "ok" : "info"
}

/** The card's own note when the total is out of range: it names where every row is stated only when that page is offered. */
function unavailableTotalNote(data: Pnl): string | null {
	if (data.totals !== null) return null
	// One-plan MVP: do not name the hidden Ledger page (web ADR 0051).
	if (ONE_PLAN_MVP) return "Some rows could not be added up, so the total is not stated."
	return "The total is not stated: every account is in range, but their sum exceeds the safe integer range. The largest rows are below; the Ledger page states every row."
}

function periodOf(data: Pnl): string {
	const until = formatDate(data.until)
	return data.since === null ? `Up to ${until}` : `${formatDate(data.since)} to ${until}`
}

/**
 * The rows of greatest size, largest first. Size orders the rows only: a row's amount is shown as
 * the CLI states it. Rows of equal size keep the CLI's own order, since the sort is stable.
 */
export function largestRows(rows: readonly AmountRow[], count: number): AmountRow[] {
	return rows
		.map((row) => ({ row, size: Math.abs(toChartNumber(row.amount)) }))
		.sort((a, b) => b.size - a.size)
		.slice(0, count)
		.map((entry) => entry.row)
}
