/** The net-worth line's path and the month labels of its x axis. Pure placement only (web ADR 0002). */
import { toChartNumber } from "../../chart/number"
import { formatMonth } from "../../format"
import type { WealthColumn } from "./wealth-points"

/** The net line of one kind: a new move wherever a month states no total. */
export function wealthNet(
	columns: readonly WealthColumn[],
	kind: WealthColumn["kind"],
	x: (date: string) => number,
	y: (value: number) => number,
): string {
	let path = ""
	let down = false
	// The plan's dashed line starts at the join, history's last stated month-end, so the two lines meet.
	const first = columns.findIndex((column) => column.kind === "plan")
	const join = kind === "plan" && first > 0 ? columns[first - 1] : undefined
	if (join?.kind === "history" && join.net !== null) {
		path = `M${x(join.date).toFixed(2)} ${y(toChartNumber(join.net)).toFixed(2)} `
		down = true
	}
	for (const column of columns) {
		if (column.kind !== kind || column.net === null) {
			down = false
			continue
		}
		const px = x(column.date)
		const py = y(toChartNumber(column.net))
		path += `${down ? "L" : "M"}${px.toFixed(2)} ${py.toFixed(2)} `
		down = true
	}
	return path.trim()
}

/** Evenly spaced columns, labelled by the month they close, so the axis names dates the CLI stated. */
export function wealthTicks(
	columns: readonly WealthColumn[],
	x: (date: string) => number,
): { label: string; x: number }[] {
	const count = Math.min(6, columns.length)
	if (count === 0) return []
	const indices = new Set(
		Array.from({ length: count }, (_, tick) =>
			count === 1 ? 0 : Math.round((tick * (columns.length - 1)) / (count - 1)),
		),
	)
	const ticks = [...indices]
		.sort((left, right) => left - right)
		.flatMap((index) => {
			const date = columns[index]?.date
			return date === undefined ? [] : [{ label: formatMonth(date), x: x(date) }]
		})
	return apart(ticks)
}

/** The room one "Mon YYYY" label needs, so two never print over each other where history's months crowd. */
const TICK_ROOM = 64

/** Ticks at least TICK_ROOM apart, keeping the last (the plan's end) over the one before it. */
function apart(ticks: readonly { label: string; x: number }[]): { label: string; x: number }[] {
	const kept: { label: string; x: number }[] = []
	for (const tick of ticks) {
		const last = kept.at(-1)
		if (last === undefined || tick.x - last.x >= TICK_ROOM) kept.push(tick)
		else if (tick === ticks.at(-1)) kept[kept.length - 1] = tick
	}
	return kept
}
