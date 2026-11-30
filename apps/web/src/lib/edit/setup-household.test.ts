import { describe, expect, test } from "bun:test"
import { STOP_WORK_PATH } from "./guided-edit"
import { coupleBody } from "./setup-couple-fixtures.test-support"
import { ACCOUNT, setupBody } from "./setup-fixtures.test-support"
import { setupHousehold, strippedHousehold } from "./setup-household"

describe("the setup household", () => {
	test("writes the people under fixed ids, the name as the label, adults' outfit fields only", () => {
		const household = setupHousehold(coupleBody())
		expect(household.schemaVersion).toBe(3)
		expect(household.people.map((person) => person.id)).toEqual(["me", "dep-1", "partner"])
		expect(household.people[0]).toMatchObject({
			displayLabel: "Ploy",
			role: "holder",
			born: "2003-06",
			lifeExpectancy: 90,
			gender: "woman",
			work: "teacher",
		})
		expect(household.people[1]).toMatchObject({
			displayLabel: "Mai",
			role: "dependent",
			relation: "child",
		})
		expect(household.people[1]).not.toHaveProperty("gender")
		expect(household.people[1]).not.toHaveProperty("work")
	})

	test("writes the stop age and each dependent cost's end as anchors, in the answers' order; a cost with no until has none", () => {
		const household = setupHousehold(setupBody())
		expect(household.anchors).toEqual([
			{ path: STOP_WORK_PATH, person: "me", age: 55 },
			{ path: "flows.out-2.end", person: "dep-1", age: 22 },
			{ path: "flows.out-3.end", person: "dep-1", at: "lifeEnd" },
		])
	})

	test("a stopAge of null writes no stop anchor, and no cost means no anchor at all", () => {
		const household = setupHousehold(setupBody({ stopAge: null, costs: [] }))
		expect(household.anchors).toEqual([])
	})

	test("with no partner it writes no Owners, because the holder owns everything", () => {
		expect(setupHousehold(setupBody()).owners).toEqual([])
	})

	test("with a partner it writes the Owner of every income, cost and Account, in that order", () => {
		const household = setupHousehold(coupleBody())
		expect(household.owners).toEqual([
			{ path: "flows.in-1", person: "me" },
			{ path: "flows.in-4", person: "partner" },
			{ path: "flows.out-2", person: "shared" },
			{ path: "flows.out-3", person: "partner" },
			{ path: `accounts.${ACCOUNT}`, person: "partner" },
		])
	})

	test("writes married and a non-empty pot, and leaves both out when the answers have none", () => {
		const married = setupHousehold(coupleBody())
		expect(married.married).toBe(true)
		expect(married.pot).toEqual([
			{ person: "me", amount: "15000", frequency: "monthly" },
			{ person: "partner", amount: "14000", frequency: "monthly" },
		])
		const single = setupHousehold(setupBody())
		expect(single).not.toHaveProperty("married")
		expect(single).not.toHaveProperty("pot")
	})

	test("the stripped household keeps the people, married and pot, and drops every anchor and owner", () => {
		const full = setupHousehold(coupleBody())
		const stripped = strippedHousehold(coupleBody())
		expect(stripped.people).toEqual(full.people)
		expect(stripped.married).toBe(true)
		expect(stripped.pot).toEqual(full.pot)
		expect(stripped.anchors).toEqual([])
		expect(stripped.owners).toEqual([])
	})

	test("ids stay stable across saves: a rename changes only displayLabel", () => {
		const once = setupHousehold(coupleBody())
		const twice = setupHousehold(coupleBody())
		expect(twice).toEqual(once)
		const renamed = setupHousehold(
			coupleBody({
				people: [{ ...coupleBody().people[0], name: "Ploy S." }, ...coupleBody().people.slice(1)],
			}),
		)
		expect(renamed.people.map((person) => person.id)).toEqual(
			once.people.map((person) => person.id),
		)
		expect(renamed.people[0]?.displayLabel).toBe("Ploy S.")
		expect({
			...renamed,
			people: [{ ...renamed.people[0], displayLabel: "Ploy" }, ...renamed.people.slice(1)],
		}).toEqual(once)
	})
})
