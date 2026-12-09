import type { ModelLimit, PeakWindowKey, PlanPeak } from "./types"

/**
 * What counts as a high-confidence per-model estimate. `rough` already marks thin evidence
 * (fewer than three meter points, or under a day of them); high confidence asks more: at least
 * ten readings, an upper bound, and a low–high range no wider than the figure itself. On
 * 2026-12-09 that keeps Neon (205 readings, 33% range), Opus (51, 63%), Ember 1.0 (40, 4%),
 * DeepSeek and Grok, and rejects Hydrogen (6 readings, 1,420% range), Spark (2, rough) and
 * Wonder (2, rough, no upper bound).
 */
export const HIGH_CONFIDENCE_MIN_READINGS = 10
export const HIGH_CONFIDENCE_MAX_SPREAD = 1

const WINDOWS: readonly PeakWindowKey[] = ["sevenDays", "thirtyDays", "fiveHours"]

/** Whether one model's own estimate is firm enough to headline. */
export function isHighConfidence(entry: ModelLimit): boolean {
	if (entry.rough || entry.high === null || entry.tokens <= 0) return false
	if (entry.readings < HIGH_CONFIDENCE_MIN_READINGS) return false
	return (entry.high - entry.low) / entry.tokens <= HIGH_CONFIDENCE_MAX_SPREAD
}

/** The entry a model is judged by: its week, else its month, else its five hours. */
function bestEntry(peak: PlanPeak, model: string): ModelLimit | null {
	for (const window of WINDOWS) {
		const entry = peak.limits?.[window]?.byModel?.find((candidate) => candidate.model === model)
		if (entry !== undefined) return entry
	}
	return null
}

/** Every (plan, model) pair the peaks name, with the entry it is judged by. */
export function modelEntries(
	plans: readonly PlanPeak[],
): Map<string, { plan: string; model: string; entry: ModelLimit }> {
	const entries = new Map<string, { plan: string; model: string; entry: ModelLimit }>()
	for (const peak of plans) {
		const models = new Set(
			WINDOWS.flatMap((w) => peak.limits?.[w]?.byModel?.map((e) => e.model) ?? []),
		)
		for (const model of models) {
			const entry = bestEntry(peak, model)
			if (entry !== null) entries.set(`${peak.plan}:${model}`, { plan: peak.plan, model, entry })
		}
	}
	return entries
}

/** The pooled model keys with a high-confidence estimate in some plan. */
export function highConfidenceModels(plans: readonly PlanPeak[]): ReadonlySet<string> {
	const keys = new Set<string>()
	for (const { model, entry } of modelEntries(plans).values()) {
		if (isHighConfidence(entry)) keys.add(model)
	}
	return keys
}

/**
 * One plan's firmest model: the high-confidence entry with the most readings, then the smaller
 * key. Null when the plan has no high-confidence model, so a headline pick then stands as it was.
 */
export function planConfidenceModel(plans: readonly PlanPeak[], plan: string): string | null {
	let best: { model: string; readings: number } | null = null
	for (const found of modelEntries(plans).values()) {
		if (found.plan !== plan || !isHighConfidence(found.entry)) continue
		if (
			best === null ||
			found.entry.readings > best.readings ||
			(found.entry.readings === best.readings && found.model.localeCompare(best.model) < 0)
		) {
			best = { model: found.model, readings: found.entry.readings }
		}
	}
	return best?.model ?? null
}

/** Whether a pooled model key has a rough (not high-confidence) entry in this plan, for its label. */
export function isRoughModel(plans: readonly PlanPeak[], plan: string, model: string): boolean {
	const found = modelEntries(plans).get(`${plan}:${model}`)
	return found !== undefined && !isHighConfidence(found.entry)
}

/**
 * The High confidence preset's set: pooled keys with a firm per-model estimate, narrowed to the
 * models the rows name. An empty result stays empty, so the page says nothing is ticked rather
 * than silently widening to every model.
 */
export function highConfidenceSelection(
	known: ReadonlySet<string>,
	plans: readonly PlanPeak[],
): ReadonlySet<string> {
	return new Set([...highConfidenceModels(plans)].filter((key) => known.has(key)))
}

/** The pooled models with a solo-bar estimate, per plan: the models the Limits chart can draw. */
export function barModels(plans: readonly PlanPeak[]): ReadonlyMap<string, ReadonlySet<string>> {
	const byPlan = new Map<string, Set<string>>()
	for (const { plan, model } of modelEntries(plans).values()) {
		const keys = byPlan.get(plan) ?? new Set<string>()
		keys.add(model)
		byPlan.set(plan, keys)
	}
	return byPlan
}

/** Every pooled model key with a solo-bar estimate in some plan. */
export function barModelKeys(plans: readonly PlanPeak[]): ReadonlySet<string> {
	const keys = new Set<string>()
	for (const models of barModels(plans).values()) for (const model of models) keys.add(model)
	return keys
}
