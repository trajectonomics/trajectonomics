/**
 * Which month shows which tax year on the Tax page (web ADR 0039). The page picks a month's year with `periodFor`,
 * the later year where two share a month, so the menu asks the same question. Pure: dates as text, no `Date`.
 */
import type { TaxYear } from "../../contract"
import { addMonthsTo, firstDayOf, lastDayOf, monthOf } from "./month"
import { periodFor } from "./rows"

/** Whether a tax year's own dates hold a month, as the CLI wrote them. */
function holdsMonth(year: TaxYear, month: string): boolean {
	return year.from <= lastDayOf(month) && year.to >= firstDayOf(month)
}

/** The year the Tax page shows for a month: `periodFor`'s pick, the later year where two share a month. */
export function shownFor(years: readonly TaxYear[], month: string): TaxYear | undefined {
	const at = periodFor(years, month, null)
	return at === null || !holdsMonth(at.period, month) ? undefined : at.period
}

/**
 * The last month the Tax page shows this year for. A year that ends mid-month (6 Apr – 5 Apr) shares its last month
 * with the next year, which the page shows there, so the month steps back until the page shows this year.
 */
function lastShownMonth(year: TaxYear, years: readonly TaxYear[]): string {
	const first = monthOf(year.from)
	let month = monthOf(year.to)
	while (month > first && shownFor(years, month) !== year) month = addMonthsTo(month, -1)
	return month
}

/** The month each year writes before the range clamps it: the As-of for the year the page shows at the As-of. */
export function ownMonth(year: TaxYear, years: readonly TaxYear[], asOfMonth: string): string {
	return shownFor(years, asOfMonth) === year ? asOfMonth : lastShownMonth(year, years)
}
