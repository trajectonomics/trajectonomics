/** Retention dates: UTC dates only, never a time of day (ADR 0001, decision 6). */

/** A row stays readable for this many days after `created_on`. */
export const RETENTION_DAYS = 179

const DAY_MS = 86_400_000

/** Days since 1970-01-01, for a UTC civil date. */
function daysFromCivil(year: number, month: number, day: number): number {
	const shiftedYear = month <= 2 ? year - 1 : year
	const era = Math.floor(shiftedYear / 400)
	const yearOfEra = shiftedYear - era * 400
	const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1
	const dayOfEra =
		yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear
	return era * 146097 + dayOfEra - 719468
}

/** The UTC civil date for days since 1970-01-01. */
function civilFromDays(days: number): { year: number; month: number; day: number } {
	const shifted = days + 719468
	const era = Math.floor(shifted / 146097)
	const dayOfEra = shifted - era * 146097
	const yearOfEra = Math.floor(
		(dayOfEra -
			Math.floor(dayOfEra / 1460) +
			Math.floor(dayOfEra / 36524) -
			Math.floor(dayOfEra / 146096)) /
			365,
	)
	const year = yearOfEra + era * 400
	const dayOfYear =
		dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100))
	const monthPrime = Math.floor((5 * dayOfYear + 2) / 153)
	const day = dayOfYear - Math.floor((153 * monthPrime + 2) / 5) + 1
	const month = monthPrime + (monthPrime < 10 ? 3 : -9)
	return { year: year + (month <= 2 ? 1 : 0), month, day }
}

function format(date: { year: number; month: number; day: number }): string {
	return `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`
}

/** The UTC date `YYYY-MM-DD` of an instant in milliseconds. */
export function utcDate(nowMs: number): string {
	return format(civilFromDays(Math.floor(nowMs / DAY_MS)))
}

/** A row's expiry date: `createdOn` plus 179 days, as a UTC date. */
export function expiresOn(createdOn: string): string {
	const [year, month, day] = createdOn.split("-").map(Number)
	if (year === undefined || month === undefined || day === undefined) return createdOn
	return format(civilFromDays(daysFromCivil(year, month, day) + RETENTION_DAYS))
}

/** True when the row is past its expiry: `expiresOn` is today or earlier. */
export function isExpired(expiresOnDate: string, today: string): boolean {
	return expiresOnDate <= today
}
