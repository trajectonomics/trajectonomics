import type { ProjectionRun } from "../../contract"
import { formatMonth } from "../../format"
import { monthOf } from "../viewing-date/month"
import { ruleYearFor } from "../viewing-date/rows"
import { ruleYearsOf } from "./years"

/** What the Home card says: the first Rule year's amount, its month and its share of the savings. */
export interface WithdrawalsSummary {
	readonly amount: string
	readonly share: string | null
	/** The first Rule year's month, such as "Jun 2050". */
	readonly month: string
	readonly currency: string
	/** The CLI's own sentences about the run. */
	readonly notes: readonly string[]
}

/**
 * The card's figures at a viewing month, or null when the plan states no rule year. A month inside a Rule year
 * reads that year; before the rule starts and after the plan ends keep the first year's answer, as the page's
 * focus does (web ADR 0033).
 */
export function withdrawalsSummaryOf(
	run: ProjectionRun,
	month?: string,
): WithdrawalsSummary | null {
	const rows = ruleYearsOf(run)[0]?.rows ?? []
	const first = rows[0]
	if (first === undefined) return null
	const at =
		month === undefined || month === monthOf(run.asOf)
			? null
			: ruleYearFor(rows, month, run.runsOut?.date ?? run.horizon, run.runsOut?.date ?? null)
	const shown = at?.side === "in" ? at.period : first
	return {
		amount: shown.amount,
		share: shown.share,
		month: formatMonth(shown.date),
		currency: run.currency,
		notes: run.notes,
	}
}
