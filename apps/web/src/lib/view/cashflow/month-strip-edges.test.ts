import { describe, expect, test } from "bun:test"
import { monthStrip } from "./month-strip"
import type { CashflowSpan } from "./span"

type Amount = readonly [CashflowSpan["totals"][number]["total"], string]

function span(month: string, amounts: readonly Amount[]): CashflowSpan {
	return {
		key: month,
		year: Number(month.slice(0, 4)),
		month,
		from: `${month}-01`,
		to: `${month}-30`,
		partial: false,
		lines: [],
		totals: amounts.map(([total, amount]) => ({ total, amount })),
	}
}

const REFUND = span("2026-11", [
	["money in", "1000.00"],
	["tax", "-100.00"],
	["spending", "500.00"],
	["left over", "0.00"],
	["unmet", "0.00"],
])

describe("the strip keeps refunds at zero and marks the shown month", () => {
	test("a negative tax total draws no segment below the baseline", () => {
		const slots = monthStrip([REFUND], 2026, 1, "2026-11", "THB", true)
		expect(slots[10]?.segments.find((one) => one.key === "tax")?.height).toBe(0)
		expect(slots[10]?.segments.find((one) => one.key === "spending")?.height).toBe(1)
	})

	test("a shown month the plan does not state is still marked", () => {
		const slots = monthStrip([], 2026, 1, "2026-11", "THB", true)
		expect(slots[10]?.month).toBe("2026-11")
		expect(slots[10]?.stated).toBe(false)
		expect(slots[10]?.marked).toBe(true)
	})
})
