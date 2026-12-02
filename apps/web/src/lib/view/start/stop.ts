/**
 * Step Stop's dates and ages (design PR 12 §3.1): the month a stop age falls in, the ages the select offers, its
 * default and the earned income a household stop ends. Pure: only the dates the CLI or the person stated are compared,
 * and no money is read.
 */
import type { Fi } from "../../contract"
import type { SetupBody } from "../../edit/setup-edit"
import { formatMonth } from "../../format/date"
import { stopOption, stopOptionPassed, stopOptionPastLife } from "./stop-words"
import type { SetupPerson } from "./you"

/** "YYYY-MM": the month a stop age's Anchor falls in, the end of the birth month in born year + age (cli ADR 0089). */
export function stopMonth(born: string, age: number): string {
	return `${String(Number(born.slice(0, 4)) + age).padStart(4, "0")}-${born.slice(5, 7)}`
}

/** The first age whose stop month is not before the As-of's month. Same rule as `passed()` in setup-ages.ts. */
export function minStopAge(born: string, asOf: string): number {
	const age = Number(asOf.slice(0, 4)) - Number(born.slice(0, 4))
	return stopMonth(born, age) < asOf.slice(0, 7) ? age + 1 : age
}

/** A person's age at the end of month `month` ("YYYY-MM"): they turn N at the end of their birth month. */
export function ageAtMonthEnd(born: string, month: string): number {
	const beforeBirthday = Number(month.slice(5, 7)) < Number(born.slice(5, 7))
	return Number(month.slice(0, 4)) - Number(born.slice(0, 4)) - (beforeBirthday ? 1 : 0)
}

/** The first stop age at or after the FI date, from the CLI's age at that date; null when the CLI states none. */
export function fiStopAge(fi: Fi["fi"], born: string): number | null {
	if (fi.reachable !== true) return null
	const me = fi.ages.find((age) => age.person === "me")
	if (me === undefined) return null
	return stopMonth(born, me.age) >= fi.fiDate.slice(0, 7) ? me.age : me.age + 1
}

/** One option of the stop age select, and the reason a stored age outside the range is marked. */
export interface StopChoice {
	readonly age: number
	/** "33 · Jun 2036", "20 · passed" or "95 · after your plan ends". */
	readonly label: string
	readonly out: "passed" | "pastLife" | null
}

/** The option a stored age outside the offered range takes. */
function labelOf(holder: SetupPerson, age: number): string {
	return stopOption(age, formatMonth(stopMonth(holder.born, age)))
}

/** `min..lifeExpectancy-1`, plus a stored age outside it, in age order. Empty when the range holds none. */
export function stopChoices(
	holder: SetupPerson,
	asOf: string,
	stored: number | null,
): readonly StopChoice[] {
	const min = minStopAge(holder.born, asOf)
	const max = holder.lifeExpectancy - 1
	const ages: number[] = []
	for (let age = min; age <= max; age += 1) ages.push(age)
	if (stored !== null && !ages.includes(stored)) ages.push(stored)
	ages.sort((left, right) => left - right)
	return ages.map((age) => {
		if (stored === age && age < min) {
			return { age, label: stopOptionPassed(age), out: "passed" as const }
		}
		if (stored === age && age > max) {
			return { age, label: stopOptionPastLife(age), out: "pastLife" as const }
		}
		return { age, label: labelOf(holder, age), out: null }
	})
}

/** Stored, else fiStopAge in range, else 60 clamped to the range; null when there is no choice at all. */
export function stopDefault(
	choices: readonly StopChoice[],
	stored: number | null,
	fiAge: number | null,
): number | null {
	if (choices.length === 0) return null
	const ages = choices.map((choice) => choice.age)
	if (stored !== null && ages.includes(stored)) return stored
	if (fiAge !== null && ages.includes(fiAge)) return fiAge
	const first = ages[0] ?? 0
	const last = ages[ages.length - 1] ?? first
	return Math.min(Math.max(60, first), last)
}

/** Whether a person owns an earned income: one whose `owner` is their id, or "shared". */
export function earnsFromWork(body: SetupBody, person: string): boolean {
	return body.incomes.some(
		(income) => income.earned && (income.owner === person || income.owner === "shared"),
	)
}
