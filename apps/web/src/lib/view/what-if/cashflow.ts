import type { ProjectionRun } from "../../contract"
import { viewedMonth } from "../cashflow/at"
import { rollupsOf, sectionsOf } from "../cashflow/cashflow"
import { type CashflowSpan, yearSpans } from "../cashflow/span"
import { moneyCell, textCell } from "../compare/cell"
import type { Triple } from "./triple"

/** The reason a section has no change: `projection compare` states none for the cash-flow totals. */
const NO_CASHFLOW_CHANGE = "The CLI states no change for a cash-flow total"

/** The section totals of one roll-up, by the total's name, as the CLI states them. Empty when the run has none. */
function totalsOf(run: ProjectionRun | null, index: number): ReadonlyMap<string, string | null> {
	const rollup = run === null ? undefined : rollupsOf(run).find((entry) => entry.index === index)
	if (rollup === undefined) return new Map()
	return new Map(sectionsOf(rollup).map((section) => [section.total, section.amount]))
}

/**
 * The section totals of one year of the what-if beside the same year of the baseline, each the CLI's
 * `cashflowTotals` row (`projection run --breakdown`). The CLI states no change between them, so none is
 * shown. A section the what-if run does not state is left out.
 */
export function cashflowTriples(
	whatIf: ProjectionRun,
	baseline: ProjectionRun | null,
	index: number,
): readonly Triple[] {
	const before = totalsOf(baseline, index)
	return [...totalsOf(whatIf, index)].flatMap(([total, amount]) => {
		if (amount === null) return []
		const was = before.get(total) ?? null
		return [
			{
				key: total,
				label: total,
				whatIf: moneyCell(amount),
				baseline: was === null ? textCell("No such year") : moneyCell(was),
				change: { kind: "none", reason: NO_CASHFLOW_CHANGE },
			} satisfies Triple,
		]
	})
}

/** The span the lens states at the viewing month, and the baseline's same span, when the two compare. */
export type ComparedSpan =
	| { readonly whatIf: CashflowSpan; readonly baseline: CashflowSpan | null }
	| { readonly otherYear: number }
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
 * Year view compares years of the same number only when the lens's years start in January. Otherwise the
 * panel names the lens's first year and shows no figures. Month view's comparison lands with the months.
 */
export function comparedSpan(
	lensRun: ProjectionRun,
	baselineRun: ProjectionRun | null,
	view: "year" | "month",
	month: string,
	yearStart: number,
): ComparedSpan {
	const lens = yearSpans(lensRun)
	const first = lens[0]
	if (first === undefined || view === "month") return null
	if (yearStart !== 1) return { otherYear: first.year }
	const plan = baselineRun ?? lensRun
	const key = viewedMonth(plan, "year", month).month.slice(0, 4)
	const whatIf = lens.find((span) => span.key === key)
	if (whatIf === undefined) return { otherYear: first.year }
	const baseline =
		baselineRun === null ? null : (yearSpans(baselineRun).find((span) => span.key === key) ?? null)
	return { whatIf, baseline }
}
