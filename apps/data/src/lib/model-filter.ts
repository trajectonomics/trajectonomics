import { limitModelKey } from "../core/limit-model-key"
import type { ModelSelection } from "./model-selection"
import type { PlanBar } from "./plan-bars"
import type { UsageRow } from "./types"

/** The selection key for one pooled model on one plan: `plan:model`, as the tier selector scopes its keys. */
export function scopedModelKey(plan: string, model: string): string {
	return `${plan}:${limitModelKey(model)}`
}

/** The pooled model part of a scoped key, or the whole key when it is not scoped. */
export function pooledKeyOf(key: string): string {
	const colon = key.indexOf(":")
	return colon === -1 ? key : key.slice(colon + 1)
}

/**
 * The pooled limit model keys each plan's selected rows answer to: for every plan, the pooled
 * keys of its rows whose plan-scoped selection key (`claude:claude-opus-5-5`) the filter holds,
 * so ticking Opus under Claude never answers to Antigravity's Opus rows. All (`null`) gives
 * every plan's keys; None gives none.
 */
export function planModelKeys(
	rows: readonly UsageRow[],
	selection: ModelSelection,
): ReadonlyMap<string, ReadonlySet<string>> {
	const keys = new Map<string, Set<string>>()
	for (const row of rows) {
		if (selection !== null && !selection.has(scopedModelKey(row.plan, row.model))) continue
		const planKeys = keys.get(row.plan) ?? new Set<string>()
		planKeys.add(limitModelKey(row.model))
		keys.set(row.plan, planKeys)
	}
	return keys
}

/**
 * Whether a Limits bar answers to the model filter, matched inside the bar's own plan. A model bar
 * needs its pooled key among that plan's ticked keys; a mixed bar stays when any model behind it
 * is, and a bar with an empty mix stays when the plan has any ticked model at all. Selection
 * keys are plan-scoped pooled keys (`antigravity:gemini-4-neon`); bars pool per plan, so both
 * sides meet through `planModelKeys` and `limitModelKey`.
 */
export function modelVisible(
	selection: ModelSelection,
	bar: Pick<PlanBar, "plan" | "model" | "mix">,
	keys: ReadonlyMap<string, ReadonlySet<string>>,
): boolean {
	if (selection === null) return true
	const planKeys = keys.get(bar.plan)
	if (planKeys === undefined) return false
	if (bar.model !== null) return planKeys.has(bar.model)
	if (bar.mix.length === 0) return planKeys.size > 0
	return bar.mix.some((entry) => planKeys.has(limitModelKey(entry.model)))
}

/**
 * The usage rows for the chosen plan-scoped models. Kept for callers that filter rows directly;
 * the Overview's Cache section no longer consumes the Models filter.
 */
export function filterRowsByModels(
	rows: readonly UsageRow[],
	selection: ModelSelection,
): UsageRow[] {
	if (selection === null) return [...rows]
	if (selection.size === 0) return []
	return rows.filter((row) => selection.has(scopedModelKey(row.plan, row.model)))
}

/**
 * The scoped keys in `known` an address entry answers to. A scoped entry (`plan:model`) stays
 * inside its own plan: itself when known, else its pooled key on that plan when the plan names
 * that model, else nothing, so a missing scoped key never selects another plan's model. A bare
 * id from an older address expands to every scoped key whose pooled model matches it, so the
 * plans that name that model all answer.
 */
export function expandModelKey(id: string, known: ReadonlySet<string>): string[] {
	if (known.has(id)) return [id]
	const colon = id.indexOf(":")
	if (colon !== -1) {
		const scoped = scopedModelKey(id.slice(0, colon), id.slice(colon + 1))
		return known.has(scoped) ? [scoped] : []
	}
	const pooled = limitModelKey(id)
	return [...known].filter((candidate) => pooledKeyOf(candidate) === pooled)
}
