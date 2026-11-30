import type { PlanUnit } from "./plan-bars"
import type { LimitsView } from "./plan-model-bars"
import type { PeakWindowKey } from "./types"

/** The three view choices the Limits chart reads from the address bar. */
export type LimitsState = {
	view: LimitsView
	window: PeakWindowKey
	unit: PlanUnit
}

/** The state a link with no view parameters opens. */
export const DEFAULT_LIMITS_STATE: Readonly<LimitsState> = Object.freeze({
	view: "model",
	window: "sevenDays",
	unit: "processed",
})

const VIEWS = ["model", "mix"]
const WINDOWS = ["fiveHours", "sevenDays", "thirtyDays"]
const UNITS = ["processed", "tokens", "usd"]

/** One parameter, but only when its value is one of the chart's own choices. */
function choice<T extends string>(
	search: URLSearchParams,
	key: string,
	allowed: readonly string[],
	fallback: T,
): T {
	const value = search.get(key)
	return allowed.includes(value ?? "") ? (value as T) : fallback
}

/** The Limits view in a search string. An absent or unknown value takes the default. */
export function limitsFromSearch(search: string): LimitsState {
	const params = new URLSearchParams(search)
	return {
		view: choice(params, "limits", VIEWS, DEFAULT_LIMITS_STATE.view),
		window: choice(params, "window", WINDOWS, DEFAULT_LIMITS_STATE.window),
		unit: choice(params, "unit", UNITS, DEFAULT_LIMITS_STATE.unit),
	}
}

/**
 * The search string with the Limits view written. A default is omitted, and every parameter this
 * chart does not own is kept as it came in, so a share link preserves the filters and as-of day.
 */
export function limitsToSearch(search: string, state: LimitsState): string {
	const params = new URLSearchParams(search)
	const values: [string, string, string][] = [
		["limits", state.view, DEFAULT_LIMITS_STATE.view],
		["window", state.window, DEFAULT_LIMITS_STATE.window],
		["unit", state.unit, DEFAULT_LIMITS_STATE.unit],
	]
	for (const [key, value, fallback] of values) {
		if (value === fallback) params.delete(key)
		else params.set(key, value)
	}
	const next = params.toString()
	return next === "" ? "" : `?${next}`
}
