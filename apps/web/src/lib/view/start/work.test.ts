import { describe, expect, test } from "bun:test"
import type { ScenarioDocument } from "../../contract"
import { planLedger, setupHousehold } from "./route-fixtures.test-support"
import { amountProblem, payLabelOf, rowKindOf, typedAmount, workAnswersOf } from "./work"

const FLOWS: ScenarioDocument["flows"] = [
	{
		id: "in-1",
		kind: "income",
		displayLabel: "Salary",
		amount: "30000.00",
		frequency: "monthly",
		start: "2026-12-01",
		earned: true,
	},
	{
		id: "in-2",
		kind: "income",
		displayLabel: "Bonus",
		amount: "50000.00",
		frequency: "annual",
		start: "2026-12-01",
		earned: true,
	},
]

const HOUSEHOLD = {
	...setupHousehold(),
	owners: [
		{ path: "flows.in-1", person: "me" as const },
		{ path: "flows.in-2", person: "shared" as const },
	],
	pot: [{ person: "me", amount: "15000", frequency: "monthly" as const }],
}

describe("the answers step Work reads back", () => {
	test("takes the plan's income rows with their owners, and its pot", () => {
		const snapshot = planLedger({ parts: { household: HOUSEHOLD, flows: FLOWS } })
		expect(workAnswersOf(snapshot)).toEqual({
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
					id: "in-2",
					label: "Bonus",
					amount: "50000.00",
					frequency: "annual",
					earned: true,
					owner: "shared",
				},
			],
			pot: [{ person: "me", amount: "15000" }],
		})
	})

	test("starts from no rows and no pot on a plan that states neither", () => {
		expect(workAnswersOf(planLedger())).toEqual({ incomes: [], pot: [] })
	})
})

describe("the pay label a job gives", () => {
	test("an employee's pay is Salary, a business's or a freelancer's is Earnings", () => {
		for (const job of ["office", "government", "teacher", "health", "tech", "other"] as const)
			expect(payLabelOf(job)).toBe("Salary")
		expect(payLabelOf("business")).toBe("Earnings")
		expect(payLabelOf("freelance")).toBe("Earnings")
	})

	test("a job with no pay row, or no job at all, gives none", () => {
		for (const job of [undefined, "student", "homemaker", "retired"] as const)
			expect(payLabelOf(job)).toBeNull()
	})
})

describe("the kind of row a label names", () => {
	test("Salary and Earnings are the pay row, Bonus is the bonus, anything else is other", () => {
		expect(rowKindOf("Salary")).toBe("pay")
		expect(rowKindOf("Earnings")).toBe("pay")
		expect(rowKindOf("Bonus")).toBe("bonus")
		expect(rowKindOf("Rent from a room")).toBe("other")
	})
})

describe("an income row's amount", () => {
	test("is needed and above zero, with commas allowed between thousands", () => {
		expect(amountProblem("")).toBe("Enter an amount, or remove this row.")
		expect(amountProblem("  ")).toBe("Enter an amount, or remove this row.")
		expect(amountProblem("0")).toBe("Enter an amount, or remove this row.")
		expect(amountProblem("0.00")).toBe("Enter an amount, or remove this row.")
		expect(amountProblem("30,000")).toBeNull()
		expect(amountProblem("1,250.50")).toBeNull()
	})

	test("stores every comma and whitespace character gone", () => {
		expect(typedAmount("25 000")).toBe("25000")
		expect(typedAmount("500 ")).toBe("500")
		expect(typedAmount("1,250.50")).toBe("1250.50")
		expect(typedAmount("25\t000\n")).toBe("25000")
	})
})
