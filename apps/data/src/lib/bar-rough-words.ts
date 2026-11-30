import { displayCount } from "./format"
import { usdLabel } from "./money"
import type { PlanBar } from "./plan-bars"

/** One figure in a bar's unit, exact. */
function value(unit: PlanBar["unit"], amount: number): string {
	return unit === "usd" ? usdLabel(amount) : displayCount(amount)
}

/**
 * Why a barely-used bar's range is wide, in plain words. `capital` keeps the sentence usable both
 * as a tooltip and inside the chart's spoken label.
 */
export function barelyUsedWords(bar: PlanBar, capital: boolean): string {
	const lead = capital ? "Barely used" : "barely used"
	const low = value(bar.unit, bar.low ?? 0)
	const range = bar.high === null ? `${low} or far more` : `${low} to ${value(bar.unit, bar.high)}`
	// Several points over a short span means the window, not the count, is what makes this rough.
	if (bar.points !== null && bar.points >= 3) {
		return `${lead}: measured over less than a day (${displayCount(bar.points)} meter points), so the real figure could be ${range}.`
	}
	const points = bar.points === null ? "a few" : displayCount(bar.points)
	const noun = bar.points === 1 ? "point" : "points"
	const ran = bar.model === null ? "we used this plan" : "this model ran"
	return `${lead}: the meter moved only ${points} ${noun} while ${ran}, so the real figure could be ${range}.`
}

/** A rough bar's words, prefixed with the scale sentence when the bar is scaled from a tier. */
export function barRoughWords(bar: PlanBar, scale: string | null): string {
	const words = barelyUsedWords(bar, true)
	return scale === null ? words : `${scale}. ${words}`
}
