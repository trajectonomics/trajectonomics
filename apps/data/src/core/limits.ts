import { estimateCore, mixShares, modelEstimates } from "./limits-estimate"
import type { Measure } from "./limits-measures"
import { poolSegments } from "./limits-pool"
import type { QuotaReading } from "./limits-readings"
import type { MeterHour } from "./meter-hours"

export type { Measure } from "./limits-measures"
/** How much of a meter window one model must be for that window to measure the model alone. */
export { SOLO_SHARE } from "./limits-pool"
export type { QuotaReading } from "./limits-readings"

/** One model's share of the pooled window in each of the three measures. */
export type LimitMixEntry = {
	model: string
	tokens: number
	processed: number
	usd: number | null
}

/** One model's own estimate: measured on solo windows, or projected from the plan's API $ limit. */
export type ModelLimitEstimate = {
	model: string
	tokens: number
	low: number
	high: number | null
	processed: Measure
	usd: Measure | null
	points: number
	readings: number
	rough: boolean
	derived?: boolean
	/** True when projected from the plan's measured API $ capacity rather than solo windows. */
	projected?: boolean
}

/**
 * One window's limit estimate in three measures: the uncached tokens at 100% (the peaks'
 * measure), the processed tokens that count cache reads in full, and their API list dollars.
 * `mix` shares which models moved the meter; `byModel` holds estimates for models with a window
 * of their own. `rough` marks thin evidence and `derived` a month scaled from the week.
 */
export type LimitEstimate = {
	tokens: number
	low: number
	high: number | null
	processed: Measure
	usd: Measure | null
	points: number
	readings: number
	rough: boolean
	derived?: boolean
	mix: LimitMixEntry[]
	byModel: ModelLimitEstimate[]
}

/**
 * Estimates one plan window's 100% as tokens used ÷ points the meter moved × 100, pooled over
 * every segment whose meter rose and whose uncached tokens did not, in all three measures. Whole
 * percent rounding widens the range by one point per segment, and an estimate is rough until it
 * has three points over at least a day. Dollars are null when an hour of a contributing segment
 * holds a model with no list price, because an hour is priced whole or not at all.
 */
export function estimateLimit(
	readings: readonly QuotaReading[],
	hours: ReadonlyMap<number, MeterHour>,
): LimitEstimate | null {
	const pools = poolSegments(readings, hours)
	if (pools === null) return null
	return {
		...estimateCore(pools.mixed),
		mix: mixShares(pools.mixed),
		byModel: modelEstimates(pools.solo, pools.mixed),
	}
}
