import { shares, toChartNumber } from "../../chart"
import type { ProjectionAllowances, ProjectionRun } from "../../contract"
import { isAboveZero } from "../../format"
import { monthOf } from "../viewing-date/month"
import { periodFor } from "../viewing-date/rows"
import { sideSentence } from "../viewing-date/words"
import { taxBodyOf } from "./body"
import type { BracketBar } from "./bracket-bars"
import { headWords, savingWords } from "./focus-words"
import { focusYear } from "./focus-year"
import { firstLevyYears } from "./levy"
import { isRefund } from "./tax-rows"

/** What the "Save tax" action opens: the Tax allowances page, with the address's query string kept. */
const SAVE_TAX = { label: "Save tax", href: "/optimize/allowances/" }

/** One bracket's slice of the income bar; the last one is the bracket the last baht falls in. */
export interface TaxSegment {
	readonly share: number
	readonly top: boolean
}

/** The Tax page's focus point: the Return on screen's tax year as one bar of income split into its brackets. */
export interface TaxFocus {
	/** The question, the answer and the saving, for the sr-only heading. */
	readonly label: string
	readonly owed: string
	readonly refund: boolean
	readonly currency: string
	/** The settlement date, as a small tick under the bar. */
	readonly due: string
	/** The saving above zero the allowances read states for this Return and year, on the "Save" mark; null when none. */
	readonly saving: string | null
	/** One sentence when the month lies outside the tax years the Return states; null when it is in one. */
	readonly sentence: string | null
	readonly segments: readonly TaxSegment[]
	/** True when no bracket put income on the bar, so it draws a thin baseline instead of nothing. */
	readonly emptyBar: boolean
	/** At most one primary action, and only when the allowances read states a saving above zero. */
	readonly action: { readonly label: string; readonly href: string } | undefined
}

/**
 * The saving the allowances read states for the Return on screen and the shown tax year: the year with the same
 * filer and the same `from` as the year, so the "Save" mark always belongs to the year on screen (web ADR 0033).
 */
function currentSaving(
	data: ProjectionAllowances | null,
	filer: string | null,
	from: string,
): string | null {
	if (data === null) return null
	const year = data.taxYears.find(
		(one) => (filer === null ? one.filer === undefined : one.filer === filer) && one.from === from,
	)
	return year?.saving ?? null
}

/** Each reached bracket's share of the income bar, the last one marked as the top rate. */
function segmentShares(bars: readonly BracketBar[]): readonly TaxSegment[] {
	const weights = shares(bars.map((bar) => toChartNumber(bar.income)))
	return weights.map((share, index) => ({ share, top: index === weights.length - 1 }))
}

/**
 * The focus point of one projection's tax for the Return on screen (`filer`, null for a plan's one Return) and the
 * viewing month, from the same body the page draws its brackets from. Null for a plan with no tax rules or no tax
 * year. Every figure is the CLI's, and the bar's widths are its bracket incomes placed for drawing only (ADR 0002).
 */
export function taxFocusView(
	run: ProjectionRun,
	allowances: ProjectionAllowances | null,
	hidden: boolean,
	month: string,
	filer: string | null = null,
): TaxFocus | null {
	const years = filer === null ? run.taxYears : run.taxYears.filter((one) => one.filer === filer)
	const runsOut = run.runsOut?.date ?? null
	const at = periodFor(firstLevyYears(years), month, runsOut)
	const current = focusYear(taxBodyOf(years, run.tax, month, monthOf(run.asOf)), years, month)
	if (at === null || current === null) return null
	const saving = currentSaving(allowances, filer, at.period.from)
	const canSave = saving !== null && isAboveZero(saving)
	const stated = saving !== null && canSave ? saving : null
	const segments = segmentShares(current.bars)
	return {
		label: `${headWords(current.period, current.owed, current.settles, run.currency, hidden)}${
			stated === null ? "" : savingWords(stated, run.currency, hidden)
		}`,
		owed: current.owed,
		refund: isRefund(current.owed),
		currency: run.currency,
		due: current.settles,
		saving: stated,
		sentence: sideSentence("tax", at.side, month, at.period, runsOut ?? run.horizon),
		segments,
		emptyBar: segments.every((segment) => segment.share === 0),
		action: canSave ? SAVE_TAX : undefined,
	}
}
