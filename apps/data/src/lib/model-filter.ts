import { limitModelKey } from "../core/limit-model-key"
import type { ModelSelection } from "./model-selection"
import type { PlanBar } from "./plan-bars"
import type { UsageRow } from "./types"

/**
 * The pooled limit model keys each plan's selected rows answer to: for every plan, the keys of
 * the rows whose pooled model the filter selects. Selection keys are pooled and global, so
 * ticking `claude-opus-5-5` matches that key's rows in every plan; the per-plan map then scopes
 * each bar to its own plan's keys. All (`null`) gives every plan's keys; None gives none.
 */
export function planModelKeys(
	rows: readonly UsageRow[],
	selection: ModelSelection,
): ReadonlyMap<string, ReadonlySet<string>> {
	const keys = new Map<string, Set<string>>()
	for (const row of rows) {
		if (selection !== null && !selection.has(limitModelKey(row.model))) continue
		const planKeys = keys.get(row.plan) ?? new Set<string>()
		planKeys.add(limitModelKey(row.model))
		keys.set(row.plan, planKeys)
	}
	return keys
}

/**
 * Whether a Limits bar answers to the model filter, matched inside the bar's own plan. A model bar
 * needs its pooled key among that plan's ticked keys; a mixed bar stays when any model behind it
 * is, and a bar with an empty mix stays when the plan has any ticked model at all. Both sides
 * speak pooled keys (`gemini-4-neon`), so they meet through `planModelKeys` and `limitModelKey`.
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

/** The usage rows for the chosen pooled models, which the Cache section totals from scratch. */
export function filterRowsByModels(
	rows: readonly UsageRow[],
	selection: ModelSelection,
): UsageRow[] {
	if (selection === null) return [...rows]
	if (selection.size === 0) return []
	return rows.filter((row) => selection.has(limitModelKey(row.model)))
}
