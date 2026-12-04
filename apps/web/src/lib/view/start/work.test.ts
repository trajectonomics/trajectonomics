import { describe, expect, test } from "bun:test"
import { amountProblem, payLabelOf, plainAmount, rowKindOf, typedAmount } from "./work"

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
		expect(amountProblem("9000")).toBeNull()
		expect(amountProblem("9,000.50")).toBeNull()
	})

	test("refuses a decimal comma instead of dropping it", () => {
		expect(amountProblem("9000,50")).toBe("Enter an amount, or remove this row.")
		expect(amountProblem("1,2,3")).toBe("Enter an amount, or remove this row.")
		expect(plainAmount("9000,50")).toBe("9000,50")
		expect(plainAmount("1,2,3")).toBe("1,2,3")
		expect(typedAmount("9000,50")).toBe("9000,50")
	})

	test("keeps a thousands separator and a plain amount as the decimal the CLI reads", () => {
		expect(typedAmount("9,000.50")).toBe("9000.50")
		expect(plainAmount("9,000.50")).toBe("9000.50")
		expect(typedAmount("9000")).toBe("9000")
		expect(plainAmount("9000")).toBe("9000")
	})

	test("drops whitespace and a thousands separator", () => {
		expect(typedAmount("25 000")).toBe("25000")
		expect(typedAmount("500 ")).toBe("500")
		expect(typedAmount("1,250.50")).toBe("1250.50")
		expect(typedAmount("25\t000\n")).toBe("25000")
	})
})
