import type { PathPoint } from "../../chart/path"
import { monthOf } from "../viewing-date/month"
import type { FocusChartGeometry } from "./focus-chart"
import type { PlotBox } from "./focus-chart-axis"
import { curveYsIn } from "./focus-label-layout"
import type { FocusView } from "./focus-types"
import { stopFlagWords } from "./focus-words"

/** The words' measured box, in chart units, when they sit beside the stop pennant. */
export const STOP_WORDS_BOX = { width: 140, height: 16 } as const

export interface StopWordsPlacement {
	readonly x: number
	readonly y: number
	readonly anchor: "start" | "end"
}

/** The words the pennant carries, their place, and whether the big label already says them. */
export interface StopWords extends StopWordsPlacement {
	readonly text: string
	readonly hidden: boolean
}

/**
 * Beside the pennant: right of the pole (x + 10, anchor start) until the stop passes 62% of the width, then left
 * (x - 4, anchor end). The words hang just under the line, so they read as the pennant's: the baseline sits 16px
 * below the line's lowest point inside the box's span (curveYsIn), and never above the stop itself. When that
 * leaves the plot, they sit above instead: 4px over the line's highest point there, never lower than the
 * pennant's top (stop.y - 15), clamped to plot.top + 12.
 */
export function stopWordsAt(
	points: readonly PathPoint[],
	plot: PlotBox,
	stop: PathPoint,
	width: number,
): StopWordsPlacement {
	const left = stop.x > width * 0.62
	// Right of the pole, the words slide left as far as needed to end inside the plot; under the line they stay clear of it.
	const x = left ? stop.x - 4 : Math.min(stop.x + 10, plot.right - STOP_WORDS_BOX.width)
	const from = left ? x - STOP_WORDS_BOX.width : x
	const to = left ? x : x + STOP_WORDS_BOX.width
	const ys = curveYsIn(points, from, to)
	const lowest = Math.max(stop.y, ...ys)
	const highest = Math.min(stop.y, ...ys)
	const under = lowest + 16
	const above = Math.max(Math.min(highest - 4, stop.y - 15), plot.top + 12)
	return {
		x,
		y: under <= plot.bottom - 4 ? under : above,
		anchor: left ? "end" : "start",
	}
}

/** The stop's words and place, or null when the chart has no stop; hidden while the marker names that month. */
export function stopWordsFor(
	focus: FocusView,
	chart: FocusChartGeometry,
	width: number,
	viewingMonth: string | null,
): StopWords | null {
	if (chart.stop === null || focus.stopDate === null) return null
	return {
		...stopWordsAt(chart.points, chart.plot, chart.stop, width),
		text: stopFlagWords(focus),
		hidden: viewingMonth === monthOf(focus.stopDate),
	}
}
