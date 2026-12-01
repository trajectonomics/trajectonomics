import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { reportingRunFixture } from "../cashflow/reporting-fixtures.test-support"
import { planLedger } from "./route-fixtures.test-support"
import type { SpendAnswers } from "./spend"
import { costEndYears, planSpending } from "./spend-plan"
import { spendScene } from "./spend-scene"
import { scenePeople } from "./you-scene"

const AS_OF = "2026-11-30"
const PEOPLE = scenePeople(coupleBody().people, coupleBody().people, AS_OF)

const ANSWERS: SpendAnswers = {
	categories: [
		{
			name: "Home & rent",
			id: "out-1",
			amount: "9000",
			frequency: "monthly",
			owner: "me",
			order: 0,
		},
		{
			name: "Food",
			id: "out-2",
			amount: "8000",
			frequency: "monthly",
			owner: "shared",
			order: 1,
		},
	],
	free: [
		{
			id: "out-3",
			label: "Insurance",
			amount: "12000",
			frequency: "annual",
			owner: "partner",
			until: null,
			order: 2,
		},
	],
	dependents: [
		{
			person: "dep-1",
			id: "out-4",
			label: "Costs for Mai",
			amount: "5000",
			frequency: "monthly",
			owner: "shared",
			until: { person: "dep-1", age: 22 },
			order: 3,
		},
	],
}

/** The 2027 totals with no unmet part and a left over, so the year saves. */
function savedRun(): ReturnType<typeof reportingRunFixture> {
	const run = reportingRunFixture()
	const PATCH: Record<string, string> = { unmet: "0.00", "left over": "4800.00" }
	return {
		...run,
		tables: run.tables.map((table) =>
			table.name !== "cashflowYearTotals"
				? table
				: {
						...table,
						rows: table.rows.map((row) => {
							const amount = PATCH[row.total]
							return row.year === 2027 && amount !== undefined ? { ...row, amount } : row
						}),
					},
		),
	}
}

/** A Snapshot whose "My plan" read carries the Cash flow Reporting years. */
function projected() {
	const base = planLedger()
	return {
		...base,
		reads: {
			...base.reads,
			projections: { "My plan": { argv: [], ok: true as const, data: reportingRunFixture() } },
		},
	}
}

describe("the Spending picture", () => {
	test("draws each cost under its owner, the shared one between them, and the dependent beside their payer", () => {
		const scene = spendScene(PEOPLE, ANSWERS, new Map(), null)
		expect(scene.lines.get("me")).toEqual([{ key: "out-1", text: "Home & rent ฿9,000/mo" }])
		expect(scene.lines.get("partner")).toEqual([{ key: "out-3", text: "Insurance ฿12,000/yr" }])
		expect(scene.lines.get("shared")).toEqual([{ key: "out-2", text: "Food ฿8,000/mo" }])
		expect(scene.dependents).toHaveLength(1)
		expect(scene.dependents[0]).toMatchObject({
			payer: "shared",
			tag: "Costs for Mai ฿5,000/mo · until 22",
		})
		expect(scene.spending).toBeNull()
		expect(scene.balance).toBeNull()
	})

	test("shows the plan's spending and what is short after a save, with the stored end year", () => {
		const plan = planSpending(projected())
		if (plan === null) throw new Error("the fixture states no spending")
		const scene = spendScene(PEOPLE, ANSWERS, new Map([["out-4", 2043]]), plan)
		expect(scene.spending).toBe("Spending in 2027: ฿1,500.00")
		expect(scene.balance).toBe("Short ฿500.00")
		expect(scene.dependents[0]?.tag).toBe("Costs for Mai ฿5,000/mo · until 2043")
	})

	test("labels each group, with Shared between the two adults", () => {
		const scene = spendScene(PEOPLE, ANSWERS, new Map(), null)
		expect(scene.summary).toEqual([
			"Ploy: Home & rent ฿9,000/mo",
			"Shared: Food ฿8,000/mo",
			"Ton: Insurance ฿12,000/yr",
			"Mai: Costs for Mai ฿5,000/mo · until 22",
		])
	})

	test("has no Shared group without a partner", () => {
		const people = coupleBody().people.filter((person) => person.role !== "partner")
		const scene = spendScene(scenePeople(people, people, AS_OF), ANSWERS, new Map(), null)
		expect(scene.summary.some((line) => line.startsWith("Shared:"))).toBe(false)
	})

	test("leaves an empty row off the picture, and a parent's end says for life", () => {
		const scene = spendScene(
			PEOPLE,
			{
				...ANSWERS,
				categories: ANSWERS.categories.map((row) => ({ ...row, amount: "" })),
				free: [],
				dependents: [
					{
						...ANSWERS.dependents[0]!,
						until: { person: "dep-1", at: "lifeEnd" },
					},
				],
			},
			new Map(),
			null,
		)
		expect(scene.lines.get("me")).toEqual([])
		expect(scene.lines.get("partner")).toEqual([])
		expect(scene.dependents[0]?.tag).toBe("Costs for Mai ฿5,000/mo · for life")
	})
})

describe("the plan's own Spending totals", () => {
	test("takes the first full Reporting year, past the one the As-of cuts short", () => {
		expect(planSpending(projected())).toEqual({
			year: 2027,
			spending: "1500.00",
			saved: null,
			short: "500.00",
		})
	})

	test("says Saved when the year is not short", () => {
		const patched = projected()
		const read = patched.reads.projections["My plan"]
		if (read?.ok !== true) throw new Error("the fixture states no projection")
		expect(
			planSpending({
				...patched,
				reads: { ...patched.reads, projections: { "My plan": { ...read, data: savedRun() } } },
			}),
		).toMatchObject({ saved: "4800.00", short: null })
	})

	test("has no totals without the Reporting read", () => {
		expect(planSpending(planLedger())).toBeNull()
	})

	test("reads each stored expense Flow's end year", () => {
		const snapshot = planLedger({
			parts: {
				flows: [
					{
						id: "out-2",
						kind: "expense",
						frequency: "monthly",
						start: "2026-12-01",
						amount: "8000.00",
						end: "2043-06-30",
					},
				],
			},
		})
		expect(costEndYears(snapshot).get("out-2")).toBe(2043)
	})
})
