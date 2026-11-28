/**
 * The Overview marker (web ADR 0033): the months along the chart's date axis, the keys that move between them,
 * and the words the slider says. Pure: every date and figure comes from the Snapshot's line and its range.
 */
import { formatCompact, formatMoney, formatMonth, maskMoney } from "../../format"
import { addMonthsTo, firstDayOf, lastDayOf, monthOf, monthsBetween } from "../viewing-date/month"
import { monthAt, monthCount, type ViewingRange } from "../viewing-date/range"
import type { NetWorthAt } from "../viewing-date/rows"
import { offsetWords } from "../viewing-date/words"
import { type ChartRow, extentOf, type PlotBox, xOf, yAt } from "./focus-chart-axis"

/** One month on the chart's date axis, at its x in pixels. */
export interface MarkerStop {
	readonly month: string
	readonly x: number
}

/** The compact label and the exact words a screen reader hears for one month of the line. */
export interface MarkerWords {
	readonly label: string
	readonly valueText: string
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

/** The dot on the picked row's value, or null when no row states the month. */
export function markerY(month: string, rows: readonly ChartRow[], plot: PlotBox): number | null {
	const row = rows.filter((one) => monthOf(one.to) === month && one.y !== null).at(-1)
	if (row === undefined || row.y === null) return null
	return yAt(row.y, extentOf(rows), plot)
}

/** The figure a month states, as the CLI wrote it, in the run's currency. */
function amountOf(at: NetWorthAt, currency: string): string | null {
	switch (at.kind) {
		case "future":
			return at.row.netWorth
		case "today":
		case "past": {
			if (!at.read.ok) return null
			const total = at.read.data.totals?.find((one) => one.currency === currency)
			return total?.amount ?? null
		}
		default:
			return null
	}
}

/** The compact label and the exact words a screen reader hears for one month of the line. */
export function markerWords(
	at: NetWorthAt,
	month: string,
	range: ViewingRange,
	currency: string,
	hidden: boolean,
): MarkerWords {
	const when = formatMonth(month)
	const offset = `${when}, ${offsetWords(monthsBetween(range.asOf, month))}, `
	if (at.kind === "ranOut") {
		return { label: `${when} · ran out`, valueText: `${offset}the plan has run out` }
	}
	const amount = amountOf(at, currency)
	if (amount === null) return { label: `${when} · no figure`, valueText: `${when}, no figure` }
	const figure = hidden ? "hidden" : `${formatMoney(amount)} ${currency}`
	const shown = hidden ? maskMoney(formatCompact(amount)) : formatCompact(amount)
	return { label: `${when} · ${shown}`, valueText: `${offset}net worth ${figure}` }
}
