import type { ScenarioDocument, TaxYear } from "../../contract"
import { firstLevyYears } from "../tax/levy"
import { groupedIds, realAssetsOf } from "./asset-document"
import { loanPartsOf } from "./loan-document"
import { plainAccounts } from "./unplaced"

/** What the Plan's strip of tabs shows under its chart. */
export type PlanTab = "income" | "expenses" | "assets" | "milestones" | "tax"

/** How a card list is drawn: the page's full card, or the Plan's one-line compact card. */
export type PlanDensity = "full" | "compact"

/** The tabs, in the order the strip lays them out. */
export const PLAN_TABS = [
	{ id: "income", label: "Income" },
	{ id: "expenses", label: "Expenses" },
	{ id: "assets", label: "Assets and debts" },
	{ id: "milestones", label: "Life dates" },
	{ id: "tax", label: "Tax" },
] as const satisfies readonly { readonly id: PlanTab; readonly label: string }[]

/** The tab an `items` query value names, and Income for a value this page does not know. */
export function tabOf(value: string): PlanTab {
	return PLAN_TABS.some((tab) => tab.id === value) ? (value as PlanTab) : "income"
}

/**
 * The index a key moves the tab strip to: Right and Left move and wrap, Home and End jump to the ends, and
 * any other key returns null so the browser keeps it.
 */
export function tabIndexFor(count: number, index: number, key: string): number | null {
	if (count === 0) return null
	if (key === "ArrowRight") return index === count - 1 ? 0 : index + 1
	if (key === "ArrowLeft") return index === 0 ? count - 1 : index - 1
	if (key === "Home") return 0
	if (key === "End") return count - 1
	return null
}

/** One tab with its name and the number of items the plan states for it; null when a count is not known. */
export interface PlanTabInfo {
	readonly id: PlanTab
	readonly label: string
	readonly count: number | null
}

/** The Flows of one kind the page lists: a real asset's parts are on its card, so they are not counted. */
function flowCount(doc: ScenarioDocument | null, kind: "income" | "expense"): number {
	if (doc === null) return 0
	const grouped = groupedIds(doc)
	return doc.flows.filter((flow) => flow.kind === kind && !grouped.has(flow.id)).length
}

/**
 * The cards of the Assets and debts tab: its plain Accounts, its homes and cars, and its loans. A loan that is
 * part of a home or car is on that card, so it is not counted again.
 */
function assetCount(doc: ScenarioDocument | null): number {
	if (doc === null) return 0
	const grouped = groupedIds(doc)
	const loans = loanPartsOf(doc).filter((loan) => !grouped.has(loan.account.id))
	return plainAccounts(doc).length + realAssetsOf(doc).length + loans.length
}

/**
 * The tabs with their counts, read from the plan's document and projection. A document's counts are 0 without
 * one; the Tax count is null until a successful projection states tax years, and the strip leaves it out.
 */
export function planTabs(
	doc: ScenarioDocument | null,
	years: readonly TaxYear[] | null = null,
): PlanTabInfo[] {
	const counts: Readonly<Record<PlanTab, number | null>> = {
		income: flowCount(doc, "income"),
		expenses: flowCount(doc, "expense"),
		assets: assetCount(doc),
		milestones: doc?.milestones?.length ?? 0,
		tax: years === null ? null : firstLevyYears(years).length,
	}
	return PLAN_TABS.map((tab) => ({ ...tab, count: counts[tab.id] }))
}

/** The strip's tabs: Tax appears only when a successful projection stated at least one tax year. */
export function shownTabs(tabs: readonly PlanTabInfo[]): readonly PlanTabInfo[] {
	return tabs.filter((tab) => tab.id !== "tax" || (tab.count ?? 0) > 0)
}
