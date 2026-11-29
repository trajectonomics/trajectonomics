import type { WaterfallEntry } from "../../chart/waterfall-types"
import type { TaxYear } from "../../contract"
import { formatDate } from "../../format"
import { firstDayOf, lastDayOf } from "../viewing-date/month"
import { periodFor } from "../viewing-date/rows"
import { type BracketBar, bracketBars } from "./bracket-bars"
import { firstLevyYears } from "./levy"
import { rateWords } from "./rate-words"
import { periodOf } from "./tax-rows"
import { taxWalkEntries } from "./walk-entries"

/** One line of the walk from assessable income to taxable income. */
export interface WalkLine {
	readonly key: string
	readonly label: string
	readonly amount: string
	/** True for a line taken off the one above it, which the page says in words. */
	readonly less: boolean
}

/** The tax year that holds the viewing month, as the page explains it: where its income was taxed and at what rates. */
export interface CurrentYear {
	readonly levy: string
	readonly period: string
	/** True when the year holds both the viewing month and the As-of month, so the page may call it "This tax year". */
	readonly current: boolean
	/** What the year owes, or refunds when negative, as the CLI states it. */
	readonly owed: string
	/** The date the year settles, written out. */
	readonly settles: string
	/** The CLI's own notes for this year, such as the minimum tax applying; shown above the brackets. */
	readonly notes: readonly string[]
	readonly walk: readonly WalkLine[] | null
	/** The same walk as waterfall bars, drawn above its screen-reader-only words. */
	readonly walkEntries: readonly WaterfallEntry[] | null
	readonly bars: readonly BracketBar[] | null
	/** The taxable income that fits in the top bracket's rate before the next one; absent in the highest bracket. */
	readonly toNextBracket: string | null
	readonly topRate: string | null
	readonly shareOfIncome: string | null
}

/** Whether the CLI stated anything about how the year's tax was reached. A hand-written Levy states none. */
export function hasWalk(year: TaxYear): boolean {
	return (
		year.walk !== undefined ||
		year.brackets !== undefined ||
		year.marginalRateBps !== undefined ||
		year.effectiveRateBps !== undefined
	)
}

function walkLines(year: TaxYear): readonly WalkLine[] | null {
	const walk = year.walk
	if (!walk) return null
	return [
		{ key: "assessable", label: "Assessable income", amount: walk.assessable, less: false },
		{ key: "expenses", label: "Expenses", amount: walk.expenses, less: true },
		{ key: "allowances", label: "Allowances", amount: walk.allowances, less: true },
		{ key: "taxable", label: "Taxable income", amount: walk.taxableIncome, less: false },
	]
}

/** Whether a tax year's own period holds a month: its dates, compared as the CLI wrote them. */
function holdsMonth(year: TaxYear, month: string): boolean {
	return year.from <= lastDayOf(month) && year.to >= firstDayOf(month)
}

/**
 * The tax year that holds a viewing month, from the first Levy's years only (web ADR 0033). The one year picker
 * every page and card uses: a month before the years reads the first, and one after them the last.
 */
export function taxYearFor(month: string, years: readonly TaxYear[]): TaxYear | null {
	return periodFor(firstLevyYears(years), month, null)?.period ?? null
}

/**
 * The tax year the viewing month picks, or null when there is none or the CLI stated nothing about it (a
 * hand-written Levy). A month before the years reads the first, and one after them the last, as the period the
 * month is in says (web ADR 0033); only the first Levy's years are read, and nothing is worked out.
 */
export function currentYear(
	years: readonly TaxYear[],
	month: string,
	asOfMonth: string,
): CurrentYear | null {
	const year = taxYearFor(month, years)
	if (year === null || !hasWalk(year)) return null
	return {
		levy: year.levy,
		period: periodOf(year),
		current: holdsMonth(year, month) && holdsMonth(year, asOfMonth),
		owed: year.owed,
		settles: formatDate(year.settlementDate),
		notes: year.notes ?? [],
		walk: walkLines(year),
		walkEntries: taxWalkEntries(year),
		bars: year.brackets ? bracketBars(year.brackets) : null,
		toNextBracket: year.toNextBracket ?? null,
		topRate: year.marginalRateBps === undefined ? null : rateWords(year.marginalRateBps),
		shareOfIncome: year.effectiveRateBps === undefined ? null : rateWords(year.effectiveRateBps),
	}
}
