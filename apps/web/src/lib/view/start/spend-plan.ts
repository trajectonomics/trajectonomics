/**
 * The plan's own Spending totals and its costs' end years, read from the Snapshot's "My plan" (design): the CLI's
 * Reporting-year totals and the dates its Anchors wrote. Pure; nothing is added up here.
 */
import type { Snapshot } from "../../contract"
import { yearSpans } from "../cashflow/span"
import { isZeroAmount } from "../compare/cell"
import { SETUP_PLAN_NAME } from "./setup"

/** The plan's first full Reporting year, its spending, and what it saves or is short. */
export interface PlanSpending {
	readonly year: number
	readonly spending: string
	readonly saved: string | null
	readonly short: string | null
}

/** The plan's own Spending and what it keeps or is short, from the Cash flow page's read; null at zero spending. */
export function planSpending(snapshot: Snapshot): PlanSpending | null {
	const read = snapshot.reads.projections[SETUP_PLAN_NAME]
	if (read?.ok !== true) return null
	const first = yearSpans(read.data).find((span) => !span.partial)
	const amountOf = (total: string) => first?.totals.find((one) => one.total === total)?.amount
	const spending = amountOf("spending")
	if (first === undefined || spending === undefined || isZeroAmount(spending)) return null
	const unmet = amountOf("unmet")
	if (unmet !== undefined && !isZeroAmount(unmet))
		return { year: first.year, spending, saved: null, short: unmet }
	return { year: first.year, spending, saved: amountOf("left over") ?? null, short: null }
}

/** Each stored expense Flow's end year, by id: the date the CLI wrote for the cost's Anchor. */
export function costEndYears(snapshot: Snapshot): ReadonlyMap<string, number> {
	const read = snapshot.reads.documents[SETUP_PLAN_NAME]
	if (read?.ok !== true) return new Map()
	const shown = read.data.scenario.document
	const ends = shown.flows.flatMap((flow) =>
		flow.kind === "expense" && flow.end !== undefined
			? [[flow.id, Number(flow.end.slice(0, 4))] as const]
			: [],
	)
	return new Map(ends)
}
