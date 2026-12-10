/**
 * The Reporting years the Cash flow menu offers in Year view (web ADR 0047): the As-of's year first, then the
 * horizon's, each holding the month it writes into `?at=`. Pure: the CLI's dates as text, no `Date`, no clock.
 */
import { formatMonth, fullMonthName } from "../../format/date"
import { reportingYearOf } from "../../snapshot/breakdown"
import type { JumpOption } from "./jump"
import { type ViewingRange, viewingMonth } from "./range"
import { parseTyped } from "./typed"

/** A year's words: its number from January, else the two years its span touches, such as "2026–27". */
export function reportingYearWords(year: number, yearStart: number): string {
	return yearStart === 1 ? String(year) : `${year}–${String((year + 1) % 100).padStart(2, "0")}`
}

/** The first and last months of a Reporting year, as `YYYY-MM`. */
function yearMonths(year: number, yearStart: number): readonly [string, string] {
	const start = `${year}-${String(yearStart).padStart(2, "0")}`
	const end =
		yearStart === 1 ? `${year}-12` : `${year + 1}-${String(yearStart - 1).padStart(2, "0")}`
	return [start, end]
}

/** The month a year writes: the As-of month for the year holding it, else that year's last month in the range. */
export function reportingYearMonth(year: number, yearStart: number, range: ViewingRange): string {
	if (year === reportingYearOf(range.asOf, yearStart)) return range.asOf
	return viewingMonth(yearMonths(year, yearStart)[1], range)
}

/** The months of a year in words: "Nov – Dec 2026", or "Apr 2026 – Mar 2027" across two years. */
function monthsWords(from: string, to: string): string {
	const start = formatMonth(from)
	const end = formatMonth(to)
	return from.slice(0, 4) === to.slice(0, 4) ? `${start.slice(0, 3)} – ${end}` : `${start} – ${end}`
}

/** The years from the As-of's to the horizon's, the As-of's first as "This year"; a year outside the range is dropped. */
export function reportingYearChoices(range: ViewingRange, yearStart: number): JumpOption[] {
	const first = reportingYearOf(range.asOf, yearStart)
	const last = reportingYearOf(range.last, yearStart)
	const choices: JumpOption[] = []
	for (let year = first; year <= last; year += 1) {
		const [ownFirst, ownLast] = yearMonths(year, yearStart)
		if (ownLast < range.first || ownFirst > range.last) continue
		let from = ownFirst
		let to = ownLast
		if (from < range.first) from = range.first
		if (to > range.last) to = range.last
		choices.push({
			id: `year:${year}`,
			label: year === first ? "This year" : reportingYearWords(year, yearStart),
			detail: monthsWords(from, to),
			month: reportingYearMonth(year, yearStart, range),
			kind: "year",
		})
	}
	return choices
}

/**
 * The closed input's text: "Reporting year" with the year's words and its basis, such as "Reporting year 2026" for a
 * January start and "Reporting year 2026–27 · from April" for an April one. The range is kept for callers that pass it.
 */
export function reportingYearClosed(
	month: string,
	_range: ViewingRange,
	yearStart: number,
): string {
	const year = reportingYearOf(month, yearStart)
	const words = reportingYearWords(year, yearStart)
	const basis = yearStart === 1 ? "" : ` · from ${fullMonthName(yearStart)}`
	return `Reporting year ${words}${basis}`
}

/** The choices for typed text: a named year first, then the years whose words or months hold the text. */
export function reportingYearMatches(
	text: string,
	choices: readonly JumpOption[],
	range: ViewingRange,
	yearStart: number,
): JumpOption[] {
	const query = text.trim().toLowerCase()
	if (query === "") return [...choices]
	const choiceFor = (year: number): JumpOption | undefined =>
		choices.find((one) => one.id === `year:${year}`)
	const goTo = (year: number): JumpOption[] => {
		const choice = choiceFor(year)
		return choice === undefined
			? []
			: [{ id: "typed", label: `Go to ${year}`, detail: "", month: choice.month, kind: "typed" }]
	}
	let typed: JumpOption[] = []
	if (/^\d{4}$/.test(query)) typed = goTo(Number(query))
	else {
		const month = parseTyped(text, range)
		if (month !== null) typed = goTo(reportingYearOf(month, yearStart))
	}
	const jumped = new Set(typed.map((one) => one.month))
	const named = choices.filter(
		(one) =>
			!jumped.has(one.month) &&
			[one.label, one.detail].some((words) => dashless(words).includes(dashless(query))),
	)
	return [...typed, ...named]
}

/** Lower case, with an en or em dash read as the hyphen a person types: "2026–27" matches "2026-27". */
function dashless(text: string): string {
	return text.toLowerCase().replace(/[\u2013\u2014]/g, "-")
}
