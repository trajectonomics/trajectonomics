import { limitModelKey } from "../core/limit-model-key"
import {
	barModelKeys,
	isHighConfidence,
	modelEntries,
	planConfidenceModel,
} from "./model-confidence"
import { scopedModelKey } from "./model-filter"
import type { PlanPeak, UsageRow } from "./types"

/**
 * The owner's pick of each plan's headline model(s), as pooled limit model keys (effort variants
 * merged). Meta's pick is Ember 1.0, its only firmly measured Muse estimate: on 2026-12-09
 * Wonder had two rough readings and no upper bound, Spark two rough readings, and Ember 1.1
 * three, while Ember 1.0 had forty readings inside a 4% range.
 */
export const TOP_MODELS: Readonly<Record<string, readonly string[]>> = Object.freeze({
	claude: ["claude-opus-5-5"],
	antigravity: ["gemini-4-neon"],
	cursor: ["grok-4.7"],
	meta: ["muse-ember-1.0"],
	"opencode-go": ["deepseek-v4.1-flash"],
})

/** One pooled model's weight in a plan: its uncached tokens over the rows. */
type ModelPool = { tokens: number }

/** A plan's pooled models by their uncached tokens. */
function poolsByPlan(rows: readonly UsageRow[]): Map<string, Map<string, ModelPool>> {
	const plans = new Map<string, Map<string, ModelPool>>()
	for (const row of rows) {
		const pools = plans.get(row.plan) ?? new Map<string, ModelPool>()
		const key = limitModelKey(row.model)
		const pool = pools.get(key) ?? { tokens: 0 }
		pool.tokens += row.tokensTotal - (row.cacheRead ?? 0)
		pools.set(key, pool)
		plans.set(row.plan, pools)
	}
	return plans
}

/** The pooled model a plan without a headline pick contributes: the most tokens, then the key. */
function largestModel(pools: ReadonlyMap<string, ModelPool>): string | null {
	let best: { model: string; tokens: number } | null = null
	for (const [model, pool] of pools) {
		if (
			best === null ||
			pool.tokens > best.tokens ||
			(pool.tokens === best.tokens && model.localeCompare(best.model) < 0)
		) {
			best = { model, tokens: pool.tokens }
		}
	}
	return best?.model ?? null
}

/**
 * A plan's headline keys present in its rows, or its firmest measured model when none of them is
 * high-confidence. The confidence pick must itself appear in the rows, so the default never names
 * a model the page has no usage for.
 */
function headlineKeys(
	plan: string,
	pools: ReadonlyMap<string, ModelPool>,
	plans: readonly PlanPeak[] | undefined,
): string[] {
	const present = (TOP_MODELS[plan] ?? []).filter((key) => pools.has(key))
	if (plans === undefined || present.length === 0) return present
	const entries = modelEntries(plans)
	const firm = present.some((key) => {
		const found = entries.get(`${plan}:${key}`)
		return found !== undefined && isHighConfidence(found.entry)
	})
	if (firm) return present
	const pick = planConfidenceModel(plans, plan)
	return pick !== null && pools.has(pick) ? [pick] : present
}

/**
 * The plan-scoped keys (`plan:model`) the Default model filter selects: each plan's headline
 * model with its effort variants merged into one key, so `gemini-4-neon-high` and
 * `gemini-4-neon-medium` count once as `antigravity:gemini-4-neon`. A headline pick whose estimate is rough or unbounded gives way to the
 * plan's firmest measured model when the peaks are known. A plan with no headline pick
 * contributes its most-used pooled model.
 */
/**
 * A plan without a headline pick contributes its most-used pooled model. With peaks known that
 * model must have a bar, so the default never ticks a model the menu does not list.
 */
function addFallback(
	plan: string,
	pools: ReadonlyMap<string, ModelPool>,
	plans: readonly PlanPeak[] | undefined,
	chosen: Set<string>,
): void {
	const largest = largestModel(pools)
	if (largest === null) return
	if (
		plans !== undefined &&
		plans.length > 0 &&
		!barModelKeys(plans).has(scopedModelKey(plan, largest))
	)
		return
	chosen.add(scopedModelKey(plan, largest))
}

export function defaultModels(
	rows: readonly UsageRow[],
	plans?: readonly PlanPeak[],
): ReadonlySet<string> {
	const chosen = new Set<string>()
	for (const [plan, pools] of poolsByPlan(rows)) {
		if (TOP_MODELS[plan] !== undefined) {
			for (const key of headlineKeys(plan, pools, plans)) chosen.add(scopedModelKey(plan, key))
		} else {
			addFallback(plan, pools, plans, chosen)
		}
	}
	return chosen
}
