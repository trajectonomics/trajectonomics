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

/** The model a plan without a headline pick contributes: the most tokens, then the smaller id. */
function largestModel(totals: ReadonlyMap<string, number>): string | null {
	let best: { model: string; tokens: number } | null = null
	for (const [model, tokens] of totals) {
		if (
			best === null ||
			tokens > best.tokens ||
			(tokens === best.tokens && model.localeCompare(best.model) < 0)
		) {
			best = { model, tokens }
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

/** Each plan without a headline pick gives the one model it used the most tokens on. */
function addFallbacks(rows: readonly UsageRow[], chosen: Set<string>): void {
	const plans = new Map<string, Map<string, number>>()
	for (const row of rows) {
		if (TOP_MODELS[row.plan] !== undefined) continue
		const totals = plans.get(row.plan) ?? new Map<string, number>()
		totals.set(row.model, (totals.get(row.model) ?? 0) + row.tokensTotal)
		plans.set(row.plan, totals)
	}
	for (const totals of plans.values()) {
		const model = largestModel(totals)
		if (model !== null) chosen.add(model)
	}
}

/**
 * The raw model ids the Default model filter selects: every row whose pooled limit key is one of
 * its plan's headline models, so an effort variant (`gemini-4-neon-high`) counts as its pooled
 * model. A plan with no headline pick contributes its model with the most tokens; a headline model
 * the rows never name adds nothing.
 */
export function defaultModels(rows: readonly UsageRow[]): ReadonlySet<string> {
	const chosen = new Set<string>()
	addHeadlines(rows, chosen)
	addFallbacks(rows, chosen)
	return chosen
}
