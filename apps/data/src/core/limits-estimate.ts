import type { LimitEstimate, LimitMixEntry, ModelLimitEstimate } from "./limits"
import { measureOf } from "./limits-measures"
import type { Pooled } from "./limits-pool"
import { DAY_MS } from "./rules"

/** The numeric fields every estimate answers with, before its mix and per-model figures. */
export type EstimateCore = Pick<
	LimitEstimate,
	"tokens" | "low" | "high" | "processed" | "usd" | "points" | "readings" | "rough"
>

const share = (part: number, total: number): number => (total > 0 ? part / total : 0)
const rounded = (value: number): number => Math.round(value * 1000) / 1000

/** The figures every estimate answers with, from one pool's measures and evidence. */
export function estimateCore(pool: Pooled): EstimateCore {
	const uncached = measureOf(pool.uncached, pool.points, pool.segments)
	return {
		tokens: uncached.value,
		low: uncached.low,
		high: uncached.high,
		processed: measureOf(pool.processed, pool.points, pool.segments),
		usd: pool.usd === null ? null : measureOf(pool.usd, pool.points, pool.segments, true),
		points: pool.points,
		readings: pool.readings,
		rough: pool.points < 3 || pool.lastMs - pool.firstMs < DAY_MS,
	}
}

/** Each model's share of the pooled window, in the three measures, largest processed share first. */
export function mixShares(pool: Pooled): LimitMixEntry[] {
	return Object.entries(pool.models)
		.map(([model, sum]) => ({
			model,
			tokens: rounded(share(sum.uncached, pool.uncached)),
			processed: rounded(share(sum.processed, pool.processed)),
			usd: pool.usd === null || sum.usd === null ? null : rounded(share(sum.usd, pool.usd)),
		}))
		.sort(
			(left, right) => right.processed - left.processed || left.model.localeCompare(right.model),
		)
}

/** One estimate per model with a window of its own, largest processed figure first. */
export function modelEstimates(solo: ReadonlyMap<string, Pooled>): ModelLimitEstimate[] {
	return [...solo.entries()]
		.map(([model, pool]) => ({ model, ...estimateCore(pool) }))
		.sort((left, right) => right.processed.value - left.processed.value)
}
