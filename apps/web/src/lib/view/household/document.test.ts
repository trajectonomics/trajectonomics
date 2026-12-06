import { describe, expect, test } from "bun:test"
import type { HouseholdDocument, HouseholdPerson } from "../../contract"
import {
	householdWithAnchor,
	householdWithoutAnchor,
	householdWithoutPerson,
	householdWithPerson,
} from "./document"

const holder: HouseholdPerson = { id: "me", role: "holder", born: "1990-06", lifeExpectancy: 90 }
const base: HouseholdDocument = { schemaVersion: 1, people: [holder], anchors: [] }

/** A version 3 household of two married adults, each with a pot entry. */
const married: HouseholdDocument = {
	schemaVersion: 3,
	married: true,
	people: [
		{ ...holder, gender: "woman", work: "teacher" },
		{
			id: "partner",
			role: "partner",
			born: "1992-02",
			lifeExpectancy: 90,
			gender: "man",
			work: "tech",
		},
	],
	anchors: [],
	owners: [],
	pot: [
		{ person: "me", amount: "15000.00", frequency: "monthly" },
		{ person: "partner", amount: "12000.00", frequency: "monthly" },
	],
}

describe("household documents", () => {
	test("a new household starts with its first person and no anchors", () => {
		expect(householdWithPerson(null, holder)).toEqual(base)
	})

	test("a person is replaced where its id is held, or appended", () => {
		const older = { ...holder, lifeExpectancy: 85 }
		expect(householdWithPerson(base, older).people).toEqual([older])
		const child: HouseholdPerson = {
			id: "mali",
			role: "dependent",
			relation: "child",
			born: "2027-09",
			lifeExpectancy: 90,
		}
		expect(householdWithPerson(base, child).people.map((person) => person.id)).toEqual([
			"me",
			"mali",
		])
	})

	test("removing a person keeps the anchors, so openretire can refuse one that names them", () => {
		const withAnchor = householdWithAnchor(base, {
			path: "flows.salary.end",
			person: "me",
			age: 60,
		})
		expect(householdWithoutPerson(withAnchor, "me")).toEqual({
			schemaVersion: 1,
			people: [],
			anchors: withAnchor.anchors,
		})
	})

	test("removing the married partner drops married and their pot entry", () => {
		const left = householdWithoutPerson(married, "partner")
		expect(left.married).toBeUndefined()
		expect(left.pot).toEqual([{ person: "me", amount: "15000.00", frequency: "monthly" }])
		expect(left.people.map((person) => person.id)).toEqual(["me"])
	})

	test("removing the last pot entry drops the pot list", () => {
		const only = { ...married, pot: [married.pot![0]!] }
		const left = householdWithoutPerson(only, "me")
		expect(left).not.toHaveProperty("pot")
		expect(left.married).toBe(true)
	})

	test("a partner turned dependent drops married and their pot entry", () => {
		const dependent: HouseholdPerson = {
			id: "partner",
			role: "dependent",
			relation: "child",
			born: "1992-02",
			lifeExpectancy: 90,
		}
		const left = householdWithPerson(married, dependent)
		expect(left.married).toBeUndefined()
		expect(left.pot).toEqual([{ person: "me", amount: "15000.00", frequency: "monthly" }])
		expect(left.people.find((person) => person.id === "partner")).toEqual(dependent)
	})

	test("an anchor replaces the one that pins the same path, and removing one keeps the others", () => {
		const first = householdWithAnchor(base, { path: "flows.salary.end", person: "me", age: 60 })
		const second = householdWithAnchor(first, { path: "flows.salary.end", person: "me", age: 65 })
		expect(second.anchors).toEqual([{ path: "flows.salary.end", person: "me", age: 65 }])
		expect(householdWithoutAnchor(second, "flows.salary.end").anchors).toEqual([])
	})
})
