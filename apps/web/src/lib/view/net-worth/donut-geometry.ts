/**
 * The two rings at one viewing month (web ADR 0046). Pure geometry: every `value` came from `toChartNumber` in the
 * view model, and is used to place an arc and never shown as a figure.
 */
import type { CompositionAt, DonutPart } from "./composition-at"
import { DONUT_GAP, type DonutArc, ringArc } from "./donut-arc"

export { DONUT_GAP, type DonutArc, ringArc } from "./donut-arc"

/** The four radii of one donut: a thick outer ring, a gap, a thin debt ring, then the hole. */
export interface DonutRadii {
	readonly outerOut: number
	readonly outerIn: number
	readonly innerOut: number
	readonly innerIn: number
}

const TURN = Math.PI * 2

export function donutRadii(size: number): DonutRadii {
	const outerOut = size / 2 - 2
	// Thin rings leave a hole wide enough for the compact net worth.
	const outerIn = outerOut - size * 0.11
	const innerOut = outerIn - size * 0.03
	return { outerOut, outerIn, innerOut, innerIn: innerOut - size * 0.045 }
}

/** One ring's parts on the shared angle scale, with the gap kept inside each part's own sweep. */
function ring(
	parts: readonly DonutPart[],
	scale: number,
	cx: number,
	cy: number,
	rOut: number,
	rIn: number,
): DonutArc[] {
	const arcs: DonutArc[] = []
	let cursor = 0
	for (const part of parts) {
		const width = scale === 0 ? 0 : (part.value / scale) * TURN
		const from = cursor + DONUT_GAP / 2
		const to = cursor + width - DONUT_GAP / 2
		if (to > from)
			arcs.push({ key: part.key, tone: part.tone, d: ringArc(cx, cy, rOut, rIn, from, to) })
		cursor += width
	}
	return arcs
}

/**
 * A full circle is the larger of what you own and what you owe. The outer ring owns the whole scale when assets
 * lead; the inner ring fills it when debts lead, leaving the outer track to show the shortfall. The rest of the
 * inner ring, after the debts, is the net worth arc.
 */
export function donutLayout(
	composition: CompositionAt,
	size: number,
): { readonly outer: readonly DonutArc[]; readonly inner: readonly DonutArc[] } {
	const cx = size / 2
	const radii = donutRadii(size)
	const owned = composition.assets.reduce((sum, part) => sum + part.value, 0)
	const owed = composition.debts.reduce((sum, part) => sum + part.value, 0)
	const scale = Math.max(owned, owed)
	const outer = ring(composition.assets, scale, cx, cx, radii.outerOut, radii.outerIn)
	const inner = ring(composition.debts, scale, cx, cx, radii.innerOut, radii.innerIn)
	if (scale === 0) {
		return {
			outer: [
				{ key: "track", tone: "track", d: ringArc(cx, cx, radii.outerOut, radii.outerIn, 0, TURN) },
			],
			inner,
		}
	}
	if (owned < scale) {
		outer.push({
			key: "track",
			tone: "track",
			d: ringArc(cx, cx, radii.outerOut, radii.outerIn, (owned / scale) * TURN, TURN),
		})
	}
	if (owed < scale) {
		inner.push({
			key: "net",
			tone: "net",
			d: ringArc(
				cx,
				cx,
				radii.innerOut,
				radii.innerIn,
				(owed / scale) * TURN + DONUT_GAP / 2,
				TURN,
			),
		})
	}
	return { outer, inner }
}
