/**
 * The point the Overview's big label follows (the owner's viewing-date feedback): the viewing dot when a marker
 * is drawn, else the As-of point while a What-if lens owns the line. Pure: the dates come from the chart's line.
 */
import { monthOf } from "../viewing-date/month"
import type { ViewingRange } from "../viewing-date/range"
import type { NetWorthAt } from "../viewing-date/rows"
import { type ChartRow, extentOf, type FocusLine, type PlotBox, xOf, yAt } from "./focus-chart-axis"
import { lineRows } from "./focus-chart-paths"
import { markerY } from "./marker-y"
import { type MarkerStop, markerDate, markerStops } from "./viewing-marker"

/** The month and point the big label sits beside, with the rows and stops the marker also uses. */
export interface ViewingPoint {
	readonly rows: readonly ChartRow[]
	readonly stops: readonly MarkerStop[]
	readonly month: string
	readonly x: number
	readonly y: number | null
}

/** The viewing dot when a marker is drawn, else the As-of's point; both carry the line's rows and month stops. */
export function viewingPoint(
	line: FocusLine,
	marker: { month: string; range: ViewingRange; at: NetWorthAt } | null,
	endDate: string | null,
	plot: PlotBox,
	currency: string,
): ViewingPoint {
	const rows = lineRows(line)
	const asOfDate = line.past.at(-1)?.to ?? ""
	const asOfMonth = asOfDate === "" ? "" : monthOf(asOfDate)
	if (marker === null) {
		const asOf = line.future[0]
		return {
			rows,
			stops: [],
			month: asOfMonth,
			x: asOfDate === "" ? plot.left : xOf(asOfDate, rows, endDate, plot),
			y: asOf?.y === null || asOf === undefined ? null : yAt(asOf.y, extentOf(rows), plot),
		}
	}
	const chosen = marker
	const stops = markerStops(
		chosen.range,
		(m) => markerDate(m, chosen.range, rows),
		rows,
		endDate,
		plot,
	)
	return {
		rows,
		stops,
		month: chosen.month,
		x: stops.find((stop) => stop.month === chosen.month)?.x ?? plot.left,
		y: markerY(chosen.month, rows, plot, chosen.at, currency),
	}
}
