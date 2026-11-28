import { barHeights, toChartNumber } from "../../chart"
import { formatCompact, formatMonth, trimPercent } from "../../format"
import type { Terms } from "../projection/terms"
import { type PeriodAt, ruleYearFor } from "../viewing-date/rows"
import { sideSentence } from "../viewing-date/words"
import type { WithdrawalsView } from "./view"
import type { RuleYearRow } from "./years"

/** The Withdrawals page's focus point: the amount a viewing month's Rule year pays, and every year as a column. */
export interface WithdrawalsFocus {
	/** The question and the answer, for the sr-only heading. */
	readonly label: string
	/** The Rule year's amount, under the terms the page shows. */
	readonly amount: string
	readonly currency: string
	/** The picked Rule year's month, as a small tick under its column: "Jan 2027". */
	readonly picked: string
	/** The withdrawal rate the CLI states for the year, trimmed: "3.99%", or "" when it states none. */
	readonly share: string
	/** Each column's height as a percent of the tallest, for drawing only. */
	readonly heights: readonly number[]
	/** The picked Rule year's column, which carries the answer and is marked in the table. */
	readonly active: number
	/** One sentence when the month lies outside the Rule years; null when it is inside one. */
	readonly sentence: string | null
}

/**
 * The Rule year a viewing month reads in a view's first rule, which the page marks in the table. Null when the
 * plan has no rule years or the view holds no run, whose horizon or run-out date is where the last year ends.
 */
export function ruleYearAt(view: WithdrawalsView, month: string): RuleYearRow | null {
	return ruleYearPeriodAt(view, month)?.period ?? null
}

/** The picked Rule year with the side of the month, shared by the focus and the table's mark. */
function ruleYearPeriodAt(view: WithdrawalsView, month: string): PeriodAt<RuleYearRow> | null {
	const rule = view.rules[0]
	if (rule === undefined || view.end === null) return null
	return ruleYearFor(rule.rows, month, view.end, view.runsOut)
}

/**
 * The focus point of the first spending rule's years at one viewing month (web ADR 0033). Null when the plan has
 * no rule years, which is the page's own empty state. The picked column carries the answer; the heights are the
 * CLI's amounts placed for drawing only (web ADR 0002).
 */
export function withdrawalsFocusView(
	view: WithdrawalsView,
	terms: Terms,
	hidden: boolean,
	month: string,
): WithdrawalsFocus | null {
	const rule = view.rules[0]
	const side = ruleYearPeriodAt(view, month)
	if (rule === undefined || side === null || view.end === null) return null
	const at = side.period
	const real = terms === "real"
	const amount = real ? at.realAmount : at.amount
	const values = rule.rows.map((row) => toChartNumber(real ? row.realAmount : row.amount))
	const picked = formatMonth(at.date)
	const share = at.share === null ? "" : trimPercent(at.share)
	const savings = share === "" ? "" : `, ${share} of your savings`
	const tone = real ? ", in today's money" : ""
	const amountWords = hidden
		? view.rules.length > 1
			? "The first rule's amount is hidden."
			: "The amount is hidden."
		: `${formatCompact(amount)} ${view.currency}.`
	return {
		label: `What could you spend in retirement? ${amountWords} From ${picked}${savings}${tone}.`,
		amount,
		currency: view.currency,
		picked,
		share,
		heights: barHeights(values, 100),
		active: rule.rows.indexOf(at),
		sentence: sideSentence("rule", side.side, month, side.period, view.end),
	}
}
