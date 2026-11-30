import { planTierName } from "./plans"
import type { SelectorGroup, SelectorOption } from "./selector-options"

/**
 * Every tier, including ones the current window never names. A key list cannot stand for "all":
 * a tier seen only in the 5-hour or 30-day window would be left out of the week's selector groups.
 */
export const ALL: unique symbol = Symbol("all tiers")

/** The plans and tiers a person chose to see; null means the default selection. */
export type Selection = ReadonlySet<string> | null | typeof ALL

/** A preset the selector offers: the default, everything, the measured tiers, or nothing. */
export type PresetName = "default" | "all" | "measured" | "none"

/** Every option key the selector knows, in group order. */
export function allSelectorKeys(groups: readonly SelectorGroup[]): string[] {
	return groups.flatMap((group) => group.options.map((option) => option.key))
}

/** The measured tiers the default set draws; scaled tiers need an explicit choice. */
export function measuredKeys(groups: readonly SelectorGroup[]): Set<string> {
	return new Set(
		groups.flatMap((group) =>
			group.options.filter((option) => !option.scaled).map((option) => option.key),
		),
	)
}

function decodeEntry(entry: string): string {
	try {
		return decodeURIComponent(entry)
	} catch {
		return entry
	}
}

/**
 * The selection in an address's `plans` parameter: comma-separated keys, each decoded on its own.
 * `none` is the explicit empty selection Clear writes, which survives a reload; `all` shows every
 * tier of every window; an absent or empty parameter selects the default set.
 */
export function selectionFromSearch(search: string): Selection {
	const raw = new URLSearchParams(search).get("plans")
	if (raw === null || raw === "") return null
	if (raw === "none") return new Set()
	if (raw === "all") return ALL
	const keys = raw
		.split(",")
		.map(decodeEntry)
		.filter((key) => key !== "")
	return keys.length === 0 ? null : new Set(keys)
}

/** The address search with the selection written, every other parameter kept. */
export function selectionToSearch(search: string, selection: Selection): string {
	const params = new URLSearchParams(search)
	if (selection === null) params.delete("plans")
	else if (selection === ALL) params.set("plans", "all")
	else if (selection.size === 0) params.set("plans", "none")
	else params.set("plans", [...selection].join(","))
	const next = params.toString()
	return next === "" ? "" : `?${next}`
}

/** Whether a bar or dot is selected. Everything is selected when no filter is set. */
export function isSelected(selection: Selection, key: string): boolean {
	return selection === null || selection === ALL || selection.has(key)
}

/** Whether any tier of a plan is selected; a usage or token chart filters at plan level. */
export function planVisible(selection: Selection, plan: string): boolean {
	if (selection === null || selection === ALL) return true
	const prefix = `${plan}:`
	for (const key of selection) {
		if (key === plan || key.startsWith(prefix)) return true
	}
	return false
}

/**
 * The selection narrowed to the keys the selector knows. A non-empty selection with no known key
 * falls back to every bar, so a stale address filter never empties the page; an explicit empty
 * selection stays empty.
 */
export function knownSelection(selection: Selection, groups: readonly SelectorGroup[]): Selection {
	if (selection === null || selection === ALL || selection.size === 0) return selection
	const known = new Set(allSelectorKeys(groups))
	const next = new Set([...selection].filter((key) => known.has(key)))
	return next.size === 0 ? null : next
}

/** Which preset a selection equals: the default, everything, measured tiers, nothing, or none. */
export function activePreset(
	selection: Selection,
	groups: readonly SelectorGroup[],
): PresetName | null {
	if (selection === ALL) return "all"
	if (selection === null) return "default"
	if (selection.size === 0) return "none"
	const keys = allSelectorKeys(groups)
	if (keys.length > 0 && keys.every((key) => selection.has(key))) return "all"
	const measured = groups.flatMap((group) =>
		group.options.filter((option) => !option.scaled).map((option) => option.key),
	)
	if (measured.length !== selection.size) return null
	return measured.every((key) => selection.has(key)) ? "measured" : null
}

/** The accessible name of one chip: its plan, its tier, and that a scaled tier is an estimate. */
export function optionLabel(planName: string, option: SelectorOption): string {
	const name = option.tier === null ? `${planName} All tiers` : planTierName(planName, option.tier)
	return `${name}${option.scaled ? " estimated" : ""}`
}
