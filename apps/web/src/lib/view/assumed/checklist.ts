/**
 * The eight steps that make a plan more accurate (web ADR 0032). A step is done when the plan's
 * `scenario show` lists nothing assumed for it; a step that cannot apply to the plan is left out.
 * Pure, with no clock: the plan's own document decides every answer.
 */
import type { ScenarioDocument, Snapshot } from "../../contract"
import { withSearch } from "../links"
import { assumedGroups } from "./groups"
import type { AssumedGroup, AssumedGroupKey } from "./types"

export type AccuracyStepKey = "household" | AssumedGroupKey

export interface AccuracyStep {
	readonly key: AccuracyStepKey
	readonly label: string
	readonly done: boolean
	/** Where the step is done, with the address's query; null when it is done already. */
	readonly href: string | null
}

export interface AccuracyChecklist {
	readonly steps: readonly AccuracyStep[]
	readonly done: number
	readonly total: number
	readonly complete: boolean
	/** The share of steps done, as a whole percent for the bar: a count of steps, not money. */
	readonly percent: number
	/** The full list on the Plan page, with the query before the fragment. */
	/** The Plan page's list, or null when the plan assumes nothing there to list. */
	readonly listHref: string | null
}

/** The steps in the order the card shows them; inflation and amounts use a group's own page instead. */
const STEPS: readonly { key: AccuracyStepKey; label: string; page: string }[] = [
	{ key: "household", label: "Add your household", page: "/household/" },
	{ key: "inflation", label: "Set inflation", page: "/settings/assumptions/" },
	{ key: "account-rates", label: "Set account growth rates", page: "/settings/assumptions/" },
	{ key: "debt-rates", label: "Set debt interest rates", page: "/assets-and-debts/" },
	{ key: "amounts", label: "Set income and spending amounts", page: "/income/" },
	{ key: "unlabelled", label: "Label each income for tax", page: "/income/" },
	{ key: "allowances", label: "Pick the tax allowances you claim", page: "/settings/tax/" },
	{ key: "tax-figures", label: "Confirm this year's tax figures", page: "/tax/" },
]

function applicable(
	plan: ScenarioDocument,
	levies: boolean,
	income: boolean,
): ReadonlySet<AccuracyStepKey> {
	const keys: AccuracyStepKey[] = ["household", "inflation"]
	if (plan.accounts.some((account) => account.kind !== "liability")) keys.push("account-rates")
	if (plan.accounts.some((account) => account.kind === "liability")) keys.push("debt-rates")
	if (plan.flows.length > 0) keys.push("amounts")
	if (levies && income) keys.push("unlabelled")
	if (levies) keys.push("allowances", "tax-figures")
	return new Set(keys)
}

/** A group or its first line already carries the query, so only a bare page needs `withSearch`. */
function hrefOf(
	key: AccuracyStepKey,
	page: string,
	group: AssumedGroup | undefined,
	search: string,
): string {
	if (key === "amounts" && group?.lines[0]?.link !== undefined) return group.lines[0].link.href
	if (key === "inflation" && group?.link != null) return group.link.href
	return withSearch(page, search)
}

/**
 * What the Overview card draws. Null when there is no plan, its document read failed, or the Snapshot
 * was saved before `scenario show` listed what a plan assumes.
 */
export function accuracyChecklist(
	snapshot: Snapshot,
	plan: string | null,
	search: string,
): AccuracyChecklist | null {
	if (plan === null) return null
	const read = snapshot.reads.documents?.[plan]
	if (read?.ok !== true) return null
	const { assumed, document: stored, household } = read.data.scenario
	if (assumed === undefined) return null
	const groups = new Map(assumedGroups(assumed, stored, search).map((group) => [group.key, group]))
	const holder = household?.people.some((person) => person.role === "holder") === true
	const levies = (stored.levies?.length ?? 0) > 0
	const income = stored.flows.some((flow) => flow.kind === "income")
	const applies = applicable(stored, levies, income)
	const steps = STEPS.flatMap(({ key, label, page }): AccuracyStep[] => {
		if (!applies.has(key)) return []
		const group = key === "household" ? undefined : groups.get(key as AssumedGroupKey)
		const done = key === "household" ? holder : group === undefined
		return [{ key, label, done, href: done ? null : hrefOf(key, page, group, search) }]
	})
	const done = steps.filter((step) => step.done).length
	return {
		steps,
		done,
		total: steps.length,
		complete: steps.length > 0 && done === steps.length,
		percent: steps.length === 0 ? 0 : Math.round((done * 100) / steps.length),
		listHref: groups.size > 0 ? `${withSearch("/projection/", search)}#assumed` : null,
	}
}
