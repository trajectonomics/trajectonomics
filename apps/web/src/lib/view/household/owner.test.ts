import { describe, expect, test } from "bun:test"
import type { HouseholdDocument } from "../../contract"
import { householdWithOwner } from "./owner"

/** A version 3 household with a marriage flag and a pot, which a version 2 write would lose or refuse. */
const V3: HouseholdDocument = {
	schemaVersion: 3,
	married: true,
	people: [
		{ id: "me", role: "holder", born: "1990-06", lifeExpectancy: 90, gender: "woman" },
		{ id: "partner", role: "partner", born: "1992-02", lifeExpectancy: 90, work: "tech" },
	],
	anchors: [],
	owners: [],
	pot: [{ person: "me", amount: "15000.00", frequency: "monthly" }],
}

describe("householdWithOwner", () => {
	test("keeps a version 3 household at version 3 and its new fields", () => {
		const owned = householdWithOwner(V3, "salary", "me")
		expect(owned.schemaVersion).toBe(3)
		expect(owned.married).toBe(true)
		expect(owned.pot).toEqual(V3.pot)
		expect(owned.owners).toEqual([{ path: "flows.salary", person: "me" }])
	})

	test("moves a version 1 household to version 2, the first that states owners", () => {
		const owned = householdWithOwner(
			{ schemaVersion: 1, people: V3.people, anchors: [] },
			"salary",
			"me",
		)
		expect(owned.schemaVersion).toBe(2)
	})
})
