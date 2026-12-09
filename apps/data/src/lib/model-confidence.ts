import type { ModelLimit, PeakWindowKey, PlanPeak } from "./types"

/**
 * What counts as a high-confidence per-model estimate. `rough` already marks thin evidence
 * (fewer than three meter points, or under a day of them); high confidence asks more: at least
 * ten readings, five meter points, an upper bound, and a low–high range no wider than the
 * figure itself. Readings alone flatter thin evidence: a segment can hold ten idle hourly
 * samples over three points of movement, so points gate beside readings. On
 * 2026-12-09 that keeps Neon (205 readings, 33% range), Opus (51, 63%), Ember 1.0 (40, 4%),
 * DeepSeek and Grok, and rejects Hydrogen (6 readings, 1,420% range), Spark (2, rough) and
 * Wonder (2, rough, no upper bound).
 */
export const HIGH_CONFIDENCE_MIN_READINGS = 10
/** The least meter movement a firm estimate needs; points, not samples, are the evidence. */
export const HIGH_CONFIDENCE_MIN_POINTS = 5
/** The widest low–high range, as a share of the figure, a firm estimate may span. */
export const HIGH_CONFIDENCE_MAX_SPREAD = 1

const WINDOWS: readonly PeakWindowKey[] = ["sevenDays", "thirtyDays", "fiveHours"]

/** Whether one model's own estimate is firm enough to headline. */
export function isHighConfidence(entry: ModelLimit): boolean {
	if (entry.rough || entry.high === null || entry.tokens <= 0) return false
	if (entry.readings < HIGH_CONFIDENCE_MIN_READINGS) return false
	if (entry.points < HIGH_CONFIDENCE_MIN_POINTS) return false
	return (entry.high - entry.low) / entry.tokens <= HIGH_CONFIDENCE_MAX_SPREAD
}

/** The entry a model is judged by: its week, else its month, else its five hours. */
function bestEntry(peak: PlanPeak, model: string): ModelLimit | null {
	for (const window of WINDOWS) {
		const entry = peak.limits?.[window]?.byModel?.find(
			(candidate) => candidate.model === model && candidate.projected !== true,
		)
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
			WINDOWS.flatMap(
				(w) =>
					peak.limits?.[w]?.byModel?.filter((e) => e.projected !== true).map((e) => e.model) ?? [],
			),
		)
		for (const model of models) {
			const entry = bestEntry(peak, model)
			if (entry !== null) entries.set(`${peak.plan}:${model}`, { plan: peak.plan, model, entry })
		}
	}
	return entries
}

/** The plan-scoped keys (`plan:model`) with a high-confidence estimate. */
export function highConfidenceModels(plans: readonly PlanPeak[]): ReadonlySet<string> {
	const keys = new Set<string>()
	for (const { plan, model, entry } of modelEntries(plans).values()) {
		if (isHighConfidence(entry)) keys.add(`${plan}:${model}`)
	}
	return keys
}

type Firmest = { model: string; readings: number }

/** The firmer of two firm entries: more readings wins, then the smaller key. */
function firmer(best: Firmest | null, entry: ModelLimit): Firmest {
	if (best === null || entry.readings > best.readings) {
		return { model: entry.model, readings: entry.readings }
	}
	if (entry.readings === best.readings && entry.model.localeCompare(best.model) < 0) {
		return { model: entry.model, readings: entry.readings }
	}
	return best
}

/**
 * One plan's firmest model on its week or month: the high-confidence entry with the most
 * readings, then the smaller key. A five-hours-only model never headlines, so the default
 * chart always has its bar. Null when the plan has no high-confidence model on those windows,
 * so a headline pick then stands as it was.
 */
export function planConfidenceModel(plans: readonly PlanPeak[], plan: string): string | null {
	const entries = plans
		.filter((peak) => peak.plan === plan)
		.flatMap((peak) =>
			(["sevenDays", "thirtyDays"] as const).flatMap(
				(window) => peak.limits?.[window]?.byModel ?? [],
			),
		)
		.filter((entry) => entry.projected !== true && isHighConfidence(entry))
	let best: Firmest | null = null
	for (const entry of entries) best = firmer(best, entry)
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

/** Every plan-scoped key (`plan:model`) with a solo-bar estimate in its plan. */
export function barModelKeys(plans: readonly PlanPeak[]): ReadonlySet<string> {
	const keys = new Set<string>()
	for (const [plan, models] of barModels(plans)) {
		for (const model of models) keys.add(`${plan}:${model}`)
	}
	return keys
}
