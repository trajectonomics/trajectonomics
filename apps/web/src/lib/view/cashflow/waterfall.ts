import type { CashflowFocus } from "./focus"
import { type WaterfallKind, waterfallEntries } from "./waterfall-entries"

export type { WaterfallKind } from "./waterfall-entries"

export interface WaterfallColumn {
	readonly x: number
	readonly y: number
	readonly w: number
	readonly h: number
	readonly kind: WaterfallKind
	readonly key: string
	readonly name: string
	readonly amount: string
}

export interface WaterfallConnector {
	readonly x1: number
	readonly y1: number
	readonly x2: number
	readonly y2: number
}

const SIDE_PAD = 6
const GAP = 8
const PLOT_TOP = 18
const NAME_ROOM = 34
const SHORT_ZERO_FRACTION = 0.45

function round(value: number): number {
	return Math.round(value * 100) / 100
}

export function waterfallColumns(
	focus: CashflowFocus,
	width: number,
	height: number,
): WaterfallColumn[] {
	const entries = waterfallEntries(focus)
	const plotBottom = height - NAME_ROOM
	const zeroY = focus.short ? PLOT_TOP + (plotBottom - PLOT_TOP) * SHORT_ZERO_FRACTION : plotBottom
	// Every step walks down from the top of Money in, so Money in sets the height above zero.
	const positive = Math.max(0, entries[0]?.value ?? 0)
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

	let level = positive
	return entries.map((entry, index): WaterfallColumn => {
		const x = SIDE_PAD + index * (w + GAP)
		let y: number
		let h: number
		if (entry.kind === "total") {
			h = entry.value * scale
			y = zeroY - h
		} else if (entry.kind === "unmet") {
			h = entry.value * scale
			y = zeroY
		} else if (entry.kind === "step") {
			const top = Math.max(0, level)
			level -= entry.value
			y = zeroY - top * scale
			h = Math.min(entry.value, top) * scale
		} else {
			h = Math.max(0, level) * scale
			y = zeroY - h
		}
		return {
			x: round(x),
			y: round(y),
			w: round(w),
			h: round(h),
			kind: entry.kind,
			key: entry.key,
			name: entry.name,
			amount: entry.amount,
		}
	})
}

export function waterfallConnectors(columns: readonly WaterfallColumn[]): WaterfallConnector[] {
	return columns.flatMap((column, index) => {
		const next = columns[index + 1]
		// A short span's Unmet hangs below the zero line, so no level carries into it.
		if (next === undefined || next.kind === "unmet") return []
		const y = column.kind === "total" || column.kind === "unmet" ? column.y : column.y + column.h
		return [{ x1: round(column.x + column.w), y1: round(y), x2: round(next.x), y2: round(y) }]
	})
}
