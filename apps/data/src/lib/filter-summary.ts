import type { ModelSelection } from "./model-selection"
import { ALL, isSelected, type PresetName, type Selection } from "./plan-selection"
import type { SelectorGroup } from "./selector-options"

/** A grouped list of checkboxes the filter menus draw. */
export type FilterOption = { key: string; label: string; est?: boolean }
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
): string {
	if (preset === "default") return "Default"
	if (preset === "all") return "All tiers"
	if (selected === null) return "All"
	if (selected === 0) return "None"
	if (preset === "measured") return "Measured only"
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
	// Measured only is a tier preset; the Plans trigger counts plans under it.
	return filterLabel(
		selection === null ? null : selectedPlanCount(selection, groups),
		groups.length,
		preset === "all" || preset === "default" ? preset : null,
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
	)
}

export function modelsFilterLabel(selection: ModelSelection, models: number): string {
	return filterLabel(selection === null ? null : selection.size, models)
}
