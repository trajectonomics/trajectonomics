import { areaPath, linePath, type PathPoint } from "../../chart/path"
import {
	type ChartRow,
	extentOf,
	type FocusLine,
	type PlotBox,
	stopY,
	xOf,
	yAt,
} from "./focus-chart-axis"

export type { ChartRow, FocusLine, PlotBox } from "./focus-chart-axis"

/** The line and the fill under it, one phase of the chart. */
export interface Phase {
	readonly line: string
	readonly area: string
}

/** The line's points, the stop date's point, and the line's zero, all in the plot's pixels. */
export interface Placement {
	/** Every point of the line that has a value, in order: the history, the As-of, then the plan. */
	readonly points: readonly PathPoint[]
	/** The history's points, broken at every gap: the part before the As-of, drawn muted. */
	readonly past: readonly (readonly PathPoint[])[]
	/** The points from the As-of on, which the stop splits into the two phases. */
	readonly future: readonly PathPoint[]
	readonly stop: PathPoint | null
	readonly zeroY: number
}

/** The line's rows in order, the As-of counted once where it ends `past` and opens `future`. */
export function lineRows(line: FocusLine): readonly ChartRow[] {
	const join = line.past.at(-1)
	const first = line.future[0]
	const shares = join !== undefined && first !== undefined && join.to === first.to
	return [...line.past, ...line.future.slice(shares ? 1 : 0)]
}

/** The line's points and the stop point, on a date axis that starts at the first history month-end. */
export function placeRows(
	line: FocusLine,
	plot: PlotBox,
	stopDate: string | null,
	endDate: string | null,
): Placement {
	const rows = lineRows(line)
	const extent = extentOf(rows)
	const placed = (row: ChartRow): readonly PathPoint[] =>
		row.y === null ? [] : [{ x: xOf(row.to, rows, endDate, plot), y: yAt(row.y, extent, plot) }]
	return {
		points: rows.flatMap(placed),
		past: runsOf(line.past, placed),
		future: line.future.flatMap(placed),
		stop:
			stopDate === null || rows.length === 0
				? null
				: { x: xOf(stopDate, rows, endDate, plot), y: stopY(rows, stopDate, extent, plot) },
		zeroY: yAt(0, extent, plot),
	}
}

/** The history's points, one run per stretch of adjacent months that state a value: a gap breaks the line. */
function runsOf(
	rows: readonly ChartRow[],
	placed: (row: ChartRow) => readonly PathPoint[],
): readonly (readonly PathPoint[])[] {
	const runs: PathPoint[][] = []
	let run: PathPoint[] = []
	for (const row of rows) {
		const [point] = placed(row)
		if (point === undefined) {
			if (run.length > 0) runs.push(run)
			run = []
		} else {
			run.push(point)
		}
	}
	if (run.length > 0) runs.push(run)
	return runs
}

/** The two phases of the line and the fill under each: everything before the stop, and everything after it. */
export function phasePaths(
	points: readonly PathPoint[],
	stop: PathPoint | null,
	zeroY: number,
): { foreground: Phase; accent: Phase | null } {
	if (stop === null) return { foreground: phaseOf(points, zeroY), accent: null }
	const before = points.filter((point) => point.x < stop.x)
	const after = points.filter((point) => point.x > stop.x)
	return {
		foreground: phaseOf([...before, stop], zeroY),
		accent: phaseOf([stop, ...after], zeroY),
	}
}

function phaseOf(points: readonly PathPoint[], zeroY: number): Phase {
	return { line: runPath(points), area: areaPath(points, zeroY) }
}

/**
 * A run's path. A lone point gets a zero-length segment, so a round cap paints it as a dot: a move on its
 * own paints nothing.
 */
export function runPath(points: readonly PathPoint[]): string {
	return points.length === 1 ? `${linePath(points)} h0` : linePath(points)
}
