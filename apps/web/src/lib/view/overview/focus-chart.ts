import { linePath, type PathPoint } from "../../chart/path"
import {
	type FocusLine,
	type Phase,
	type PlotBox,
	phasePaths,
	placeRows,
	runPath,
} from "./focus-chart-paths"
import type { LabelSide } from "./focus-label-layout"

export type { LabelSide } from "./focus-label-layout"

/** The 10px bar a shortfall draws under zero, from the run-out date to the plan's last year. */
export interface BarSpan {
	readonly x: number
	readonly width: number
	readonly y: number
	readonly height: number
}

/** Everything the chart draws, in pixels, from the rows' chart numbers and the plot's size. */
export interface FocusChartGeometry {
	readonly plot: PlotBox
	readonly zeroY: number
	/** The muted line through the history, broken at every month whose Read states no value. */
	readonly pastLine: string
	readonly foreground: Phase
	readonly accent: Phase | null
	/** The As-of's point, where the muted history joins the plan, or null when the line has no As-of value. */
	readonly join: PathPoint | null
	readonly stop: PathPoint | null
	readonly label: { readonly x: number; readonly y: number; readonly side: LabelSide } | null
	readonly flag: PathPoint | null
	readonly bar: BarSpan | null
	readonly first: PathPoint | null
	readonly last: PathPoint | null
	/** The line's points, in the plot's pixels, in date order. */
	readonly points: readonly PathPoint[]
	/** The history's points, one run per stretch of adjacent closes with values. */
	readonly pastRuns: readonly (readonly PathPoint[])[]
	/** The plan's points, from the As-of on. */
	readonly futurePoints: readonly PathPoint[]
}

const MARGIN = { left: 12, right: 12, top: 16, bottom: 56 }

/** The As-of's point, where history joins the plan: none without an As-of value or history to join. */
function joinOf(line: FocusLine, first: PathPoint | null): PathPoint | null {
	if (line.future[0]?.y === null || line.future[0] === undefined) return null
	return line.past.length > 1 ? first : null
}
const BAR_HEIGHT = 10

/**
 * The chart's geometry: the line through the history and the plan, the stop point, the answer's side, the flag
 * and the bar. `band` is the height reserved above the plot for a box that clears the line nowhere.
 */
export function focusChart(
	line: FocusLine,
	stopDate: string | null,
	endDate: string | null,
	width: number,
	height: number,
	band = 0,
): FocusChartGeometry {
	const plot: PlotBox = {
		left: MARGIN.left,
		right: width - MARGIN.right,
		top: MARGIN.top + band,
		bottom: height - MARGIN.bottom,
	}
	const placement = placeRows(line, plot, stopDate, endDate)
	const phases = phasePaths(placement.future, placement.stop, placement.zeroY)
	const last = placement.points.at(-1) ?? null
	const anchor = placement.stop ?? last
	return {
		plot,
		zeroY: placement.zeroY,
		pastLine: placement.past.map(runPath).join(" "),
		...phases,
		join: joinOf(line, placement.future[0] ?? null),
		stop: placement.stop,
		label: anchor === null ? null : { x: anchor.x, y: anchor.y, side: labelSide(anchor.x, width) },
		flag: last,
		bar:
			placement.stop === null
				? null
				: {
						x: placement.stop.x,
						width: plot.right - placement.stop.x,
						y: placement.zeroY + 4,
						height: BAR_HEIGHT,
					},
		first: placement.points[0] ?? null,
		last,
		points: placement.points,
		pastRuns: placement.past,
		futurePoints: placement.future,
	}
}

/** The answer sits right of the stop until it passes 62% of the width, then left of it. */
export function labelSide(x: number, width: number): LabelSide {
	return x > width * 0.62 ? "left" : "right"
}

/** The gentle dashed curve of a chart with no plan to draw, from the plot's left to its right. */
export function placeholderPath(plot: PlotBox): string {
	const span = plot.right - plot.left
	const rise = plot.bottom - plot.top
	return linePath([
		{ x: plot.left, y: plot.bottom - rise * 0.2 },
		{ x: plot.left + span * 0.33, y: plot.bottom - rise * 0.48 },
		{ x: plot.left + span * 0.66, y: plot.top + rise * 0.3 },
		{ x: plot.right, y: plot.top + rise * 0.12 },
	])
}

/** A small accent flag at a point: its pole, then a pennant to the right. */
export function flagPath(point: PathPoint): string {
	const { x, y } = point
	return `M${x} ${y} L${x} ${y - 13} L${x + 8} ${y - 10} L${x} ${y - 7} Z`
}
