import { type ModelLimit, modelLimit, type PlanCatalog, tier } from "./types"

const DOCS = "https://opencode.ai/docs/go/"
const GO = "https://opencode.ai/go"

/** The day the Go page's per-model monthly limits were read. */
const LIMITS_READ = "2026-11-28"

/** One model's row in the Go page's included-models table. */
type LimitRow = { key: string; name: string; go: number; plus: number }

/**
 * The monthly USD allowance of each included model, as the Go page's limits table states it. A
 * model the page calls free has an unlimited allowance and is not here.
 */
const LIMITS: readonly LimitRow[] = [
	{ key: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash 1017", go: 100, plus: 200 },
	{ key: "deepseek-v4-pro", name: "DeepSeek V4 Pro", go: 15, plus: 60 },
	{ key: "gemini-4-argon", name: "Gemini 4 Argon", go: 30, plus: 120 },
	{ key: "grok-4.7", name: "Grok 4.7", go: 15, plus: 60 },
	{ key: "claude-haiku-5-5", name: "Claude Haiku 5.5", go: 15, plus: 60 },
]

/** One tier's per-model limits, each with the row that states it. */
function limitsOn(side: "go" | "plus"): Readonly<Record<string, ModelLimit>> {
	const limits: Record<string, ModelLimit> = {}
	for (const row of LIMITS) {
		const quote = `${row.name} Monthly limit: Go: $${row.go}; Go Plus: $${row.plus}`
		limits[row.key] = modelLimit(row[side], GO, quote, LIMITS_READ)
	}
	return limits
}

/**
 * Go Plus sits above Go. Its page states no single multiplier, but it states a monthly USD limit
 * for each model on each tier, so Go Plus scales from Go per model: each model's API cost is
 * weighed against both tiers' allowances, and the ratio of the two sums is the factor. A
 * multiplier is never inferred from a price or a neighbouring tier.
 */
export const opencodeGo: PlanCatalog = {
	base: "Go",
	tiers: [
		{
			...tier("Go", 1, 1, DOCS, "The 5-hour limit is 20% of your monthly allowance."),
			modelLimits: limitsOn("go"),
		},
		{
			...tier("Go Plus", null, null, DOCS, "Higher usage limits across the models below"),
			modelLimits: limitsOn("plus"),
		},
	],
}
