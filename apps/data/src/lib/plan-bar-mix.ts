import type { PlanBarMix } from "./plan-bars"
import { planModels } from "./plan-models"
import type { PlanUnit } from "./plan-unit"
import type { Limit, LimitMixEntry, UsageRow } from "./types"

/** A mix entry's share in the bar's unit; dollars fall back to processed when unpriced. */
export function mixShare(entry: LimitMixEntry, unit: PlanUnit): number {
	if (unit === "processed") return entry.processed
	if (unit === "usd") return entry.usd ?? entry.processed
	return entry.tokens
}

/** The plan's measured mix in the chosen unit. */
export function limitMix(limit: Limit, unit: PlanUnit): PlanBarMix[] {
	return (limit.mix ?? []).map((entry) => ({
		model: entry.model,
		share: mixShare(entry, unit),
	}))
}

/** A most-we-used bar's mix from the usage rows: each model's share of uncached tokens. */
export function usedMix(rows: readonly UsageRow[], plan: string): PlanBarMix[] {
	const totals = planModels(rows, plan)
	const all = totals.reduce((sum, entry) => sum + entry.tokens, 0)
	return all > 0 ? totals.map((entry) => ({ model: entry.model, share: entry.tokens / all })) : []
}
