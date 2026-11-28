import type { PlanBar } from "./plan-bars"
import { planCatalog } from "./plan-catalog"

/** The plans and tiers a person chose to see; null means every bar is selected. */
export type Selection = ReadonlySet<string> | null

/** One tier a plan shows in the selector. */
export type SelectorOption = {
	key: string
	tier: string | null
	/** The tier is scaled from a measured one, so the chart marks it estimated. */
	scaled: boolean
}

/** One plan's tiers in the selector, in the order the chips are drawn. */
export type SelectorGroup = {
	plan: string
	planName: string
	options: SelectorOption[]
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
 * An absent or empty parameter selects everything.
 */
export function selectionFromSearch(search: string): Selection {
	const raw = new URLSearchParams(search).get("plans")
	if (raw === null || raw === "") return null
	const keys = raw
		.split(",")
		.map(decodeEntry)
		.filter((key) => key !== "")
	if (keys.length === 0) return null
	return new Set(keys)
}

/** The address search with the selection written, every other parameter kept. */
export function selectionToSearch(search: string, selection: Selection): string {
	const params = new URLSearchParams(search)
	if (selection === null) params.delete("plans")
	else params.set("plans", [...selection].join(","))
	const next = params.toString()
	return next === "" ? "" : `?${next}`
}

/** Whether a bar or dot is selected. Everything is selected when no filter is set. */
export function isSelected(selection: Selection, key: string): boolean {
	return selection === null || selection.has(key)
}

/** Whether any tier of a plan is selected; a usage or token chart filters at plan level. */
export function planVisible(selection: Selection, plan: string): boolean {
	if (selection === null) return true
	const prefix = `${plan}:`
	for (const key of selection) {
		if (key === plan || key.startsWith(prefix)) return true
	}
	return false
}

/** One group per plan in first-seen order: its measured tier first, then scaled tiers by catalogue. */
export function selectorOptions(bars: readonly PlanBar[]): SelectorGroup[] {
	const groups = new Map<
		string,
		{ planName: string; measured: SelectorOption[]; scaled: SelectorOption[] }
	>()
	const seen = new Set<string>()
	for (const bar of bars) {
		let group = groups.get(bar.plan)
		if (group === undefined) {
			group = { planName: bar.planName, measured: [], scaled: [] }
			groups.set(bar.plan, group)
		}
		if (seen.has(bar.key)) continue
		seen.add(bar.key)
		const option = { key: bar.key, tier: bar.tier, scaled: bar.scaledFrom !== null }
		if (bar.scaledFrom === null) group.measured.push(option)
		else group.scaled.push(option)
	}
	return [...groups.entries()].map(([plan, group]) => ({
		plan,
		planName: group.planName,
		options: [...group.measured, ...inCatalogOrder(plan, group.scaled)],
	}))
}

function inCatalogOrder(plan: string, options: readonly SelectorOption[]): SelectorOption[] {
	const catalog = planCatalog(plan)
	if (catalog === null) return [...options]
	const order = new Map(catalog.tiers.map((tier, index) => [tier.name, index]))
	const rank = (option: SelectorOption): number =>
		option.tier === null ? catalog.tiers.length : (order.get(option.tier) ?? catalog.tiers.length)
	return [...options].sort((left, right) => rank(left) - rank(right))
}
