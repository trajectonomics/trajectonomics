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
	return [...indices]
		.sort((left, right) => left - right)
		.flatMap((index) => {
			const date = columns[index]?.date
			return date === undefined ? [] : [{ label: formatMonth(date), x: x(date) }]
		})
}
