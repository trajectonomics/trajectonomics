import { describe, expect, test } from "bun:test"
import type { LoanCard } from "../plan-items/loans"
import { readOnlyLoanMarks } from "./read-only-loans"

const DRAW: LoanCard = {
	id: "bike-draw",
	title: "Withdrawal",
	amountLabel: "Amount per occurrence",
	amount: "20000",
	frequency: "once",
	frequencyLabel: "once",
	rows: [],
}

describe("readOnlyLoanMarks", () => {
	test("strikes the baseline amount through when one stated amount becomes another", () => {
		expect(readOnlyLoanMarks(DRAW, { ...DRAW, amount: "25000" }, false)).toEqual({
			off: false,
			was: { amount: "20000" },
		})
	})

	test("a computed baseline that the what-if states has no money to strike, so the row says it changed", () => {
		const marks = readOnlyLoanMarks({ ...DRAW, amount: null }, DRAW, false)
		expect(marks.was.amount).toBeUndefined()
		expect(marks.was.frequency).toBe("once")
	})

	test("a stated amount the what-if computes says it changed, with no amount struck", () => {
		const marks = readOnlyLoanMarks(DRAW, { ...DRAW, amount: null }, false)
		expect(marks.was.amount).toBeUndefined()
		expect(marks.was.frequency).toBe("once")
	})

	test("an unchanged row has no mark, and a removed one is only off", () => {
		expect(readOnlyLoanMarks(DRAW, DRAW, false)).toEqual({ off: false, was: {} })
		expect(readOnlyLoanMarks(DRAW, undefined, true)).toEqual({ off: true, was: {} })
	})
})
