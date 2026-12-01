import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { scenePeople, sceneSummary } from "./you-scene"

const AS_OF = "2026-11-30"
const PEOPLE = coupleBody().people

describe("the people picture", () => {
	test("stands the holder, then the partner, then the dependents", () => {
		expect(scenePeople(PEOPLE, AS_OF).map((person) => person.id)).toEqual([
			"me",
			"partner",
			"dep-1",
		])
	})

	test("echoes the age a birth year turns this year while the person types", () => {
		const [holder] = scenePeople(PEOPLE, AS_OF)
		expect(holder?.age).toBe("turns 23 this year")
	})

	test("takes the plan's own age once a projection states one", () => {
		const ages = new Map([
			["me", 23],
			["partner", 24],
		])
		const [holder] = scenePeople(PEOPLE, AS_OF, ages)
		expect(holder?.age).toBe("23")
		expect(scenePeople(PEOPLE, AS_OF, ages)[1]?.age).toBe("24")
		expect(scenePeople(PEOPLE, AS_OF, ages)[2]?.age).toBe("turns 5 this year")
	})

	test("states every name and age for a screen reader", () => {
		expect(sceneSummary(scenePeople(PEOPLE, AS_OF))).toEqual([
			"Ploy, turns 23 this year",
			"Ton, turns 24 this year",
			"Mai, turns 5 this year",
		])
	})
})
