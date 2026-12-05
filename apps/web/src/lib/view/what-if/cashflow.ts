import type { ProjectionRun } from "../../contract"
import { viewedMonth } from "../cashflow/at"
import { sectionsOf } from "../cashflow/cashflow"
import { type CashflowSpan, monthSpans, yearSpans } from "../cashflow/span"
import { moneyCell, textCell } from "../compare/cell"
import type { Triple } from "./triple"

/** The reason a section has no change: `projection compare` states none for the cash-flow totals. */
const NO_CASHFLOW_CHANGE = "The CLI states no change for a cash-flow total"

/**
 * The span the lens states at the viewing month, and the baseline's same span, when the two compare.
 * Otherwise Year view names why it cannot: the year does not start in January, or the lens has no such
 * year. Month view names the lens's first year.
 */
export type ComparedSpan =
	| { readonly whatIf: CashflowSpan; readonly baseline: CashflowSpan | null }
	| { readonly otherYear: number }
	| { readonly kind: "yearStart"; readonly month: number }
	| { readonly kind: "missingYear"; readonly year: number }
	| null

function spanTotals(span: CashflowSpan | null): ReadonlyMap<string, string | null> {
	return span === null
		? new Map()
		: new Map(sectionsOf(span).map((section) => [section.total, section.amount]))
}

/** A what-if span's totals beside the baseline's same span; the CLI states no change between them. */
export function spanTriples(
	whatIf: CashflowSpan,
	baseline: CashflowSpan | null,
): readonly Triple[] {
	const before = spanTotals(baseline)
	const missing = whatIf.month === null ? "No such year" : "No such month"
	return [...spanTotals(whatIf)].flatMap(([total, amount]) => {
		if (amount === null) return []
		const was = before.get(total) ?? null
		return [
			{
				key: total,
				label: total,
				whatIf: moneyCell(amount),
				baseline: was === null ? textCell(missing) : moneyCell(was),
				change: { kind: "none", reason: NO_CASHFLOW_CHANGE },
			} satisfies Triple,
		]
	})
}

/**
 * Year view compares years of the same number only when those years start in January. A later start
 * names that month. A year the lens lacks names the lens's first year. Month view compares the same
 * `YYYY-MM`, and a month the lens lacks names the lens's first year.
 */
export function comparedSpan(
	lensRun: ProjectionRun,
	baselineRun: ProjectionRun | null,
	view: "year" | "month",
	month: string,
	yearStart: number,
): ComparedSpan {
	const plan = baselineRun ?? lensRun
	if (view === "month") return comparedMonth(lensRun, baselineRun, plan, month)
	const lens = yearSpans(lensRun)
	const first = lens[0]
	if (first === undefined) return null
	if (yearStart !== 1) return { kind: "yearStart", month: yearStart }
	const key = viewedMonth(plan, "year", month).month.slice(0, 4)
	const whatIf = lens.find((span) => span.key === key)
	if (whatIf === undefined) return { kind: "missingYear", year: first.year }
	const baseline =
		baselineRun === null ? null : (yearSpans(baselineRun).find((span) => span.key === key) ?? null)
	return { whatIf, baseline }
}

/** Month view compares the viewed `YYYY-MM` in both runs; a month the lens lacks names its first year. */
function comparedMonth(
	lensRun: ProjectionRun,
	baselineRun: ProjectionRun | null,
	plan: ProjectionRun,
	month: string,
): ComparedSpan {
	const months = monthSpans(lensRun)
	const first = yearSpans(lensRun)[0]
	if (months.length === 0 || first === undefined) return null
	const key = viewedMonth(plan, "month", month).month
	const whatIf = months.find((span) => span.key === key)
	if (whatIf === undefined) return { otherYear: first.year }
	const baseline =
		baselineRun === null ? null : (monthSpans(baselineRun).find((span) => span.key === key) ?? null)
	return { whatIf, baseline }
}
