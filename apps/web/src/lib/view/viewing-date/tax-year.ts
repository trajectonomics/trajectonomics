/**
 * The tax years a Tax page's viewing menu offers (web ADR 0039). Tax is per year, so the menu picks a year from the
 * selected plan's projection Read, never a month of its own. Pure: the CLI's dates as text and integer comparisons,
 * with no `Date`, no clock, no I/O and no money arithmetic.
 */
import type { TaxYear } from "../../contract"
import { periodOf } from "../tax/tax-rows"
import type { JumpOption } from "./jump"
import { type ViewingRange, viewingMonth } from "./range"
import { periodFor } from "./rows"
import { ownMonth, shownFor } from "./tax-year-month"
import { parseTyped } from "./typed"

/**
 * The month a tax year writes. The year the page shows at the As-of writes that month, so `atParam` leaves `?at=`
 * out; every other year writes the last month the page shows it for, stable because any month inside shows it.
 */
export function taxYearMonth(
	year: TaxYear,
	years: readonly TaxYear[],
	asOfMonth: string,
	range: ViewingRange,
	asOf: string | null = null,
): string {
	return viewingMonth(ownMonth(year, years, asOfMonth, asOf), range)
}

/** The menu's years, the As-of year first as "This tax year", then the rest in date order inside the range. */
export function taxYearChoices(
	years: readonly TaxYear[],
	range: ViewingRange,
	asOfMonth: string,
	asOf: string | null = null,
): JumpOption[] {
	const current = shownFor(years, asOfMonth, asOf)
	const ordered =
		current === undefined ? years : [current, ...years.filter((year) => year !== current)]
	// Test the year's own month before the range clamps it, so a year outside the range is dropped rather than
	// silently shown as another year's month.
	return ordered
		.filter((year) => {
			const own = ownMonth(year, years, asOfMonth, asOf)
			return own >= range.first && own <= range.last
		})
		.map((year) => ({
			id: `tax-year:${year.from}`,
			label: year === current ? "This tax year" : `Tax year ${periodOf(year)}`,
			detail: periodOf(year),
			month: taxYearMonth(year, years, asOfMonth, range, asOf),
			kind: "tax-year" as const,
		}))
}

/**
 * The closed input's text: the year's period words, with "this year" when the page shows it at the As-of too. The
 * Tax page's own heading says it is tax, so the words stay short enough for a phone's top bar.
 */
export function taxYearClosed(
	years: readonly TaxYear[],
	month: string,
	asOfMonth: string,
	asOf: string | null = null,
): string {
	const at = periodFor(years, month, null, asOf)
	if (at === null) return ""
	return `${periodOf(at.period)}${at.period === shownFor(years, asOfMonth, asOf) ? " · this year" : ""}`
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
	asOf: string | null = null,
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
		// A typed year is the tax year that starts in it, else the one that ends in it.
		const year =
			years.find((one) => one.from.slice(0, 4) === query) ??
			years.find((one) => one.to.slice(0, 4) === query)
		if (year !== undefined) typed = typedFor(year)
	} else {
		const month = parseTyped(text, range)
		const year = month === null ? undefined : periodFor(years, month, null, asOf)?.period
		if (year !== undefined) typed = typedFor(year)
	}
	// The year a typed jump goes to is not listed again under its own name.
	const jumped = new Set(typed.map((one) => one.month))
	const named = choices.filter(
		(one) =>
			!jumped.has(one.month) &&
			(one.label.toLowerCase().includes(query) || one.detail.toLowerCase().includes(query)),
	)
	return [...typed, ...named]
}
