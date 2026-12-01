import { describe, expect, test } from "bun:test"
import { setupAnswersOf } from "./answers"
import {
	ACCOUNT,
	AS_OF,
	coupleSnapshot,
	HASH,
	HOUSEHOLD_HASH,
} from "./answers-fixtures.test-support"
import { defaultHolder } from "./defaults"
import { emptyLedger } from "./fixtures.test-support"
import { planLedger } from "./route-fixtures.test-support"

const hashes = { contentHash: HASH, householdHash: HOUSEHOLD_HASH }

describe("the whole save-setup read-back", () => {
	test("restates a couple, their costs, their owners, the pot and the stop age", () => {
		expect(setupAnswersOf(coupleSnapshot())).toEqual({
			kind: "save-setup",
			plan: "My plan",
			asOf: AS_OF,
			expect: hashes,
			married: true,
			tax: null,
			people: [
				{
					id: "me",
					name: "Ploy",
					role: "holder",
					born: "2003-06",
					lifeExpectancy: 90,
					gender: "woman",
					work: "teacher",
				},
				{
					id: "dep-1",
					name: "Mai",
					role: "dependent",
					relation: "child",
					born: "2021-06",
					lifeExpectancy: 90,
				},
				{
					id: "partner",
					name: "Ton",
					role: "partner",
					born: "2002-03",
					lifeExpectancy: 85,
					gender: "man",
					work: "tech",
				},
			],
			pot: [
				{ person: "me", amount: "15000" },
				{ person: "partner", amount: "14000" },
			],
			incomes: [
				{
					id: "in-1",
					label: "Salary",
					amount: "30000.00",
					frequency: "monthly",
					earned: true,
					owner: "me",
				},
				{
					id: "in-4",
					label: "Bonus",
					amount: "60000.00",
					frequency: "annual",
					earned: false,
					owner: "partner",
				},
			],
			costs: [
				{
					id: "out-2",
					label: "Costs for Mai",
					amount: "8000.00",
					frequency: "monthly",
					owner: "shared",
					until: { person: "dep-1", age: 22 },
				},
				{
					id: "out-3",
					label: "Food",
					amount: "6000.00",
					frequency: "monthly",
					owner: "partner",
					until: { person: "dep-1", at: "lifeEnd" },
				},
			],
			accountOwners: [{ account: ACCOUNT, person: "partner" }],
			stopAge: 55,
		})
	})

	test("starts an empty ledger from the defaults", () => {
		expect(setupAnswersOf(emptyLedger())).toEqual({
			kind: "save-setup",
			plan: "My plan",
			asOf: AS_OF,
			expect: { contentHash: null, householdHash: null },
			tax: null,
			people: [defaultHolder(AS_OF)],
			pot: [],
			incomes: [],
			costs: [],
			accountOwners: [],
			stopAge: null,
		})
	})

	test("sends a half-made plan's hashes, so the save takes the update path", () => {
		const snapshot = planLedger({ parts: { household: null } })
		const list = snapshot.reads.scenarios
		if (!list.ok) throw new Error("the fixture's ledger is missing")
		list.data.scenarios = list.data.scenarios.map((row) => ({ ...row, main: false }))
		expect(setupAnswersOf(snapshot)).toMatchObject({
			expect: hashes,
			people: [defaultHolder(AS_OF)],
			incomes: [],
			costs: [],
			stopAge: null,
		})
	})
})
