/**
 * The life guess a card edit moves (design A): a gender, a relation or a birth date edits the life expectancy only
 * while that person has not chosen one, and never below their age plus five. Pure.
 */
import { defaultLife } from "./defaults"
import type { PersonChange, SetupPerson } from "./you"

/** The change with the life guess it moves, or null when no person has the id. */
export function changeWithLife(
	seed: readonly SetupPerson[],
	id: string,
	change: PersonChange,
	lifeTouched: boolean,
	asOf: string,
): PersonChange | null {
	const person = seed.find((one) => one.id === id)
	if (person === undefined) return null
	// A life that is not the guess was chosen, on this visit or a saved one, and stays.
	if (lifeTouched || person.lifeExpectancy !== defaultLife({ ...person, role: person.role, asOf }))
		return change
	const lifeExpectancy = defaultLife({ ...person, role: person.role, asOf, ...change })
	return { ...change, lifeExpectancy }
}
