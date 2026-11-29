import type { LimitEstimate, LimitMixEntry, Measure, ModelLimitEstimate } from "./limits"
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

/** Scales a dollar measure by tokens-per-dollar to project a single model's token capacity. */
function projectMeasure(planUsd: Measure, tokensPerUsd: number): Measure {
	return {
		value: Math.round(planUsd.value * tokensPerUsd),
		low: Math.round(planUsd.low * tokensPerUsd),
		high: planUsd.high === null ? null : Math.round(planUsd.high * tokensPerUsd),
	}
}

/** Projects one priced model from the plan's measured API $ capacity, or null when unpriced. */
function projectModel(
	model: string,
	sum: Pooled["models"][string],
	mixed: Pooled,
	planUsd: Measure,
	rough: boolean,
): ModelLimitEstimate | null {
	if (sum.usd === null || sum.usd <= 0 || sum.uncached <= 0) return null
	const uncached = projectMeasure(planUsd, sum.uncached / sum.usd)
	const processed = projectMeasure(planUsd, sum.processed / sum.usd)
	return {
		model,
		tokens: uncached.value,
		low: uncached.low,
		high: uncached.high,
		processed,
		usd: { value: planUsd.value, low: planUsd.low, high: planUsd.high },
		points: mixed.points,
		readings: mixed.readings,
		rough,
		projected: true,
	}
}

/** Projected single-model estimates for priced models that lack a solo pool. */
function projectedEstimates(
	solo: ReadonlyMap<string, Pooled>,
	mixed: Pooled | undefined,
): ModelLimitEstimate[] {
	if (mixed === undefined || mixed.usd === null || mixed.usd <= 0) return []
	const mixedCore = estimateCore(mixed)
	if (mixedCore.usd === null) return []
	const projected: ModelLimitEstimate[] = []
	for (const [model, sum] of Object.entries(mixed.models)) {
		if (solo.has(model)) continue
		const entry = projectModel(model, sum, mixed, mixedCore.usd, mixedCore.rough)
		if (entry !== null) projected.push(entry)
	}
	return projected
}

/**
 * One estimate per model: directly measured solo pools first, then API-$ projections for priced
 * models that had no solo window yet, largest processed figure first.
 */
export function modelEstimates(
	solo: ReadonlyMap<string, Pooled>,
	mixed?: Pooled,
): ModelLimitEstimate[] {
	const direct: ModelLimitEstimate[] = [...solo.entries()].map(([model, pool]) => ({
		model,
		...estimateCore(pool),
	}))
	return [...direct, ...projectedEstimates(solo, mixed)].sort(
		(left, right) => right.processed.value - left.processed.value,
	)
}
