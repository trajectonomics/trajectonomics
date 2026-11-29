import { describe, expect, test } from "bun:test"
import { monthStrip } from "./month-strip"
import type { CashflowSpan } from "./span"

type Amount = readonly [CashflowSpan["totals"][number]["total"], string]

function span(month: string, amounts: readonly Amount[]): CashflowSpan {
	return {
		key: month,
		year: 2026,
		month,
		from: `${month}-01`,
		to: `${month}-30`,
		partial: false,
		lines: [],
		totals: amounts.map(([total, amount]) => ({ total, amount })),
	}
}

const NORMAL = span("2026-11", [
	["money in", "90000.00"],
	["left over", "24500.00"],
	["unmet", "0.00"],
])
const SHORT = span("2026-11", [
	["money in", "90000.00"],
	["unmet", "1000.00"],
])

describe("a stated month's hover title", () => {
	test("amounts hidden writes no title at all", () => {
		const slots = monthStrip([NORMAL], 2026, 1, "2026-11", "THB", true)
		expect(slots[10]?.title).toBeNull()
	})

	test("money in and left over use the CLI's strings, grouped", () => {
		const slots = monthStrip([NORMAL], 2026, 1, "2026-11", "THB", false)
		expect(slots[10]?.title).toBe("Nov 2026: 90,000.00 THB in, 24,500.00 THB left over")
	})

	test("a short month names its unmet money instead", () => {
		const slots = monthStrip([SHORT], 2026, 1, "2026-11", "THB", false)
		expect(slots[10]?.title).toBe("Nov 2026: 90,000.00 THB in, 1,000.00 THB unmet")
	})

	test("only the shown month is marked", () => {
		const slots = monthStrip(
			[NORMAL, span("2026-12", [["money in", "0.00"]])],
			2026,
			1,
			"2026-12",
			"THB",
			true,
		)
		expect(slots.filter((slot) => slot.marked).map((slot) => slot.month)).toEqual(["2026-12"])
	})
})
