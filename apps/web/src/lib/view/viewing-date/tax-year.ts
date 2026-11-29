/**
 * The tax years a Tax page's viewing menu offers (web ADR 0039). Tax is per year, so the menu picks a year from the
 * selected plan's projection Read, never a month of its own. Pure: the CLI's dates as text and integer comparisons,
 * with no `Date`, no clock, no I/O and no money arithmetic.
 */
import type { TaxYear } from "../../contract"
import { periodOf } from "../tax/tax-rows"
import type { JumpOption } from "./jump"
import { firstDayOf, lastDayOf, monthOf } from "./month"
import { type ViewingRange, viewingMonth } from "./range"
import { periodFor } from "./rows"
import { parseTyped } from "./typed"

/** Whether a tax year's own dates hold a month, as the CLI wrote them. */
function holdsMonth(year: TaxYear, month: string): boolean {
	return year.from <= lastDayOf(month) && year.to >= firstDayOf(month)
}

/**
 * The month a tax year writes. The year holding the As-of writes that month, so `atParam` leaves `?at=` out;
 * every other year writes its last month, stable because the CLI states the whole year and any month inside shows it.
 */
export function taxYearMonth(year: TaxYear, asOfMonth: string, range: ViewingRange): string {
	if (holdsMonth(year, asOfMonth)) return asOfMonth
	return viewingMonth(monthOf(year.to), range)
}

/** The menu's years, the As-of year first as "This tax year", then the rest in date order inside the range. */
export function taxYearChoices(
	years: readonly TaxYear[],
	range: ViewingRange,
	asOfMonth: string,
): JumpOption[] {
	const current = years.find((year) => holdsMonth(year, asOfMonth))
	const ordered =
		current === undefined ? years : [current, ...years.filter((year) => year !== current)]
	// Test the year's own month before `taxYearMonth` clamps, so a year outside the range is dropped rather than
	// silently shown as another year's month.
	const own = (year: TaxYear) => (holdsMonth(year, asOfMonth) ? asOfMonth : monthOf(year.to))
	return ordered
		.filter((year) => own(year) >= range.first && own(year) <= range.last)
		.map((year) => ({
			id: `tax-year:${year.from}`,
			label: year === current ? "This tax year" : `Tax year ${periodOf(year)}`,
			detail: periodOf(year),
			month: taxYearMonth(year, asOfMonth, range),
			kind: "tax-year" as const,
		}))
}

/** The closed input's label: the year holding the month, with "this year" when it also holds the As-of. */
export function taxYearClosed(years: readonly TaxYear[], month: string, asOfMonth: string): string {
	const at = periodFor(years, month, null)
	if (at === null) return ""
	const words = periodOf(at.period)
	return `Tax year ${words}${holdsMonth(at.period, asOfMonth) ? " · this year" : ""}`
}

/**
 * The choices for the text in the input: a typed year or month first as a "Go to Tax year X" jump, then the labels
 * and dates that hold the text. A year is matched by either of its ends, as the CLI wrote them.
 */
export function taxYearMatches(
	text: string,
	choices: readonly JumpOption[],
	years: readonly TaxYear[],
	range: ViewingRange,
): JumpOption[] {
	const query = text.trim().toLowerCase()
	if (query === "") return [...choices]
	const choiceFor = (year: TaxYear): JumpOption | undefined =>
		choices.find((one) => one.id === `tax-year:${year.from}`)
	const typedFor = (year: TaxYear): JumpOption[] => {
		const choice = choiceFor(year)
		return choice === undefined
			? []
			: [
					{
						id: "typed",
						label: `Go to Tax year ${periodOf(year)}`,
						detail: "",
						month: choice.month,
						kind: "typed" as const,
					},
				]
	}
	let typed: JumpOption[] = []
	if (/^\d{4}$/.test(query)) {
		const year = years.find((one) => one.from.slice(0, 4) === query || one.to.slice(0, 4) === query)
		if (year !== undefined) typed = typedFor(year)
	} else {
		const month = parseTyped(text, range)
		const year = month === null ? undefined : periodFor(years, month, null)?.period
		if (year !== undefined) typed = typedFor(year)
	}
	const named = choices.filter(
		(one) => one.label.toLowerCase().includes(query) || one.detail.toLowerCase().includes(query),
	)
	return [...typed, ...named]
}
