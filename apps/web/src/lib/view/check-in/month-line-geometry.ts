/**
 * The pure drawing of the Check in line: x by index, y from zero, and a 64px band held for the answer.
 * No figure is shown here; a number only places a mark.
 */
import { toChartNumber } from "../../chart/number"
import { areaPath, linePath, type PathPoint } from "../../chart/path"
import type { CheckInLine, LinePoint } from "./month-line"

/** The top band the compact answer and its date are written in, above every mark. */
export const ANSWER_BAND = 64
const INSET = 8

export interface CheckInGeometry {
	/** The solid month-end line, split where a month failed. */
	readonly past: string
	/** The fill under the solid line, down to zero. */
	readonly area: string
	/** The dashed plan line, starting at today's dot. */
	readonly plan: string
	readonly today: PathPoint
	/** The y of zero net worth: the fill and the baseline meet here, above the bottom when a month is below zero. */
	readonly zeroY: number
	readonly planEnd: PathPoint | null
}

type Placed = LinePoint & { readonly x: number }

/** Even spacing by index: `count` marks sit between the same two insets, whatever the dates say. */
function xAt(index: number, count: number, width: number): number {
	if (count <= 1) return width / 2
	return INSET + (index * Math.max(0, width - 2 * INSET)) / (count - 1)
}

/** Contiguous runs of drawn marks, so a failed month leaves a gap rather than a bridge. */
function runs(points: readonly Placed[], y: (value: number) => number): PathPoint[][] {
	const out: PathPoint[][] = []
	let run: PathPoint[] = []
	for (const point of points) {
		if (point.y === null) {
			if (run.length > 0) out.push(run)
			run = []
			continue
		}
		run.push({ x: point.x, y: y(point.y) })
	}
	if (run.length > 0) out.push(run)
	return out
}

/** A scale whose zero is the baseline: the smallest month looks small, and only the extent places marks. */
export function checkInGeometry(line: CheckInLine, width: number, height: number): CheckInGeometry {
	const marks: readonly LinePoint[] = [
		...line.past,
		{ date: line.today.date, amount: line.today.amount, y: toChartNumber(line.today.amount) },
		...line.plan,
	]
	const placed: Placed[] = marks.map((point, index) => ({
		...point,
		x: xAt(index, marks.length, width),
	}))
	const values = placed.flatMap((point) => (point.y === null ? [] : [point.y]))
	const min = Math.min(0, ...values)
	const max = Math.max(0, ...values)
	const bottom = Math.max(ANSWER_BAND, height)
	const extent = max - min
	const yAt = (value: number): number =>
		extent === 0 ? bottom : ANSWER_BAND + ((max - value) / extent) * (bottom - ANSWER_BAND)
	const solid = line.past.length === 0 ? [] : runs(placed.slice(0, line.past.length + 1), yAt)
	const past = solid.map((run) => linePath(run)).join(" ")
	const zeroY = yAt(0)
	const area = solid.map((run) => areaPath(run, zeroY)).join(" ")
	const current = placed[line.past.length]
	const today: PathPoint = { x: current?.x ?? width / 2, y: yAt(toChartNumber(line.today.amount)) }
	const following = placed.slice(line.past.length + 1)
	const plan =
		following.length === 0
			? ""
			: linePath([today, ...following.map((point) => ({ x: point.x, y: yAt(point.y ?? 0) }))])
	const last = following.at(-1)
	return {
		past,
		area,
		plan,
		today,
		zeroY,
		planEnd: last === undefined || last.y === null ? null : { x: last.x, y: yAt(last.y) },
	}
}
