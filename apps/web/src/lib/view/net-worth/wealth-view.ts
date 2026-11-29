/**
 * The net-worth chart's whole view at one page state: its columns, its bands and the date its viewing rule
 * stands at. Pure: every date and figure comes from the Snapshot, and nothing is computed about money.
 */
import type { Snapshot } from "../../contract"
import type { NetWorthAt } from "../viewing-date/rows"
import type { PlanBalances } from "./plan-balances"
import { type WealthBand, wealthGroups } from "./wealth-groups"
import { historyColumns, planColumns, type WealthColumn } from "./wealth-points"
import { WEALTH_CAPTION } from "./wealth-words"

export interface WealthView {
	readonly columns: readonly WealthColumn[]
	readonly groups: readonly WealthBand[]
	/** The kind of viewing month, which names the marker's rule. */
	readonly kind: NetWorthAt["kind"]
	/** "Months up to today, then the plan's year-ends". */
	readonly caption: string
	/** The date the viewing rule stands at; null where no mark belongs. */
	readonly marked: string | null
}

/** The month-end a viewing month marks: its own date in history, the join at the As-of, or a plan year-end. */
function markedDate(
	at: NetWorthAt,
	snapshot: Snapshot,
	planBalances: PlanBalances | null,
): string | null {
	switch (at.kind) {
		case "today":
			return snapshot.params.asOf
		case "past":
			return at.read.ok ? at.read.data.asOf : null
		case "future":
			return planBalances?.date ?? null
		case "ranOut":
		case "missing":
			return null
	}
}

/** The plan's currency, so history and plan stack in one unit; null without a plan, when history keeps its own. */
function planCurrency(snapshot: Snapshot, plan: string): string | null {
	const read = snapshot.reads.projections[plan]
	return read?.ok === true ? read.data.currency : null
}

/** The chart, or null when neither history nor plan states a column to draw. */
export function wealthView(
	snapshot: Snapshot,
	plan: string,
	at: NetWorthAt,
	planBalances: PlanBalances | null,
): WealthView | null {
	const columns: WealthColumn[] = [
		...historyColumns(
			snapshot.reads.netWorthHistory,
			snapshot.params.historyDates,
			planCurrency(snapshot, plan),
		),
		...planColumns(snapshot, plan),
	]
	if (columns.length === 0) return null
	return {
		columns,
		groups: wealthGroups(columns),
		kind: at.kind,
		caption: WEALTH_CAPTION,
		marked: markedDate(at, snapshot, planBalances),
	}
}
