import type { PlanBar } from "./plan-bars"
import { type TickKind, tickText } from "./tick-label"

export const BAR_WIDTH = 720
export const BAR_HEIGHT = 340
/** A slot never gets narrower than this, however many tiers the reader shows. */
export const BAR_MIN_SLOT = 56
/** The SVG and the HTML label row share these insets, so their slots stay aligned. */
export const BAR_INSET = Object.freeze({ left: 56, right: 16 })
/** The air, in viewBox units, between a bar's top and the baseline of its value label. */
export const BAR_LABEL_CLEARANCE = 8

const PADDING = Object.freeze({ ...BAR_INSET, top: 44, bottom: 12 })

/** The chart's inner padding, shared with the standalone SVG export so both use one scale. */
export const BAR_PADDING = PADDING
const PLOT_HEIGHT = BAR_HEIGHT - PADDING.top - PADDING.bottom
const MAX_RATIOS = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]

/**
 * Where a chart puts its plot. `left` is the gutter in viewBox units, grown so an axis tick stays
 * legible where the chart scales down; `top` is the padding that moves the bars under a rough
 * label's headroom. The standalone export keeps the defaults.
 */
export type BarLayout = { left?: number; top?: number }

/** The viewBox width that gives every bar a full slot, whatever the screen width. */
export function barMinWidth(count: number): number {
	return count * BAR_MIN_SLOT + BAR_INSET.left + BAR_INSET.right
}

/** The smallest round maximum at or above a bar's largest figure, in the 1, 1.25, 1.5, 2 ... series. */
export function barMax(value: number): number {
	if (!(value > 0)) return 1
	const magnitude = 10 ** Math.floor(Math.log10(value))
	const normal = value / magnitude
	return (MAX_RATIOS.find((ratio) => normal <= ratio) ?? 10) * magnitude
}

/** One plan's bar: its marks in the chart's coordinates and the bar it was drawn from. */
export type BarMark = {
	bar: PlanBar
	x: number
	width: number
	center: number
	base: number
	y: number
	height: number
	valueY: number
	lowY: number | null
	highY: number | null
	openHigh: boolean
	/** The chart's top, where an open-ended whisker's arrow points. */
	openY: number
}

/** One axis tick: its value, where it sits, and its label in the bars' unit. */
export type BarTick = { value: number; y: number; label: string }

/** Everything the bar chart's SVG draws, computed without a browser. */
export type BarGeometry = {
	width: number
	height: number
	/** The left gutter in viewBox units; the phone layout makes it wider than BAR_INSET.left. */
	left: number
	max: number
	bars: BarMark[]
	yTicks: BarTick[]
}

/**
 * How a chart is laid out when its bars are only some of the picture: `columns` fixes the slot
 * count in a wrapped row, and `max` shares one scale between rows.
 */
export type BarGeometryOptions = { columns?: number; max?: number }

/** Places one bar per plan on a shared scale; a whisker uses the larger of its figures and range. */
export function barGeometry(
	bars: readonly PlanBar[],
	options: BarGeometryOptions & BarLayout = {},
): BarGeometry | null {
	if (bars.length === 0) return null
	const { left = PADDING.left, top = PADDING.top } = options
	const base = top + PLOT_HEIGHT
	const values = bars.map((bar) => Math.max(bar.tokens ?? 0, bar.high ?? 0))
	const max = options.max ?? barMax(Math.max(...values))
	const columns = Math.max(1, options.columns ?? bars.length)
	const yFor = (value: number): number => base - (value / max) * PLOT_HEIGHT
	const width = Math.max(BAR_WIDTH, barMinWidth(columns))
	const slot = (width - left - PADDING.right) / columns
	const barWidth = Math.min(72, slot * 0.56)
	const marks = bars.map((bar, index) => markOf(bar, index, slot, barWidth, yFor, base, left, top))
	const tickKind: TickKind = bars[0]?.unit === "usd" ? "usd" : "tokens"
	const yTicks = Array.from({ length: 6 }, (_, index) => {
		const value = max - (max / 5) * index
		return { value, y: yFor(value), label: tickText(tickKind, value) }
	})
	return { width, height: BAR_HEIGHT + (top - PADDING.top), left, max, bars: marks, yTicks }
}

function markOf(
	bar: PlanBar,
	index: number,
	slot: number,
	width: number,
	yFor: (value: number) => number,
	base: number,
	left: number,
	top: number,
): BarMark {
	const tokensY = bar.tokens === null ? base : yFor(bar.tokens)
	const highY = bar.high === null ? null : yFor(bar.high)
	const topY = highY === null ? tokensY : Math.min(tokensY, highY)
	const x = left + index * slot + (slot - width) / 2
	const y = bar.tokens === null ? base : Math.min(tokensY, base)
	return {
		bar,
		x,
		width,
		center: x + width / 2,
		base,
		y,
		height: base - y,
		valueY: bar.tokens === null ? base - 26 : Math.max(top - BAR_LABEL_CLEARANCE, topY - 10),
		lowY: bar.low === null ? null : yFor(bar.low),
		highY,
		openHigh: bar.kind === "estimate" && bar.high === null,
		openY: top,
	}
}
