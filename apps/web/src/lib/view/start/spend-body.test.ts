import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { setupBody } from "../../edit/setup-fixtures.test-support"
import { setupAnswersOf } from "./answers"
import { type SpendAnswers, spendAnswersOf } from "./spend"
import { bodyWithCosts } from "./spend-body"
import { setupFixtures } from "./spend-fixtures.test-support"

/** A taxed couple with one category, one free row and one dependent's cost, each reading back cleanly. */
function stored() {
	const body = coupleBody({
		costs: [
			{
				id: "out-2",
				label: "Costs for Mai",
				amount: "8000",
				frequency: "monthly",
				owner: "shared",
				until: { person: "dep-1", age: 22 },
			},
			{ id: "out-3", label: "Food", amount: "6000", frequency: "monthly", owner: "partner" },
			{ id: "out-5", label: "Home & rent", amount: "9000", frequency: "monthly", owner: "me" },
			{ id: "out-6", label: "Gym", amount: "1500", frequency: "monthly", owner: "me" },
		],
	})
	return setupFixtures(body, { taxed: true })
}

function answersOf(snapshot: ReturnType<typeof stored>): SpendAnswers {
	return spendAnswersOf(setupAnswersOf(snapshot))
}

describe("the body a step Spending save sends", () => {
	test("an unchanged save is the stored body exactly, tax included", () => {
		const snapshot = stored()
		const storedBody = setupAnswersOf(snapshot)
		expect(storedBody.tax).not.toBeNull()
		const next = bodyWithCosts(storedBody, answersOf(snapshot))
		expect(next).toEqual(storedBody)
		expect(next.tax).toEqual(storedBody.tax)
	})

	test("an empty category sends nothing", () => {
		const snapshot = stored()
		const answers = answersOf(snapshot)
		const empty = {
			...answers,
			categories: answers.categories.map((row) =>
				row.name === "Food" ? { ...row, amount: "" } : row,
			),
		}
		const next = bodyWithCosts(setupAnswersOf(snapshot), empty)
		expect(next.costs.some((cost) => cost.label === "Food")).toBe(false)
	})

	test("keeps a category's stored id, and a new one takes the next out-N", () => {
		const snapshot = stored()
		const answers = answersOf(snapshot)
		const next = bodyWithCosts(setupAnswersOf(snapshot), {
			...answers,
			categories: answers.categories.map((row) =>
				row.name === "Fun & shopping" ? { ...row, id: null, amount: "2000" } : row,
			),
		})
		const food = next.costs.find((cost) => cost.label === "Food")
		const fun = next.costs.find((cost) => cost.label === "Fun & shopping")
		expect(food?.id).toBe("out-3")
		expect(fun?.id).toBe("out-7")
	})

	test("keeps the stored document's order, so a re-save does not reorder its Flows", () => {
		const snapshot = stored()
		const next = bodyWithCosts(setupAnswersOf(snapshot), answersOf(snapshot))
		expect(next.costs.map((cost) => cost.id)).toEqual(["out-2", "out-3", "out-5", "out-6"])
	})

	test("sends a second anchored cost back unchanged, keeping its end and frequency", () => {
		const body = coupleBody({
			costs: [
				{
					id: "out-2",
					label: "Costs for Mai",
					amount: "8000",
					frequency: "monthly",
					owner: "shared",
					until: { person: "dep-1", age: 22 },
				},
				{
					id: "out-3",
					label: "Costs for Mai",
					amount: "2000",
					frequency: "annual",
					owner: "partner",
					until: { person: "dep-1", at: "lifeEnd" },
				},
			],
		})
		const snapshot = setupFixtures(body)
		const stored = setupAnswersOf(snapshot)
		const next = bodyWithCosts(stored, spendAnswersOf(setupAnswersOf(snapshot)))
		expect(next.costs).toEqual(stored.costs)
	})

	test("sends a stored yearly category cost back unchanged, as a free row", () => {
		const body = coupleBody({
			costs: [
				{ id: "out-3", label: "Food", amount: "72000", frequency: "annual", owner: "partner" },
			],
		})
		const snapshot = setupFixtures(body)
		const stored = setupAnswersOf(snapshot)
		const next = bodyWithCosts(stored, spendAnswersOf(setupAnswersOf(snapshot)))
		expect(next.costs).toEqual(stored.costs)
	})

	test("keeps a dependent cost's stored yearly frequency, end and owner", () => {
		const body = coupleBody({
			costs: [
				{
					id: "out-2",
					label: "Costs for Mai",
					amount: "96000",
					frequency: "annual",
					owner: "shared",
					until: { person: "dep-1", age: 22 },
				},
			],
		})
		const snapshot = setupFixtures(body)
		const stored = setupAnswersOf(snapshot)
		expect(bodyWithCosts(stored, spendAnswersOf(setupAnswersOf(snapshot)))).toEqual(stored)
	})

	test("gives a couple's shared rows the holder once the partner is gone", () => {
		const couple = setupFixtures(coupleBody())
		const single = setupAnswersOf(
			setupFixtures(
				setupBody({
					costs: [],
					incomes: [],
					accountOwners: [],
					pot: [],
					tax: null,
					stopAge: null,
				}),
			),
		)
		const next = bodyWithCosts(single, spendAnswersOf(setupAnswersOf(couple)))
		expect(next.costs.length).toBeGreaterThan(0)
		expect(next.costs.every((cost) => cost.owner === "me")).toBe(true)
	})

	test("sends the age a dependent's row chose, not the stored one", () => {
		const body = coupleBody({
			costs: [
				{
					id: "out-2",
					label: "Costs for Mai",
					amount: "8000",
					frequency: "monthly",
					owner: "shared",
					until: { person: "dep-1", age: 22 },
				},
			],
		})
		const snapshot = setupFixtures(body)
		const answers = spendAnswersOf(setupAnswersOf(snapshot))
		const chosen: SpendAnswers = {
			...answers,
			dependents: answers.dependents.map((row) => ({
				...row,
				until: { person: "dep-1", age: 25 },
			})),
		}
		const next = bodyWithCosts(setupAnswersOf(snapshot), chosen)
		expect(next.costs.find((cost) => cost.id === "out-2")?.until).toEqual({
			person: "dep-1",
			age: 25,
		})
	})

	test("sends 9,000.50 as 9000.50 and keeps a decimal comma", () => {
		const snapshot = stored()
		const answers = answersOf(snapshot)
		const food = (amount: string) =>
			bodyWithCosts(setupAnswersOf(snapshot), {
				...answers,
				categories: answers.categories.map((row) =>
					row.name === "Food" ? { ...row, amount } : row,
				),
			}).costs.find((cost) => cost.label === "Food")?.amount
		expect(food("9,000.50")).toBe("9000.50")
		expect(food("9000")).toBe("9000")
		expect(food("9000,50")).toBe("9000,50")
		expect(food("1,2,3")).toBe("1,2,3")
	})

	test("leaves the incomes, people, pot and stop age exactly as they were", () => {
		const snapshot = stored()
		const before = setupAnswersOf(snapshot)
		const next = bodyWithCosts(before, answersOf(snapshot))
		expect(next.incomes).toEqual(before.incomes)
		expect(next.people).toEqual(before.people)
		expect(next.pot).toEqual(before.pot)
		expect(next.stopAge).toBe(before.stopAge)
	})
})
