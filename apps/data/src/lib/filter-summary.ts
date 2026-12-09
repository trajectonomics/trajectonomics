import { ALL_MODELS, type ModelChoice, type ModelSelection } from "./model-selection"
import { ALL, isSelected, type PresetName, type Selection } from "./plan-selection"
import type { SelectorGroup } from "./selector-options"

/** A grouped list of checkboxes the filter menus draw. */
export type FilterOption = { key: string; label: string; est?: boolean; rough?: boolean }
export type FilterGroup = { plan: string; planName: string; options: FilterOption[] }

/** Whether an option's name answers a search, case-insensitively. */
export function nameMatches(name: string, query: string): boolean {
	return query === "" || name.toLowerCase().includes(query.toLowerCase())
}

/** The short label on a filter trigger: a preset, all, none, or a count. */
export function filterLabel(
	selected: number | null,
	total: number,
	preset: PresetName | null = null,
	allLabel = "All",
): string {
	if (preset === "default") return "Default"
	if (preset === "confident") return "High confidence"
	if (preset === "all") return allLabel
	if (selected === null) return "All"
	if (selected === 0) return "None"
	return `${selected} of ${total}`
}

/** The count of drawn bars beside the filter row. */
export function barCountText(visible: number, total: number): string {
	return `${visible} of ${total} bars`
}

/** How many plans show at least one tier, which is what the chart shows of them. */
export function selectedPlanCount(selection: Selection, groups: readonly SelectorGroup[]): number {
	return groups.filter((group) => group.options.some((option) => isSelected(selection, option.key)))
		.length
}

/** The Plans trigger counts whole plans; the Tiers trigger counts keys. */
export function plansFilterLabel(
	selection: Selection,
	groups: readonly SelectorGroup[],
	preset: PresetName | null,
): string {
	return filterLabel(
		selection === null ? null : selectedPlanCount(selection, groups),
		groups.length,
		preset,
		"All tiers",
	)
}

export function tiersFilterLabel(
	selection: Selection,
	keys: number,
	preset: PresetName | null,
): string {
	return filterLabel(
		selection === ALL ? keys : selection === null ? null : selection.size,
		keys,
		preset,
		"All tiers",
	)
}

export function modelsFilterLabel(
	selection: ModelSelection,
	models: number,
	preset: PresetName | null,
): string {
	return filterLabel(selection === null ? null : selection.size, models, preset, "All models")
}

/**
 * A Models-menu toggle from the resolved selection (null is every model): ticking every listed
 * model is the All preset, never a lookalike second state with the same label.
 */
export function toggleModelKey(
	current: ModelSelection,
	key: string,
	allIds: readonly string[],
): ModelChoice {
	const next = new Set(current ?? allIds)
	if (next.has(key)) next.delete(key)
	else next.add(key)
	const full = allIds.length > 0 && allIds.every((id) => next.has(id))
	return full ? ALL_MODELS : next
}

/** Toggles one key in a plan or tier selection, starting from every key when nothing is chosen. */
export function toggleKey(current: Selection, key: string, base: Iterable<string>): Set<string> {
	const next = new Set(current === null || current === ALL ? base : current)
	if (next.has(key)) next.delete(key)
	else next.add(key)
	return next
}
