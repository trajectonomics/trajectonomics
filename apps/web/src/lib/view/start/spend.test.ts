import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import type { SetupEdit } from "../../edit/setup-edit"
import { setupBody } from "../../edit/setup-fixtures.test-support"
import { setupAnswersOf } from "./answers"
import { dependentLabelOf, SPEND_CATEGORIES, spendAnswersOf } from "./spend"
import { setupFixtures } from "./spend-fixtures.test-support"

describe("the rows step Spending reads back", () => {
	test("fills a category from a stored cost named for it, and keeps the cost's id", () => {
		const body = coupleBody({ costs: [cost("out-3", "Food", "6000", "partner")] })
		const answers = spendAnswersOf(setupAnswersOf(setupFixtures(body)))
		expect(answers.categories.find((row) => row.name === "Food")).toEqual({
			name: "Food",
			id: "out-3",
			amount: "6000",
			frequency: "monthly",
			owner: "partner",
			order: 0,
		})
	})

	test("reads a leftover cost back as a free row, and a cost with an end as a dependent's row", () => {
		const body = coupleBody({
			costs: [
				cost("out-2", "Costs for Mai", "8000", "shared", {
					until: { person: "dep-1", age: 22 },
				}),
				cost("out-4", "Gym", "1500", "me"),
			],
		})
		const answers = spendAnswersOf(setupAnswersOf(setupFixtures(body)))
		expect(answers.free).toEqual([
			{
				id: "out-4",
				label: "Gym",
				amount: "1500",
				frequency: "monthly",
				owner: "me",
				until: null,
				order: 1,
			},
		])
		expect(answers.dependents).toEqual([
			{
				person: "dep-1",
				id: "out-2",
				label: "Costs for Mai",
				amount: "8000",
				frequency: "monthly",
				owner: "shared",
				until: { person: "dep-1", age: 22 },
				order: 0,
			},
		])
	})

	test("reads a second anchored cost back as a free row that keeps its end and frequency", () => {
		const body = coupleBody({
			costs: [
				cost("out-2", "Costs for Mai", "8000", "shared", {
					until: { person: "dep-1", age: 22 },
				}),
				cost("out-3", "Costs for Mai", "2000", "partner", {
					frequency: "annual",
					until: { person: "dep-1", at: "lifeEnd" },
				}),
			],
		})
		const answers = spendAnswersOf(setupAnswersOf(setupFixtures(body)))
		expect(answers.dependents[0]).toMatchObject({
			id: "out-2",
			until: { person: "dep-1", age: 22 },
		})
		expect(answers.free).toEqual([
			{
				id: "out-3",
				label: "Costs for Mai",
				amount: "2000",
				frequency: "annual",
				owner: "partner",
				until: { person: "dep-1", at: "lifeEnd" },
				order: 1,
			},
		])
	})

	test("reads a yearly cost named for a category as a free yearly row", () => {
		const body = coupleBody({
			costs: [
				{ id: "out-3", label: "Food", amount: "72000", frequency: "annual", owner: "partner" },
			],
		})
		const answers = spendAnswersOf(setupAnswersOf(setupFixtures(body)))
		expect(answers.categories.find((row) => row.name === "Food")).toMatchObject({
			id: null,
			amount: "",
		})
		expect(answers.free).toEqual([
			{
				id: "out-3",
				label: "Food",
				amount: "72000",
				frequency: "annual",
				owner: "partner",
				until: null,
				order: 0,
			},
		])
	})

	test("keeps an age the design does not list, so it round-trips", () => {
		const body = coupleBody({
			costs: [
				cost("out-2", "Costs for Mai", "8000", "shared", { until: { person: "dep-1", age: 20 } }),
			],
		})
		expect(spendAnswersOf(setupAnswersOf(setupFixtures(body))).dependents[0]?.until).toEqual({
			person: "dep-1",
			age: 20,
		})
	})

	test("starts every category and free row empty, and every dependent from the design's defaults", () => {
		const body = coupleBody({ costs: [], people: [...coupleBody().people, parent()] })
		const answers = spendAnswersOf(setupAnswersOf(setupFixtures(body)))
		expect(answers.categories.map((row) => row.name)).toEqual([...SPEND_CATEGORIES])
		for (const row of answers.categories)
			expect(row).toMatchObject({ id: null, amount: "", owner: "shared" })
		expect(answers.free).toEqual([])
		expect(answers.dependents[0]).toMatchObject({
			person: "dep-1",
			id: null,
			owner: "shared",
			until: { person: "dep-1", age: 22 },
		})
		expect(answers.dependents[1]).toMatchObject({
			person: "dep-2",
			id: null,
			owner: "me",
			until: { person: "dep-2", at: "lifeEnd" },
		})
	})

	test("gives a single person's rows the holder as their owner", () => {
		const body = setupBody({
			costs: [],
			incomes: [],
			accountOwners: [],
			pot: [],
			tax: null,
			stopAge: null,
		})
		const answers = spendAnswersOf(setupAnswersOf(setupFixtures(body)))
		for (const row of answers.categories) expect(row.owner).toBe("me")
		expect(answers.dependents[0]?.owner).toBe("me")
	})

	test("cuts a new dependent's label to the schema's 80 characters", () => {
		const person = {
			id: "dep-1" as const,
			name: "M".repeat(80),
			role: "dependent" as const,
			relation: "child" as const,
			born: "2021-06",
			lifeExpectancy: 90,
		}
		const label = dependentLabelOf(person)
		expect(label).toHaveLength(80)
		expect(label.startsWith("Costs for M")).toBe(true)
	})
})

/** One cost row at the fields the test names. */
function cost(
	id: string,
	label: string,
	amount: string,
	owner: "me" | "partner" | "shared",
	extra: Record<string, unknown> = {},
): SetupEdit["costs"][number] {
	return {
		id: id as `out-${number}`,
		label,
		amount,
		frequency: "monthly",
		owner,
		...extra,
	} as SetupEdit["costs"][number]
}

/** A parent the household looks after. */
function parent() {
	return {
		id: "dep-2",
		name: "Som",
		role: "dependent" as const,
		relation: "parent" as const,
		born: "1958-02",
		lifeExpectancy: 85,
	}
}
