import { limitModelKey } from "../core/limit-model-key"
import type { UsageRow } from "./types"

/** The owner's pick of each plan's headline model(s), as limit model keys (effort variants pooled). */
export const TOP_MODELS: Readonly<Record<string, readonly string[]>> = Object.freeze({
	claude: ["claude-opus-5-5"],
	antigravity: ["gemini-4-neon"],
	cursor: ["grok-4.7"],
	meta: ["muse-wonder-1.0"],
	"opencode-go": ["deepseek-v4.1-flash"],
})

/** One pooled model's weight in a plan: the tokens of every raw id, and the ids themselves. */
type ModelPool = { tokens: number; ids: Set<string> }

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

/** Every row that pools to one of its plan's headline models. */
function addHeadlines(rows: readonly UsageRow[], chosen: Set<string>): void {
	for (const row of rows) {
		const top = TOP_MODELS[row.plan]
		if (top?.includes(limitModelKey(row.model))) chosen.add(row.model)
	}
}

/** Adds every raw id of a plan's most-used pooled model. */
function addLargest(pools: ReadonlyMap<string, ModelPool>, chosen: Set<string>): void {
	const model = largestModel(pools)
	const pool = model === null ? undefined : pools.get(model)
	for (const id of pool?.ids ?? []) chosen.add(id)
}

/**
 * Each plan without a headline pick gives every raw id pooling to the model it used the most tokens
 * on, so its effort variants are one model, not one model each.
 */
function addFallbacks(rows: readonly UsageRow[], chosen: Set<string>): void {
	const plans = new Map<string, Map<string, ModelPool>>()
	for (const row of rows) {
		if (TOP_MODELS[row.plan] !== undefined) continue
		const pools = plans.get(row.plan) ?? new Map<string, ModelPool>()
		const key = limitModelKey(row.model)
		const pool = pools.get(key) ?? { tokens: 0, ids: new Set<string>() }
		pool.tokens += row.tokensTotal
		pool.ids.add(row.model)
		pools.set(key, pool)
		plans.set(row.plan, pools)
	}
	for (const pools of plans.values()) addLargest(pools, chosen)
}

/**
 * The raw model ids the Default model filter selects: every row whose pooled limit key is one of
 * its plan's headline models, so an effort variant (`gemini-4-neon-high`) counts as its pooled
 * model. A plan with no headline pick contributes every raw id pooling to its most-used model
 * key — the one with the most tokens, then the smaller key. A headline model the rows never name
 * adds nothing.
 */
export function defaultModels(rows: readonly UsageRow[]): ReadonlySet<string> {
	const chosen = new Set<string>()
	addHeadlines(rows, chosen)
	addFallbacks(rows, chosen)
	return chosen
}
