import { BAR_INSET, BAR_LABEL_CLEARANCE, BAR_PADDING } from "./bar-chart"
import { barFigureText } from "./bar-words"
import type { PlanBar } from "./plan-bars"

/** The font sizes, in CSS pixels, of a bar's two labels at its rendered slot width. */
export type LabelSize = { value: number; meta: number }

/**
 * The narrowest the y-axis gutter may render, in CSS pixels: an eight-pixel tick in the mono face
 * still fits beside the gridline at the longest label a tick writes.
 */
export const AXIS_MIN_INSET_PX = 40
/** The air between a tick's text and the gridline, in CSS pixels. */
export const AXIS_GAP_PX = 4

const clamp = (min: number, value: number, max: number): number =>
	Math.min(max, Math.max(min, value))

/** A meta line is always "barely used"; its width is measured at this many characters. */
const META_CHARS = 11
/** The rendered font is wider than the em the old 0.6 estimate allowed for. */
const VALUE_EM = 0.7
const META_EM = 0.62
/** Leave air between a label and the next bar's label. */
const BREATHING_PX = 6

/**
 * Size both labels from the pixels a slot actually renders at and the length of the longest
 * value label the chart draws, so a crowded chart cannot let neighbouring labels collide while
 * a wide slot stays legible.
 */
export function labelScale(slotPx: number, valueChars: number): LabelSize {
	const room = slotPx - BREATHING_PX
	if (!(room > 0)) return { value: 8, meta: 7 }
	return {
		value: clamp(8, room / (Math.max(1, valueChars) * VALUE_EM), 15),
		meta: clamp(7, room / (META_CHARS * META_EM), 11),
	}
}

/** The font size of an axis tick that must fit inside the inset gutter, in CSS pixels. */
export function axisFont(insetPx: number, tickChars: number): number {
	const room = insetPx - 8
	if (!(room > 0)) return 8
	return clamp(8, room / (Math.max(1, tickChars) * META_EM), 11)
}

/**
 * On a phone the gutter can be narrower than the eight-pixel axis floor. A tick cut off at the
 * left edge is worse than a slightly smaller one, so shrink further only when it must fit. The
 * gap between the text and the gridline comes out of the gutter first.
 */
export function axisFit(insetPx: number, tickChars: number): number {
	const wanted = axisFont(insetPx, tickChars)
	const room = insetPx - AXIS_GAP_PX
	if (room <= 0) return wanted
	return Math.min(wanted, room / (Math.max(1, tickChars) * META_EM))
}

/**
 * The smallest viewBox y a value label can take so that neither its own line nor the "barely
 * used" line above it crosses the chart's top edge. Font sizes arrive in CSS pixels, so a
 * scaled SVG needs them in viewBox units before they can be compared with a mark's y.
 */
export function labelTop(
	viewBoxWidth: number,
	plotWidth: number,
	valuePx: number,
	metaPx: number,
	hasRough: boolean,
): number {
	const toVb = plotWidth > 0 ? viewBoxWidth / plotWidth : 1
	const valueVb = valuePx * toVb
	const metaVb = metaPx * toVb
	return valueVb * 1.05 + (hasRough ? metaVb * 1.35 : 0) + 2
}

/** The lines drawn above one bar, in the component's words and order. */
export function barValueLines(bar: PlanBar): string[] {
	if (bar.kind === "collecting") {
		return [`${bar.collecting?.seen ?? 0} of ${bar.collecting?.of ?? 0}`, "days"]
	}
	if (bar.kind === "estimate") return [`≈ ${barFigureText(bar)}`]
	if (bar.kind === "fallback") return [barFigureText(bar)]
	return ["–"]
}

/** Every label size the chart needs: fonts in CSS pixels, datums in viewBox units. */
export type BarLabelMetrics = {
	value: number
	meta: number
	axis: number
	/** The smallest baseline a value label may take. */
	top: number
	/** The left gutter, never thinner than a phone-legible tick. */
	left: number
	/** The space between a tick's text and the gridline. */
	gap: number
	/** The plot's top padding: a rough label's headroom pushes the bars down, not the label up. */
	plotTop: number
}

/** Measure the labels from the bars drawn and the plot's real width, never the bar count alone. */
export function barLabelMetrics(
	bars: readonly PlanBar[],
	ticks: readonly { label: string }[],
	viewBoxWidth: number,
	plotWidth: number,
): BarLabelMetrics {
	// A viewBox unit is worth more CSS pixels the narrower the plot renders, so the axis gutter
	// grows with that scale instead of shrinking with the whole picture.
	const scale = viewBoxWidth > 0 && plotWidth > 0 ? viewBoxWidth / plotWidth : 1
	const left = Math.max(BAR_INSET.left, AXIS_MIN_INSET_PX * scale)
	const slotPx =
		viewBoxWidth > 0
			? (plotWidth * (viewBoxWidth - left - BAR_INSET.right)) /
				viewBoxWidth /
				Math.max(1, bars.length)
			: 0
	const chars = Math.max(1, ...bars.flatMap(barValueLines).map((line) => line.length))
	const tickChars = Math.max(1, ...ticks.map((tick) => tick.label.length))
	const insetPx = viewBoxWidth > 0 ? (left * plotWidth) / viewBoxWidth : 0
	const { value, meta } = labelScale(slotPx, chars)
	const top = labelTop(
		viewBoxWidth,
		plotWidth,
		value,
		meta,
		bars.some((bar) => bar.rough),
	)
	return {
		value,
		meta,
		axis: axisFit(insetPx, tickChars),
		top,
		left,
		gap: AXIS_GAP_PX * scale,
		plotTop: Math.max(BAR_PADDING.top, top + BAR_LABEL_CLEARANCE),
	}
}
