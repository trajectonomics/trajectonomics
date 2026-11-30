import type { Household } from "./scenario/household/model"
import { HOLDER, PARTNER } from "./scenario-household-support"

/** A child dependent, who may state neither gender nor work (cli ADR-0089). */
export const CHILD = {
	id: "kid",
	role: "dependent",
	relation: "child",
	born: "2020-01",
	lifeExpectancy: 90,
} as const

/** The full version 3 household the design states: two adults, a child and the shared pot. */
export const V3: Household = {
	schemaVersion: 3,
	married: true,
	people: [
		{ ...HOLDER, gender: "woman", work: "teacher" },
		{ ...PARTNER, gender: "man", work: "tech" },
		CHILD,
	],
	anchors: [],
	owners: [],
	pot: [{ person: "me", amount: "15000.00", frequency: "monthly" }],
}

/** The same people and owners in version 2: the shape a v3 household adds to, without the v3 keys. */
export const V2: Household = {
	schemaVersion: 2,
	people: [HOLDER, PARTNER, CHILD],
	anchors: [],
	owners: [],
}

/** The version 1 household: the people alone, with no owners. */
export const V1: Household = { schemaVersion: 1, people: [HOLDER, PARTNER], anchors: [] }
