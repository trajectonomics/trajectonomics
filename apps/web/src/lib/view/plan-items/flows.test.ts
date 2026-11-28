import { describe, expect, test } from "bun:test"
import { type ScenarioFlow, scenarioFlow } from "../../contract/scenario-show"
import { itemNames } from "../item-names"
import { planDocument } from "./fixtures.test-support"
import { switchPathsOf } from "./flow-switch"
import { flowCards } from "./flows"

describe("flowCards", () => {
	test("lists the income Flows as cards, each with its amount, growth and whether it is earned", () => {
		const cards = flowCards(planDocument().flows, "income")
		expect(cards.map((card) => card.id)).toEqual(["salary", "pension", "tax-refund"])
		expect(cards[0]).toEqual({
			id: "salary",
			kind: "income",
			tone: "success",
			icon: "briefcase",
			amount: "90000.00",
			frequency: "monthly",
			startLabel: "Starts",
			start: { text: "1 Nov 2026", parts: ["1 Nov 2026"] },
			end: { text: "14 May 2050", parts: ["14 May 2050"] },
			startAnchor: null,
			endAnchor: null,
			growth: "Follows inflation",
			earned: "Earned",
			category: null,
			employer: null,
			employerId: null,
			editable: true,
			compactLine: "a month · until May 2050 · grows with inflation",
			ruleShare: null,
		})
		expect(cards[1]?.earned).toBe("Passive")
		expect(cards[1]?.growth).toBe("0.00% a year")
		expect(cards[1]?.end?.text).toBe("To the horizon")
	})

	test("lists the expenses without an income marker, with a fixed percent a year", () => {
		const cards = flowCards(planDocument().flows, "expense")
		expect(cards).toHaveLength(1)
		expect(cards[0]?.growth).toBe("3.00% a year")
		expect(cards[0]?.earned).toBeNull()
	})

	test("a compact line names a start the household pins, in the household's own words", () => {
		const household = {
			schemaVersion: 1 as const,
			people: [{ id: "me", role: "holder" as const, born: "1990-06", lifeExpectancy: 90 }],
			anchors: [{ path: "flows.salary.start", person: "me", age: 36 }],
		}
		expect(flowCards(planDocument().flows, "income", household)[0]?.compactLine).toBe(
			"a month · from Nov 2026, at you, age 36 · until May 2050 · grows with inflation",
		)
	})

	test("a computed Flow reads computed, and is not editable here", () => {
		const refund = flowCards(planDocument().flows, "income").find(
			(card) => card.id === "tax-refund",
		)
		expect(refund?.amount).toBeNull()
		expect(refund?.growth).toBe("Computed")
		expect(refund?.editable).toBe(false)
	})
})

describe("flowCards of a once Flow", () => {
	test("a once income reads On its date, with no Ends", () => {
		const bonus = scenarioFlow.parse({
			id: "bonus",
			kind: "income",
			frequency: "once",
			start: "2027-03-01",
			amount: "5000.00",
			earned: true,
		})
		const [card] = flowCards([bonus], "income")
		expect(card).toMatchObject({
			startLabel: "On",
			start: { text: "1 Mar 2027" },
			end: null,
			endAnchor: null,
		})
	})

	test("a once expense reads On its date, with no Ends", () => {
		const fee = scenarioFlow.parse({
			id: "fee",
			kind: "expense",
			frequency: "once",
			start: "2027-03-01",
			amount: "1200.00",
		})
		const [card] = flowCards([fee], "expense")
		expect(card).toMatchObject({ startLabel: "On", start: { text: "1 Mar 2027" }, end: null })
	})

	test("a recurring expense still reads Starts and Ends", () => {
		const rent = scenarioFlow.parse({
			id: "rent",
			kind: "expense",
			frequency: "monthly",
			start: "2026-11-01",
			end: "2030-01-01",
			amount: "900.00",
		})
		const [card] = flowCards([rent], "expense")
		expect(card).toMatchObject({
			startLabel: "Starts",
			start: { text: "1 Nov 2026" },
			end: { text: "1 Jan 2030" },
		})
	})
})

describe("flowCards with an employer share", () => {
	test("a salary's card names the employer Flow whose switch follows it", () => {
		const flows = planDocument().flows
		const salary = flows.find((flow) => flow.id === "salary")
		if (salary === undefined) throw new Error("the fixture has a salary")
		const employer = scenarioFlow.parse({
			id: "salary-employer",
			kind: "contribution",
			target: "fund",
			funding: "employer",
			frequency: "monthly",
			start: "2026-11-01",
			derive: {
				measures: [
					{ id: "pay", op: "flow", flow: "salary" },
					{ id: "share", op: "scale", of: "pay", num: 500, den: 10000, rounding: "floor" },
				],
				result: "share",
			},
		})
		const [card] = flowCards([salary], "income", null, [salary, employer])
		expect(card?.employer).not.toBeNull()
		expect(card?.employerId).toBe("salary-employer")
		expect(switchPathsOf(card ?? { id: "salary", employerId: null })).toEqual([
			"flows.salary",
			"flows.salary-employer",
		])
	})

	test("a Flow with no share has only its own path", () => {
		expect(switchPathsOf({ id: "pension", employerId: null })).toEqual(["flows.pension"])
	})
})

describe("flowCards with a Milestone date", () => {
	test("a Flow that starts at a Milestone reads when it fires, not the As-of the form wrote as its start", () => {
		const rule = {
			id: "retirement-spending",
			kind: "expense",
			frequency: "monthly",
			start: "2026-10-31",
			startAt: "retire",
		}
		const [card] = flowCards([rule as ScenarioFlow], "expense")
		expect(card?.start.text).toBe("When retire fires")
		expect(card?.end?.text).toBe("To the horizon")
	})

	test("a Milestone date reads the name the plan states for it, or its id when it states none", () => {
		const rule = {
			id: "retirement-spending",
			kind: "expense",
			frequency: "monthly",
			start: "2026-10-31",
			startAt: "retire",
		} as ScenarioFlow
		const names = itemNames(new Map(), null, {
			currency: "THB",
			accounts: [],
			flows: [],
			milestones: [{ id: "retire", displayLabel: "Retirement" }],
		})
		expect(flowCards([rule], "expense", null, [rule], names)[0]?.start.text).toBe(
			"When Retirement fires",
		)
		expect(flowCards([rule], "expense")[0]?.start.text).toBe("When retire fires")
	})

	test("an expense stopped at a Milestone reads when it fires, not 'To the horizon'", () => {
		const rent = {
			id: "rent",
			kind: "expense",
			frequency: "monthly",
			start: "2026-10-31",
			amount: "900.00",
			endAt: "retire",
		}
		const [card] = flowCards([rent as ScenarioFlow], "expense")
		expect(card?.start.text).toBe("31 Oct 2026")
		expect(card?.end?.text).toBe("When retire fires")
	})
})

describe("flowCards with a household", () => {
	test("labels a pinned date with the person it is pinned to, and leaves the others bare", () => {
		const household = {
			schemaVersion: 1 as const,
			people: [{ id: "me", role: "holder" as const, born: "1990-06", lifeExpectancy: 90 }],
			anchors: [{ path: "flows.salary.end", person: "me", age: 60 }],
		}
		const cards = flowCards(planDocument().flows, "income", household)
		expect(cards[0]).toMatchObject({ startAnchor: null, endAnchor: "at you, age 60" })
		expect(cards[1]).toMatchObject({ startAnchor: null, endAnchor: null })
	})
})
