import { ageDate } from "./dates"
import type { Household } from "./model"

/**
 * One person's life's end, as `scenario show` states it (cli ADR-0048 amendment, #1092): the id the
 * household gives them, and the date `ageDate` states, or null when it falls outside 0001-9998.
 */
export type LifeEnd = { person: string; on: string | null }

/** Each person's life end, in household order. A plan with no household states none. */
export function lifeEndsOf(household: Household): LifeEnd[] {
	return household.people.map((entry) => ({
		person: entry.id,
		on: ageDate(entry.born, entry.lifeExpectancy),
	}))
}

/** The household `scenario show` states: the stored document and its life ends, or null when none is set. */
export function shownHousehold(household: Household | null): Record<string, unknown> | null {
	return household === null ? null : { ...household, lifeEnds: lifeEndsOf(household) }
}
