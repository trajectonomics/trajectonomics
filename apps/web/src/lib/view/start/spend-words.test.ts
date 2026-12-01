import { describe, expect, test } from "bun:test"
import {
	costsFor,
	removeCostName,
	savedAmount,
	shortAmount,
	spendEcho,
	spendingIn,
	turnsAt,
	untilEcho,
	untilYear,
} from "./spend-words"

describe("Step Spending's words", () => {
	test("echoes a cost with the frequency the row states", () => {
		expect(spendEcho("Food", "8000", "monthly")).toBe("Food ৳8,000/mo")
		expect(spendEcho("Insurance", "12000", "annual")).toBe("Insurance ৳12,000/yr")
	})

	test("names a dependent's label, its Until options and its end", () => {
		expect(costsFor("Mai")).toBe("Costs for Mai")
		expect(turnsAt(22)).toBe("they turn 22")
		expect(untilEcho(22)).toBe("until 22")
		expect(untilEcho(null)).toBe("for life")
		expect(untilYear(2043)).toBe("until 2043")
	})

	test("states the plan's spending and what it saved or is short", () => {
		expect(spendingIn(2027, "50700.00")).toBe("Spending in 2027: ৳50,700.00")
		expect(savedAmount("4800.00")).toBe("Saved ৳4,800.00")
		expect(shortAmount("500.00")).toBe("Short ৳500.00")
	})

	test("names a Remove button with the row and its owner", () => {
		expect(removeCostName("Insurance", "Ploy")).toBe("Remove Insurance of Ploy")
		expect(removeCostName("  ", "Shared")).toBe("Remove cost of Shared")
	})
})
