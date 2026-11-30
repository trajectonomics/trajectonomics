import { barMixWords } from "./bar-mix-words"
import { barelyUsedWords, barRoughWords } from "./bar-rough-words"
import { compactCount, displayCount } from "./format"
import { modelName } from "./model-name"
import { compactUsd, usdLabel } from "./money"
import type { PlanBar, PlanUnit } from "./plan-bars"
import { planTierName } from "./plans"
import { factorLabel } from "./tier-cells"
import type { PeakWindowKey } from "./types"

export { barMixLines, barMixWords } from "./bar-mix-words"
export { barRoughWords } from "./bar-rough-words"

/** How each window reads in a takeaway sentence. */
export const WINDOW_PHRASE: Readonly<Record<PeakWindowKey, string>> = Object.freeze({
	fiveHours: "in 5 hours",
	sevenDays: "a week",
	thirtyDays: "in 30 days",
})

/** The hidden table's column header for one unit. */
export function unitHeading(unit: PlanUnit): string {
	if (unit === "usd") return "API $"
	return unit === "processed" ? "With cache" : "Tokens"
}

/** One figure in a unit's words, exact. */
export function unitValue(unit: PlanUnit, value: number): string {
	return unit === "usd" ? usdLabel(value) : displayCount(value)
}

/** One figure in a unit's words, compact for a label on the chart. */
export function unitFigure(unit: PlanUnit, value: number): string {
	return unit === "usd" ? compactUsd(value) : compactCount(value)
}

/** A bar's exact figure for the hidden table; a plan with no figure gets a dash. */
export function barValueText(bar: PlanBar): string {
	return bar.tokens === null ? "–" : unitValue(bar.unit, bar.tokens)
}

/** A bar's compact figure for its label on the chart; a plan with no figure gets a dash. */
export function barFigureText(bar: PlanBar): string {
	return bar.tokens === null ? "–" : unitFigure(bar.unit, bar.tokens)
}

/** The name a bar answers to: its plan, and the tier when the bar is scaled to one. */
export function barName(bar: PlanBar): string {
	const plan = bar.scaledFrom !== null ? planTierName(bar.planName, bar.tier) : bar.planName
	if (bar.model !== null) return `${modelName(bar.model)} on ${plan}`
	return plan
}

/** One bar's spoken figure and provenance, with the models behind it. */
function ariaPart(bar: PlanBar, unit: PlanUnit): string {
	const mix = barMixWords(bar)
	const detail = mix === null ? "" : `, ${mix}`
	if (bar.tokens === null) {
		const waiting =
			bar.collecting === null
				? "no figure"
				: `${bar.collecting.seen} of ${bar.collecting.of} days seen`
		return `${barName(bar)}: ${waiting}${detail}`
	}
	const kind =
		bar.kind === "estimate"
			? bar.rough
				? barelyUsedWords(bar, false).replace(/\.$/, "")
				: "estimated at 100%"
			: "most we used"
	const figure =
		unit === "usd" ? `${usdLabel(bar.tokens)} of API value` : `${displayCount(bar.tokens)} tokens`
	return `${barName(bar)}: ${figure}, ${kind}${detail}`
}

/** The chart's one sentence of context before the bars are read out. */
function ariaChart(unit: PlanUnit, window: PeakWindowKey): string {
	if (unit === "usd") {
		return `Bar chart of the API dollar value each plan gives ${WINDOW_PHRASE[window]}`
	}
	const cache = unit === "processed" ? ", cache reads counted in full" : ""
	return `Bar chart of the tokens each plan gives ${WINDOW_PHRASE[window]}${cache}`
}

/**
 * The bar chart's one-line description, naming the unit, every plan's figure and how it was made.
 */
export function barAriaLabel(bars: readonly PlanBar[], window: PeakWindowKey): string {
	const unit = bars[0]?.unit ?? "processed"
	const parts = bars.map((bar) => ariaPart(bar, unit))
	return `${ariaChart(unit, window)}, largest first. ${parts.join("; ")}.`
}

/** The words the hidden table gives one bar's provenance. */
export function barKindWords(bar: PlanBar): string {
	if (bar.kind === "estimate") {
		if (bar.rough) return barelyUsedWords(bar, true)
		const between =
			bar.high === null
				? `at least ${unitValue(bar.unit, bar.low ?? 0)}`
				: `between ${unitValue(bar.unit, bar.low ?? 0)} and ${unitValue(bar.unit, bar.high)}`
		return `Estimated at 100%, ${between}, from the usage meter`
	}
	if (bar.kind === "fallback") return "Most we used once the window was full, a lower bound"
	if (bar.kind === "collecting") return "Still collecting"
	return "No figure"
}

/** The sentence a scaled bar adds: the measured tier it came from and the factor behind it. */
export function barScaleWords(bar: PlanBar): string | null {
	if (bar.scaledFrom === null || bar.factor === null) return null
	const mix = bar.mixScaled ? " for our model mix" : ""
	return `Estimated from ${bar.scaledFrom} ${factorLabel(bar.factor)}${mix}`
}

/** The exact figure a bar shows on hover, on focus, and to assistive technology. */
export function barTip(bar: PlanBar): string {
	const scale = barScaleWords(bar)
	const scaled = scale === null ? "" : ` ${scale}.`
	const mix = barMixWords(bar)
	const mixed = mix === null ? "" : ` ${mix}.`
	if (bar.tokens === null) return `${barName(bar)}. ${barKindWords(bar)}.${mixed}${scaled}`
	const noun =
		bar.unit === "usd" ? "at API prices" : bar.unit === "processed" ? "tokens with cache" : "tokens"
	// A scaled rough bar leads with the scale sentence; appending it after "Barely used" would read
	// as part of the reason the range is wide.
	if (bar.rough && bar.kind === "estimate") {
		return `${barName(bar)}: ${unitValue(bar.unit, bar.tokens)} ${noun}. ${barRoughWords(bar, scale)}${mixed}`
	}
	return `${barName(bar)}: ${unitValue(bar.unit, bar.tokens)} ${noun}. ${barKindWords(bar)}.${mixed}${scaled}`
}
