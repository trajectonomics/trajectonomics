/**
 * Adding the people step You asks about (design A): the one partner, with the holder's birth year, and a dependent
 * whose defaults follow the relation chosen. Pure: the current people and the As-of in, the new list out.
 */
import { asOfYear, birthYearOf, DEFAULT_MONTH, defaultLife, firstJobYear } from "./defaults"
import { holderOf, partnerOf, type SetupPerson } from "./you"

/** The next dependent id, which is never reused. */
function nextDependentId(people: readonly SetupPerson[]): `dep-${number}` {
	let highest = 0
	for (const person of people) {
		const found = /^dep-(\d+)$/.exec(person.id)
		if (found !== null) highest = Math.max(highest, Number(found[1]))
	}
	return `dep-${highest + 1}`
}

/** The holder's birth year, or the first-jobber year when the list holds no holder. */
function holderYear(people: readonly SetupPerson[], asOf: string): number {
	const holder = holderOf(people)
	return holder === null ? firstJobYear(asOf) : birthYearOf(holder.born)
}

/** The people with a partner added: the same birth year as the holder, at the partner's defaults. */
export function addPartner(people: readonly SetupPerson[], asOf: string): readonly SetupPerson[] {
	if (partnerOf(people) !== null) return people
	const born = `${holderYear(people, asOf)}-${DEFAULT_MONTH}`
	return [
		...people,
		{
			id: "partner",
			name: "",
			role: "partner",
			born,
			lifeExpectancy: defaultLife({ role: "partner" }),
		},
	]
}

/** The people with a dependent added: a child is five, a parent or someone else is thirty years older than the holder. */
export function addDependent(
	people: readonly SetupPerson[],
	relation: "child" | "parent" | "other",
	asOf: string,
): readonly SetupPerson[] {
	const year = relation === "child" ? asOfYear(asOf) - 5 : holderYear(people, asOf) - 30
	return [
		...people,
		{
			id: nextDependentId(people),
			name: "",
			role: "dependent",
			relation,
			born: `${year}-${DEFAULT_MONTH}`,
			lifeExpectancy: defaultLife({ role: "dependent", relation }),
		},
	]
}
