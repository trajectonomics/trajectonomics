import { describe, expect, test } from "bun:test"
import type { AllowanceRow, ProjectionAllowances } from "../../contract"
import { GOLDEN_ALLOWANCES } from "../allowances/fixtures.test-support"
import { NO_PEOPLE, personNames } from "../item-names"
import { fundSteps } from "./step-funds"
import { stepTitle } from "./steps"

function stated<T>(value: T | undefined): T {
	if (value === undefined) throw new Error("the golden has a first year and row")
	return value
}

const FIRST = stated(GOLDEN_ALLOWANCES.taxYears[0])
const ROW = stated(GOLDEN_ALLOWANCES.allowances[0])

const PEOPLE = personNames({
	schemaVersion: 2,
	people: [
		{ id: "me", role: "holder", born: "1990-06", lifeExpectancy: 90 },
		{ id: "partner", role: "partner", born: "1992-02", lifeExpectancy: 88 },
	],
	anchors: [],
	owners: [],
})

function data(rows: readonly AllowanceRow[]): ProjectionAllowances {
	return { ...GOLDEN_ALLOWANCES, taxYears: [FIRST], allowances: [...rows] }
}

describe("fund steps: a joint year", () => {
	test("names each row's own person, with the recorded claims holder", () => {
		const result = fundSteps(
			data([
				{ ...ROW, label: "allowance.retirement.rmf@me" },
				{ ...ROW, label: "allowance.retirement.rmf@partner" },
			]),
			null,
			FIRST.from,
			PEOPLE,
			"me",
		)
		expect(result.steps.map((step) => step.person)).toEqual(["You", "Your partner"])
		expect(result.steps.map((step) => step.key)).toEqual([
			"fund:allowance.retirement.rmf@me",
			"fund:allowance.retirement.rmf@partner",
		])
	})

	test("one Filer's rows name no person", () => {
		const result = fundSteps(
			data([{ ...ROW, label: "allowance.retirement.rmf@me" }]),
			null,
			FIRST.from,
			PEOPLE,
			null,
		)
		expect(result.steps[0]?.person).toBeNull()
		expect(NO_PEOPLE.size).toBe(0)
	})

	test("gives each person's step its own title, so two Skip buttons never share a name", () => {
		const rows = [
			{ ...ROW, label: "allowance.retirement.rmf@me" },
			{ ...ROW, label: "allowance.retirement.rmf@partner" },
		]
		const titles = fundSteps(data(rows), null, FIRST.from, PEOPLE, "me").steps.map((step) =>
			stepTitle(step),
		)
		expect(new Set(titles).size).toBe(2)
		expect(titles[0]).toEndWith("(You)")
	})
})

describe("fund steps: a separate Return", () => {
	test("reads only its own filer's rows", () => {
		const both = {
			...GOLDEN_ALLOWANCES,
			taxYears: [{ ...FIRST, filer: "me" }],
			allowances: [
				{ ...ROW, label: "allowance.retirement.rmf@me" },
				{ ...ROW, label: "allowance.retirement.rmf@partner" },
			],
		}
		const result = fundSteps(both, "me", FIRST.from, PEOPLE, "me")
		expect(result.steps.map((step) => step.key)).toEqual(["fund:allowance.retirement.rmf@me"])
	})
})
