import { areaPath, type PathPoint } from "../../chart/path"
import type { FocusChartGeometry } from "./focus-chart"

export interface ViewingAreas {
	readonly before: string
	readonly after: string
}

/**
 * Areas split at x. `after` covers every run (history runs, then the future) right of x: it starts at the
 * interpolated point, closes at zeroY, and uses one subpath per run so a history gap stays open. `before` is
 * the future run left of x. A null x gives null.
 */
export function viewingAreas(chart: FocusChartGeometry, x: number | null): ViewingAreas | null {
	if (x === null) return null
	const after: string[] = []
	for (const run of [...chart.pastRuns, chart.futurePoints]) {
		const right = rightOf(run, x)
		if (right.length > 0) after.push(areaPath(right, chart.zeroY))
	}
	return { after: after.join(" "), before: areaPath(leftOf(chart.futurePoints, x), chart.zeroY) }
}

/** Split only while a viewing marker and a stop exist; otherwise the chart keeps its phase areas. */
export function viewingAreasFor(chart: FocusChartGeometry, x: number | null): ViewingAreas | null {
	return x === null || chart.accent === null ? null : viewingAreas(chart, x)
}

/** The part of a run at or right of x, starting at the point where a segment crosses x. */
function rightOf(run: readonly PathPoint[], x: number): PathPoint[] {
	const first = run[0]
	if (first === undefined) return []
	if (first.x >= x) return [...run]
	for (let index = 1; index < run.length; index++) {
		const previous = run[index - 1]
		const point = run[index]
		if (previous === undefined || point === undefined) continue
		if (point.x === x) return run.slice(index)
		if (point.x > x) return [{ x, y: between(previous, point, x) }, ...run.slice(index)]
	}
	return []
}

/** The part of a run at or left of x, ending at the point where a segment crosses x. */
function leftOf(run: readonly PathPoint[], x: number): PathPoint[] {
	const left: PathPoint[] = []
	for (const point of run) {
		if (point.x > x) {
			const previous = left.at(-1)
			if (previous !== undefined) left.push({ x, y: between(previous, point, x) })
			break
		}
		left.push(point)
		if (point.x === x) break
	}
	return left
}

/** A segment's y at an x between its ends. */
function between(start: PathPoint, end: PathPoint, x: number): number {
	const span = end.x - start.x
	return span === 0 ? start.y : start.y + ((end.y - start.y) * (x - start.x)) / span
}
