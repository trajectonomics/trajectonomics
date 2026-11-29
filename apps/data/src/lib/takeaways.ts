import { barName, WINDOW_PHRASE } from "./bar-words"
import type { CachePlanRow } from "./cache-rate"
import { compactCount } from "./format"
import { compactUsd, usdLabel } from "./money"
import type { PlanBar, PlanUnit } from "./plan-bars"
import { rankBy } from "./rank"
import { factorLabel } from "./tier-cells"
import type { PeakWindowKey } from "./types"
import type { ValuePoint } from "./value-points"

/** A bar that drew a figure: its token count is not null. */
type FiguredBar = PlanBar & { tokens: number }

/** Whether a bar holds a figure a sentence can name. */
function hasFigure(bar: PlanBar | undefined): bar is FiguredBar {
	return bar !== undefined && bar.tokens !== null
}

/** The words a scaled bar adds: the measured tier it came from, its factor and, for a mix, so. */
function scaleWords(bar: PlanBar): string {
	if (bar.scaledFrom === null) return ""
	if (bar.factor === null) return `, estimated from ${bar.scaledFrom}`
	const mix = bar.mixScaled ? " for our model mix" : ""
	return `, estimated from ${bar.scaledFrom} ${factorLabel(bar.factor)}${mix}`
}

/** A rough estimate says so beside its figure. */
function roughWords(bar: PlanBar): string {
	return bar.rough ? " (rough)" : ""
}

/** The limits section's label in API dollars, which only a meter estimate can carry. */
function usdWords(bar: FiguredBar, window: PeakWindowKey): string {
	const value = compactUsd(bar.tokens)
	return `${barName(bar)}: ≈ ${value} API ${WINDOW_PHRASE[window]} at 100%${roughWords(bar)}${scaleWords(bar)}`
}

/** The limits section's label in tokens: an estimate, or a lower bound never read as a limit. */
function tokenWords(bar: FiguredBar, window: PeakWindowKey, unit: PlanUnit): string {
	const phrase = WINDOW_PHRASE[window]
	const withCache = unit === "processed" ? " with cache" : ""
	if (bar.kind === "estimate") {
		const head = `${barName(bar)}: ≈ ${compactCount(bar.tokens)} ${phrase}${withCache} at 100%`
		return `${head}${roughWords(bar)}${scaleWords(bar)}`
	}
	const figure = `${compactCount(bar.tokens)} ${phrase}${withCache}`
	// A scaled lower bound is not the most we used: it is the least the tier can do.
	if (bar.scaledFrom !== null) return `${barName(bar)}: at least ${figure}${scaleWords(bar)}`
	return `${barName(bar)}: ${figure}, most we used`
}

/**
 * The bars a headline may name: every plan's mixed bar, and a plan's own model bars only when its
 * models cover it and it draws no mixed bar, so no plan drops out of the headline.
 */
function headlineBars(bars: readonly PlanBar[]): PlanBar[] {
	const mixed = new Set(
		bars.filter((bar) => bar.model === null && bar.tokens !== null).map((bar) => bar.plan),
	)
	return bars.filter((bar) => bar.model === null || !mixed.has(bar.plan))
}

/**
 * The limits section's one label: the leading plan and its figure in the selected unit, for the
 * selected window. A scaled tier names itself and the tier and multiplier it came from. A rough
 * estimate says so, and a dollar figure needs a meter. With cache is the default unit.
 */
export function planTakeaway(
	bars: readonly PlanBar[],
	window: PeakWindowKey,
	unit: PlanUnit = "processed",
): string {
	const leader = rankBy(headlineBars(bars), (bar) => bar.tokens)[0]
	if (!hasFigure(leader)) {
		return unit === "usd" ? "No plan has an API $ figure yet." : "No plan has a full window yet."
	}
	if (unit === "usd") {
		return leader.kind === "estimate"
			? usdWords(leader, window)
			: `${barName(leader)}: no API figure`
	}
	return tokenWords(leader, window, unit)
}

/** The value section's label: the plan with the most API value for each dollar. */
export function valueTakeaway(points: readonly ValuePoint[]): string {
	const leader = rankBy(points, (point) => point.x)[0]
	if (leader === undefined) return "No plan has both a weekly figure and a price yet."
	const name = leader.estimated === true ? `${leader.label} (estimated)` : leader.label
	const lower = leader.hollow === true ? ", most we used" : ""
	return `${name}: ${usdLabel(leader.x)} API value per $1${lower}`
}

/** The cache section's label: the plan that serves the largest share from cache. */
export function cacheTakeaway(rows: readonly CachePlanRow[]): string {
	const leader = rows.find((row) => row.rate !== null)
	if (leader === undefined || leader.rate === null) return "No plan reports a cache split yet."
	return `${leader.planName}: ${Math.round(leader.rate * 100)}% from cache`
}
