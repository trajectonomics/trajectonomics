/**
 * Step You's people as the page holds them (design A): the holder, one partner at most, and any dependents, each
 * field changed by id so a Remove never hands another person's answers to their card. Pure.
 */
import type { SetupBody, SetupEdit } from "../../edit/setup-edit"

/** One person of the setup's answers: the holder, at most one partner, and any dependents. */
export type SetupPerson = SetupEdit["people"][number]

/** The gender an adult may state, or none. */
export type SetupGender = "woman" | "man" | undefined

/** A dependent's relation. */
export type SetupRelation = "child" | "parent" | "other"

/** Who owns an income, a cost or an Account. */
export type SetupOwner = SetupEdit["incomes"][number]["owner"]

/** One edit of a person's card: a field the caller leaves out is unchanged, and a stated `gender: undefined` clears it. */
export interface PersonChange {
	readonly name?: string
	readonly gender?: SetupGender
	readonly born?: string
	readonly lifeExpectancy?: number
	readonly relation?: SetupRelation
}

/** The people of a stored save. */
export function peopleOf(body: SetupBody): readonly SetupPerson[] {
	return body.people
}

/** The holder of a list of people, or null when the list has none. */
export function holderOf(people: readonly SetupPerson[]): SetupPerson | null {
	return people.find((person) => person.role === "holder") ?? null
}

/** The partner, or null when there is none. */
export function partnerOf(people: readonly SetupPerson[]): SetupPerson | null {
	return people.find((person) => person.role === "partner") ?? null
}

/** The dependents, in the order they were added. */
export function dependentsOf(people: readonly SetupPerson[]): readonly SetupPerson[] {
	return people.filter((person) => person.role === "dependent")
}

/** Whether the person already states every field the change names, so the change is no write at all. */
export function holdsChange(person: SetupPerson, change: PersonChange): boolean {
	const named =
		(change.name === undefined || change.name === person.name) &&
		(change.born === undefined || change.born === person.born) &&
		(change.lifeExpectancy === undefined || change.lifeExpectancy === person.lifeExpectancy)
	const related =
		change.relation === undefined ||
		(person.role === "dependent" && change.relation === person.relation)
	const gendered =
		!("gender" in change) || change.gender === ("gender" in person ? person.gender : undefined)
	return named && related && gendered
}

/** One person with the change applied, without touching the others. */
export function changePerson(
	people: readonly SetupPerson[],
	id: string,
	change: PersonChange,
): readonly SetupPerson[] {
	return people.map((person) => (person.id === id ? changed(person, change) : person))
}

/** The fields a change states, one by one, so an absent field is left alone and `gender: undefined` clears it. */
function changed(person: SetupPerson, change: PersonChange): SetupPerson {
	const fields = {
		...(change.name === undefined ? {} : { name: change.name }),
		...(change.born === undefined ? {} : { born: change.born }),
		...(change.lifeExpectancy === undefined ? {} : { lifeExpectancy: change.lifeExpectancy }),
	}
	if (person.role === "dependent") {
		return { ...person, ...fields, relation: change.relation ?? person.relation }
	}
	const rest = { ...person }
	delete rest.gender
	const gender = "gender" in change ? change.gender : person.gender
	return { ...rest, ...fields, ...(gender === undefined ? {} : { gender }) }
}

/** The people without the one named; the holder stays, because every plan needs one. */
export function removePerson(people: readonly SetupPerson[], id: string): readonly SetupPerson[] {
	return people.filter((person) => person.id !== id || person.role === "holder")
}

/** A birth year and month as the answers state them. */
export function bornIn(year: number, month: string): string {
	return `${year}-${month}`
}

/** A select's value as a birth year: a form value, not a money string. */
export function yearOfSelect(value: string): number {
	return Number(value)
}

/** A select's value as an age: a form value, not a money string. */
export function ageOfSelect(value: string): number {
	return Number(value)
}
