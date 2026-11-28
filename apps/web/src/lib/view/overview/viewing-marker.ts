/**
 * The Overview marker (web ADR 0033): the months along the chart's date axis, the keys that move between them,
 * and where the rule, dot and pointer land. Pure: every date comes from the Snapshot's line and its range.
 */

import { addMonthsTo, firstDayOf, lastDayOf, monthOf } from "../viewing-date/month"
import { monthAt, monthCount, type ViewingRange } from "../viewing-date/range"
import type { NetWorthAt } from "../viewing-date/rows"
import { type ChartRow, extentOf, type PlotBox, xOf, yAt } from "./focus-chart-axis"
import { amountOf } from "./marker-words"

/** One month on the chart's date axis, at its x in pixels. */
export interface MarkerStop {
	readonly month: string
	readonly x: number
}

const STEPS: Readonly<Record<string, number>> = {
	ArrowRight: 1,
	ArrowUp: 1,
	ArrowLeft: -1,
	ArrowDown: -1,
	PageUp: 12,
	PageDown: -12,
}

/** The month a key moves to, stopped at the range's ends; null for a key that does not move the date. */
export function markerKey(key: string, month: string, range: ViewingRange): string | null {
	if (key === "Home") return range.asOf
	if (key === "End") return range.last
	const step = STEPS[key]
	return step === undefined ? null : clamp(addMonthsTo(month, step), range)
}

/** Keeps a month inside the range, so neither a key nor a drag leaves it. */
function clamp(month: string, range: ViewingRange): string {
	return month < range.first ? range.first : month > range.last ? range.last : month
}

/** The month whose stop is nearest an x on the chart, or null when the chart has no stops. */
export function nearestMonth(x: number, stops: readonly MarkerStop[]): string | null {
	let found: MarkerStop | null = null
	for (const stop of stops) {
		if (found === null || Math.abs(stop.x - x) < Math.abs(found.x - x)) found = stop
	}
	return found?.month ?? null
}

/** One stop per month of the range, at the x of its row's date (or the month's own end when no row states it). */
export function markerStops(
	range: ViewingRange,
	dates: (month: string) => string,
	rows: readonly ChartRow[],
	endDate: string | null,
	plot: PlotBox,
): MarkerStop[] {
	return Array.from({ length: monthCount(range) }, (_, index) => {
		const month = monthAt(index, range)
		return { month, x: xOf(dates(month), rows, endDate, plot) }
	})
}

/** The date a month's row states, or its own month-end before the As-of and its first day after it. */
export function markerDate(month: string, range: ViewingRange, rows: readonly ChartRow[]): string {
	const dates = rows.filter((row) => monthOf(row.to) === month).map((row) => row.to)
	return dates.at(-1) ?? (month <= range.asOf ? lastDayOf(month) : firstDayOf(month))
}

/**
 * The dot on the picked row's value. A roll-up month without a `monthly` read has no figure of its own, so it
 * draws no dot beside "no figure" even when the chart's line passes through that month.
 */
export function markerY(
	month: string,
	rows: readonly ChartRow[],
	plot: PlotBox,
	at: NetWorthAt,
	currency: string,
): number | null {
	if (amountOf(at, currency) === null) return null
	const row = rows.filter((one) => monthOf(one.to) === month && one.y !== null).at(-1)
	if (row === undefined || row.y === null) return null
	return yAt(row.y, extentOf(rows), plot)
}

/** The chart-axis x a pointer's client x names, from the hit area's box and the plot's own left edge. */
export function markerPointerX(
	clientX: number,
	boxLeft: number,
	boxWidth: number,
	plot: PlotBox,
): number {
	const share = boxWidth > 0 ? (clientX - boxLeft) / boxWidth : 0
	return plot.left + share * (plot.right - plot.left)
}
