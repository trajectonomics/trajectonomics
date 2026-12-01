/**
 * The defaults step You starts from (design A): the first-jobber birth year, June, and the life expectancy a
 * gender or a relation suggests. They are form filling, never a figure `traj` computed, and a stored answer
 * always wins. Pure: the As-of in, the choices out.
 */
import type { SetupEdit } from "../../edit/setup-edit"
import { birthYearLabel } from "./words"

/** The age a first jobber is assumed to be: a Thai bachelor's degree ends at about 22, and the first job at 23. */
export const FIRST_JOB_AGE = 23

/** The birth month the form starts on: it caps a wrong guess at six months. */
export const DEFAULT_MONTH = "06"

/** The six answers the life-expectancy select offers. */
export const LIFE_OPTIONS = [75, 80, 85, 90, 95, 100] as const

/** The twelve months, January first. */
export const MONTHS: readonly { value: string; label: string }[] = [
	{ value: "01", label: "January" },
	{ value: "02", label: "February" },
	{ value: "03", label: "March" },
	{ value: "04", label: "April" },
	{ value: "05", label: "May" },
	{ value: "06", label: "June" },
	{ value: "07", label: "July" },
	{ value: "08", label: "August" },
	{ value: "09", label: "September" },
	{ value: "10", label: "October" },
	{ value: "11", label: "November" },
	{ value: "12", label: "December" },
]

/** One option of the birth-year select: the year, and the age it turns in the As-of's year. */
export interface BirthYearChoice {
	readonly value: number
	readonly label: string
}

/** The year the As-of falls in. */
export function asOfYear(asOf: string): number {
	return Number(asOf.slice(0, 4))
}

/** The birth year a first jobber starts on: the As-of's year less 23. */
export function firstJobYear(asOf: string): number {
	return asOfYear(asOf) - FIRST_JOB_AGE
}

/** The birth month a person starts on: June. */
export function defaultBorn(asOf: string): string {
	return `${firstJobYear(asOf)}-${DEFAULT_MONTH}`
}

/** The birth year of a person, as a select states it. */
export function birthYearOf(born: string): number {
	return Number(born.slice(0, 4))
}

/** The birth month of a person, as a select states it. */
export function birthMonthOf(born: string): string {
	return born.slice(5, 7)
}

/** One birth year, labelled "YYYY · turns N this year" as the design's select reads. */
export function birthYearChoice(year: number, asOf: string): BirthYearChoice {
	return { value: year, label: birthYearLabel(year, asOfYear(asOf) - year) }
}

/** The birth years the select offers, oldest first, with a stored year the range lacks added in its place. */
export function birthYearChoices(
	asOf: string,
	selected: number,
	years = 100,
): readonly BirthYearChoice[] {
	const thisYear = asOfYear(asOf)
	const values = Array.from({ length: years + 1 }, (_, index) => thisYear - years + index)
	if (!values.includes(selected)) values.push(selected)
	return values.sort((a, b) => a - b).map((year) => birthYearChoice(year, asOf))
}

/** A person the life-expectancy default reads: a dependent's relation, or an adult's gender, and their born date. */
export interface LifeSubject {
	readonly role: "holder" | "partner" | "dependent"
	readonly gender?: "woman" | "man" | undefined
	readonly relation?: "child" | "parent" | "other" | undefined
	readonly born?: string | undefined
	readonly asOf?: string | undefined
}

/** The life expectancy a person starts on: woman 90, man 85, not said 90; child 90, parent and other 85. */
export function defaultLife(person: LifeSubject): number {
	const base =
		person.role === "dependent"
			? person.relation === "child"
				? 90
				: 85
			: person.gender === "man"
				? 85
				: 90
	if (person.born === undefined || person.asOf === undefined) return base
	const age = asOfYear(person.asOf) - birthYearOf(person.born)
	const oldest = LIFE_OPTIONS[LIFE_OPTIONS.length - 1] ?? 100
	return Math.max(base, Math.min(oldest, age + 5))
}

/** The life choices, with a stored age the six lack added in its place. */
export function lifeChoices(selected: number): readonly number[] {
	return (LIFE_OPTIONS as readonly number[]).includes(selected)
		? LIFE_OPTIONS
		: [...LIFE_OPTIONS, selected].sort((a, b) => a - b)
}

/** The one person a fresh setup answers with: the holder, at the first-jobber defaults and no name. */
export function defaultHolder(asOf: string): SetupEdit["people"][number] {
	const born = defaultBorn(asOf)
	return {
		id: "me",
		name: "",
		role: "holder",
		born,
		lifeExpectancy: defaultLife({ role: "holder", born, asOf }),
	}
}
