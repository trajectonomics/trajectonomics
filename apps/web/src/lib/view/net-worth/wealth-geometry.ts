/**
 * The pure drawing helpers behind `wealthLayout`: extents, contiguous band areas and the viewing mark.
 * Kept apart so the layout itself only places marks; no figure here is ever shown as text.
 */
import { dayNumber } from "../../chart/date-position"
import type { Extent } from "../../chart/extent"
import { toChartNumber } from "../../chart/number"
import { bandPath, type PathPoint } from "../../chart/path"
import { niceTicks } from "../../chart/ticks"
import type { WealthColumn } from "./wealth-points"

const DATE = /^\d{4}-\d{2}-\d{2}$/

type Span = { readonly lo: number; readonly hi: number }

/** The extent the stacked bands cover, with zero always included. */
function spanExtent(spans: readonly (readonly (Span | null)[])[]): Extent {
	let min = 0
	let max = 0
	for (const row of spans) {
		for (const span of row) {
			if (span === null) continue
			min = Math.min(min, span.lo)
			max = Math.max(max, span.hi)
		}
	}
	return { min, max }
}

/** The extent the net line covers, with zero always included. */
function netExtent(columns: readonly WealthColumn[]): Extent {
	let min = 0
	let max = 0
	for (const column of columns) {
		if (column.net === null) continue
		const value = toChartNumber(column.net)
		min = Math.min(min, value)
		max = Math.max(max, value)
	}
	return { min, max }
}

/** A y domain that rounds out to nice ticks, so the zero rule sits inside the plot. */
export function wealthDomain(
	spans: readonly (readonly (Span | null)[])[],
	columns: readonly WealthColumn[],
): Extent {
	const bands = spanExtent(spans)
	const net = netExtent(columns)
	const ticks = niceTicks({ min: Math.min(bands.min, net.min), max: Math.max(bands.max, net.max) })
	return { min: ticks[0] ?? bands.min, max: ticks.at(-1) ?? bands.max }
}

/** An area path across one contiguous run of a band's spans. */
export function wealthArea(
	run: readonly number[],
	columns: readonly WealthColumn[],
	spans: readonly (Span | null)[],
	x: (date: string) => number,
	y: (value: number) => number,
): string {
	const upper: PathPoint[] = []
	const lower: PathPoint[] = []
	for (const index of run) {
		const span = spans[index]
		if (span === null || span === undefined) continue
		const px = x(columns[index]?.date ?? "")
		upper.push({ x: px, y: y(span.hi) })
		lower.push({ x: px, y: y(span.lo) })
	}
	return bandPath(upper, lower)
}

function keep(runs: number[][], run: number[]): void {
	if (run.length > 0) runs.push(run)
}

/** Contiguous runs of drawn columns, split where the kind changes or a Read left a gap. */
export function wealthRuns(
	columns: readonly WealthColumn[],
	spans: readonly unknown[],
): number[][] {
	const runs: number[][] = []
	let run: number[] = []
	for (let index = 0; index < columns.length; index++) {
		const drawn = spans[index] !== null
		const same = run.length === 0 || columns[run.at(-1) ?? 0]?.kind === columns[index]?.kind
		if (!drawn || !same) {
			keep(runs, run)
			run = joinStart(run, drawn && !same)
		}
		if (drawn) run.push(index)
	}
	keep(runs, run)
	return runs
}

/** The plan's first run starts at the join, so its bands meet history's last month-end with no gap. */
function joinStart(previous: readonly number[], kindChanged: boolean): number[] {
	const join = kindChanged ? previous.at(-1) : undefined
	return join === undefined ? [] : [join]
}

/** Whether a viewing date lies inside the columns' span, so a mark never points off the chart. */
export function wealthMarkWithin(marked: string | null, first: number, last: number): boolean {
	if (marked === null || !DATE.test(marked)) return false
	const day = dayNumber(marked)
	return day >= first && day <= last
}
