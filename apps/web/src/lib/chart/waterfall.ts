import type { WaterfallColumn, WaterfallConnector, WaterfallEntry } from "./waterfall-types"

const SIDE_PAD = 6
const GAP = 8
const PLOT_TOP = 18
const NAME_ROOM = 34
const SHORT_ZERO_FRACTION = 0.45

function round(value: number): number {
	return Math.round(value * 100) / 100
}

interface Placement {
	readonly y: number
	readonly h: number
	readonly level: number
}

/** Where one bar sits and what level it leaves for the next. */
function place(
	entry: WaterfallEntry,
	index: number,
	level: number,
	scale: number,
	zeroY: number,
): Placement {
	// A bar never has a negative height: a value below zero places nothing.
	const value = Math.max(0, entry.value)
	if (entry.kind === "step") {
		const top = Math.max(0, level)
		return { y: zeroY - top * scale, h: Math.min(value, top) * scale, level: level - value }
	}
	if (entry.kind === "left") {
		const left = Math.max(0, level)
		return { y: zeroY - left * scale, h: left * scale, level }
	}
	const h = value * scale
	if (entry.kind === "unmet") return { y: zeroY, h, level }
	// A total after the first is a subtotal: the steps below no longer carry into this one.
	if (entry.kind === "total" && index > 0) return { y: zeroY - h, h, level: value }
	return { y: zeroY - h, h, level }
}

/**
 * Places a waterfall's bars in a box. The tallest bar standing on zero (a total or a result) sets the scale: steps walk down from its level, a later total
 * is a subtotal that starts again from its own figure, and a result stands on zero with no level carried into it.
 * `short` drops zero below the top so a bar can hang from it, as an unmet amount does.
 */
export function waterfallLayout(
	entries: readonly WaterfallEntry[],
	width: number,
	height: number,
	opts: { short?: boolean } = {},
): { columns: WaterfallColumn[]; connectors: WaterfallConnector[]; zeroY: number } {
	const plotBottom = height - NAME_ROOM
	const zeroY = opts.short ? PLOT_TOP + (plotBottom - PLOT_TOP) * SHORT_ZERO_FRACTION : plotBottom
	const positive = Math.max(
		0,
		...entries
			.filter((entry, index) => index === 0 || entry.kind === "total" || entry.kind === "result")
			.map((entry) => entry.value),
	)
	const negative = Math.max(
		0,
		...entries.filter((entry) => entry.kind === "unmet").map((entry) => entry.value),
	)
	const positiveRoom = zeroY - PLOT_TOP
	const negativeRoom = plotBottom - zeroY
	const scale =
		positive === 0 && negative === 0
			? 0
			: Math.min(
					positive === 0 ? Infinity : positiveRoom / positive,
					negative === 0 ? Infinity : negativeRoom / negative,
				)
	const count = entries.length
	const inner = Math.max(count, width - 2 * SIDE_PAD)
	const w = Math.max(1, (inner - GAP * (count - 1)) / count)

	let level = Math.max(0, entries[0]?.value ?? 0)
	const columns = entries.map((entry, index): WaterfallColumn => {
		const placed = place(entry, index, level, scale, zeroY)
		level = placed.level
		return {
			x: round(SIDE_PAD + index * (w + GAP)),
			y: round(placed.y),
			w: round(w),
			h: round(placed.h),
			kind: entry.kind,
			key: entry.key,
			name: entry.name,
			amount: entry.amount,
		}
	})
	return { columns, connectors: waterfallConnectors(columns), zeroY: round(zeroY) }
}

/** The dashed levels between neighbours. An unmet bar hangs below zero and a result stands on it, so neither gets one. */
export function waterfallConnectors(columns: readonly WaterfallColumn[]): WaterfallConnector[] {
	return columns.flatMap((column, index) => {
		const next = columns[index + 1]
		if (next === undefined || next.kind === "unmet" || next.kind === "result") return []
		const y = column.kind === "total" || column.kind === "unmet" ? column.y : column.y + column.h
		return [{ x1: round(column.x + column.w), y1: round(y), x2: round(next.x), y2: round(y) }]
	})
}
