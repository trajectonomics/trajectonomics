/**
 * The month a person types into the viewing date's menu (web ADR 0039): integers on year and month text only,
 * clamped into the range. No `Date`, no clock, no I/O.
 */
import { fullMonthName } from "../../format/date"
import { type ViewingRange, viewingMonth } from "./range"

const YEAR_FIRST = /^(\d{4})[-/](\d{1,2})$/
const MONTH_FIRST = /^(\d{1,2})[-/](\d{4})$/
const NAME_FIRST = /^([a-z]+)\s+(\d{4})$/i
const YEAR_NAME = /^(\d{4})\s+([a-z]+)$/i
const YEAR_ONLY = /^\d{4}$/

/** The two capture groups a parse form names, as text. */
function groups(match: RegExpExecArray): readonly [string, string] {
	return [match[1] ?? "", match[2] ?? ""]
}

/** A year and a month number as `YYYY-MM`, or null when the number is not a month. */
function monthText(year: string, numberText: string): string | null {
	const number = Number(numberText)
	if (!Number.isInteger(number) || number < 1 || number > 12) return null
	return `${year}-${String(number).padStart(2, "0")}`
}

/** A month's name, or any start of it three letters or longer ("sep", "sept", "june"), as its number. */
function nameNumber(name: string): number | null {
	if (name.length < 3) return null
	for (let number = 1; number <= 12; number++) {
		if (fullMonthName(number).toLowerCase().startsWith(name)) return number
	}
	return null
}

function namedMonth(year: string, name: string): string | null {
	const number = nameNumber(name)
	return number === null ? null : monthText(year, String(number))
}

function numericTyped(raw: string): string | null {
	const yearFirst = YEAR_FIRST.exec(raw)
	if (yearFirst !== null) return monthText(...groups(yearFirst))
	const monthFirst = MONTH_FIRST.exec(raw)
	if (monthFirst !== null) {
		const [month, year] = groups(monthFirst)
		return monthText(year, month)
	}
	return YEAR_ONLY.test(raw) ? `${raw}-01` : null
}

function wordTyped(raw: string): string | null {
	const nameFirst = NAME_FIRST.exec(raw)
	if (nameFirst !== null) {
		const [name, year] = groups(nameFirst)
		return namedMonth(year, name)
	}
	const yearName = YEAR_NAME.exec(raw)
	if (yearName !== null) {
		const [year, name] = groups(yearName)
		return namedMonth(year, name)
	}
	return null
}

/**
 * The month the text names, clamped into the range: `2035-05`, `2035/5`, `5/2035`, `May 2035`, `2035 May` and a
 * bare year (January of it). Null when the text names no month.
 */
export function parseTyped(text: string, range: ViewingRange): string | null {
	const raw = text.trim().toLowerCase()
	const month = numericTyped(raw) ?? wordTyped(raw)
	return month === null ? null : viewingMonth(month, range)
}
