import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { setupEditSchema } from "../../edit/setup-edit"
import { taxedCoupleBody } from "../../edit/setup-tax-fixtures.test-support"
import {
	ageOfSelect,
	bornIn,
	changePerson,
	holderOf,
	partnerOf,
	removePerson,
	yearOfSelect,
} from "./you"
import { addDependent, addPartner } from "./you-add"
import { bodyWithPeople } from "./you-body"

const AS_OF = "2026-11-30"
const people = coupleBody().people
const HOLDER = people[0]!

describe("changing one person", () => {
	test("changes only the person named", () => {
		const next = changePerson(people, "partner", { name: "Ton (renamed)" })
		expect(next[0]).toEqual(people[0])
		expect(next[2]).toEqual({ ...people[2]!, name: "Ton (renamed)" })
	})

	test("clears a gender when the third chip is chosen", () => {
		const next = changePerson(people, "me", { gender: undefined })
		expect(next[0]).not.toHaveProperty("gender")
	})

	test("keeps the holder and moves nobody else's answers", () => {
		const next = removePerson(people, "me")
		expect(holderOf(next)).not.toBeNull()
		expect(next).toHaveLength(people.length)
	})
})

describe("adding people", () => {
	test("adds one partner with the holder's birth year, and no second", () => {
		const once = addPartner(
			people.filter((person) => person.role !== "partner"),
			AS_OF,
		)
		expect(partnerOf(once)?.born).toBe(bornIn(2003, "06"))
		expect(addPartner(once, AS_OF)).toBe(once)
	})

	test("adds a child at five, and a parent or someone else at the holder's year less 30", () => {
		const base = people.filter((person) => person.role !== "dependent")
		const child = addDependent(base, "child", AS_OF)
		expect(child.at(-1)).toMatchObject({ born: "2021-06", lifeExpectancy: 90, relation: "child" })
		const parent = addDependent(base, "parent", AS_OF)
		expect(parent.at(-1)).toMatchObject({ born: "1973-06", lifeExpectancy: 85, relation: "parent" })
		const other = addDependent(base, "other", AS_OF)
		expect(other.at(-1)).toMatchObject({ born: "1973-06", lifeExpectancy: 85, relation: "other" })
	})

	test("gives each dependent its own id", () => {
		const base = people.filter((person) => person.role !== "dependent")
		const once = addDependent(base, "child", AS_OF)
		const twice = addDependent(once, "child", AS_OF)
		expect(once.at(-1)?.id).toBe("dep-1")
		expect(twice.at(-1)?.id).toBe("dep-2")
	})

	test("never reissues the id of a dependent the answers still store", () => {
		const stored = coupleBody()
		const removed = removePerson(stored.people, "dep-1")
		const added = addDependent(
			removed,
			"parent",
			AS_OF,
			stored.people.map((person) => person.id),
		)
		expect(added.at(-1)?.id).toBe("dep-2")
		const next = bodyWithPeople(stored, added)
		expect(next.people.map((person) => person.id)).toEqual(["me", "partner", "dep-2"])
		expect(next.costs).toEqual([])
	})
})

describe("the body a save sends", () => {
	test("takes the people it is given, and leaves the other answers as they were", () => {
		const body = coupleBody()
		const next = bodyWithPeople(body, [HOLDER])
		expect(next.people).toEqual([HOLDER])
		expect(next.incomes.map((income) => income.owner)).toEqual(["me", "me"])
		expect(next.costs).toEqual([])
		expect(next.married).toBeUndefined()
		expect(next.pot).toEqual([{ person: "me", amount: "15000" }])
	})

	test("removing the partner hands their Owners to the holder and drops the marriage and pot", () => {
		const body = coupleBody({ accountOwners: [] })
		const next = bodyWithPeople(body, [HOLDER, body.people[1]!])
		expect(next.incomes.map((income) => income.owner)).toEqual(["me", "me"])
		expect(next.costs.map((cost) => cost.owner)).toEqual(["me", "me"])
		expect(next.married).toBeUndefined()
		expect(next.pot).toEqual([{ person: "me", amount: "15000" }])
	})

	test("removing a dependent drops the costs that end at them", () => {
		const body = coupleBody({ accountOwners: [] })
		const next = bodyWithPeople(body, [HOLDER, body.people[2]!])
		expect(next.costs).toEqual([])
	})

	test("drops a taxed plan's Returns that name a person who is gone", () => {
		const body = taxedCoupleBody()
		const next = bodyWithPeople(body, removePerson(body.people, "partner"))
		expect(setupEditSchema.safeParse(next).success).toBe(true)
		expect(next.tax?.filing).toBe("separate")
		expect(next.tax?.returns.map((entry) => entry.person)).toEqual(["me"])
	})

	test("leaves a married sole-earner household a body the schema takes after the partner goes", () => {
		const body = taxedCoupleBody({
			incomes: [coupleBody().incomes[1]!],
			tax: {
				filing: "joint",
				labels: [{ flow: "in-4", label: "income.section40_1" }],
				returns: [{ person: "partner", claims: { socialSecurity: "10500" } }],
			},
		})
		const next = bodyWithPeople(body, removePerson(body.people, "partner"))
		expect(setupEditSchema.safeParse(next).success).toBe(true)
		expect(next.tax?.returns).toEqual([])
	})

	test("keeps a step You save's people without a job, which step Work asks", () => {
		const noWork = { ...HOLDER, work: undefined }
		const body = coupleBody({ people: [noWork, ...coupleBody().people.slice(1)] })
		const next = bodyWithPeople(body, body.people)
		expect(JSON.stringify(next.people.slice(0, 2))).not.toContain('"work"')
	})
})

describe("a select's value", () => {
	test("becomes a birth year and an age", () => {
		expect(yearOfSelect("2003")).toBe(2003)
		expect(ageOfSelect("85")).toBe(85)
	})
})
