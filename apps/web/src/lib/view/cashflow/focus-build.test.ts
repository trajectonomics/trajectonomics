import { describe, expect, test } from "bun:test"
import type { CashflowTotal } from "./cashflow"
import { buildFocus } from "./focus-build"

function focusFrom(over: {
	readonly moneyIn?: string
	readonly tax?: string
	readonly spending?: string
	readonly saving?: string
	readonly leftOver?: string
	readonly unmet?: string
}) {
	const totals: CashflowTotal[] = [
		{ total: "money in", amount: over.moneyIn ?? "1000.00" },
		{ total: "tax", amount: over.tax ?? "0.00" },
		{ total: "spending", amount: over.spending ?? "0.00" },
		{ total: "saving", amount: over.saving ?? "0.00" },
		{ total: "left over", amount: over.leftOver ?? "0.00" },
	]
	if (over.unmet !== undefined) totals.push({ total: "unmet", amount: over.unmet })
	return buildFocus({ totals }, "2026", "THB", false)
}

describe("buildFocus", () => {
	// "tax" is 19.5px. 65/1000 of a 300px bar is exactly that; 64/1000 is 19.2px.
	test("names a use that fills its width on a phone, including one that fills it exactly", () => {
		const focus = focusFrom({ tax: "65.00", leftOver: "935.00" })
		expect(focus?.segments.map((segment) => segment.label)).toEqual([
			"tax",
			null,
			null,
			"left over",
		])
	})

	test("leaves the name off a use narrower than that name on a phone", () => {
		const focus = focusFrom({ tax: "64.00", leftOver: "936.00" })
		expect(focus?.segments.map((segment) => segment.label)).toEqual([null, null, null, "left over"])
	})

	test.each(["0.00", "-0.00"] as const)("draws the uses when unmet is %s", (unmet) => {
		const focus = focusFrom({ spending: "600.00", leftOver: "400.00", unmet })
		expect(focus?.short).toBe(false)
		expect(focus?.answer).toBe("400.00")
		expect(focus?.shortBar).toBeNull()
		expect(focus?.segments.map((segment) => segment.amount)).toEqual([
			"0.00",
			"600.00",
			"0.00",
			"400.00",
		])
	})

	test("draws no short bar when money in and the unmet amount both place at zero", () => {
		const focus = focusFrom({ moneyIn: "-20.00", unmet: "-10.00", spending: "30.00" })
		expect(focus?.short).toBe(true)
		expect(focus?.answer).toBe("-10.00")
		expect(focus?.segments).toEqual([])
		expect(focus?.shortBar).toBeNull()
	})

	test("gives a negative unmet amount no share of the short bar", () => {
		const focus = focusFrom({ moneyIn: "80.00", unmet: "-20.00" })
		expect(focus?.shortBar).toEqual({ moneyIn: 1, unmet: 0 })
	})

	test("gives a negative use no width", () => {
		const focus = focusFrom({ tax: "-40.00", spending: "40.00" })
		expect(focus?.segments.map((segment) => [segment.amount, segment.share])).toEqual([
			["-40.00", 0],
			["40.00", 1],
			["0.00", 0],
			["0.00", 0],
		])
		expect(focus?.emptyBar).toBe(false)
	})

	test("treats an unmet amount of 0 as no shortfall", () => {
		expect(focusFrom({ unmet: "0" })?.short).toBe(false)
	})

	test("a short year never reports an empty bar", () => {
		const focus = focusFrom({ moneyIn: "80.00", unmet: "20.00" })
		expect(focus?.short).toBe(true)
		expect(focus?.emptyBar).toBe(false)
	})

	test("carries the currency it is given, in the figure and in the label", () => {
		const totals: CashflowTotal[] = [
			{ total: "money in", amount: "1000.00" },
			{ total: "tax", amount: "0.00" },
			{ total: "spending", amount: "0.00" },
			{ total: "saving", amount: "0.00" },
			{ total: "left over", amount: "1000.00" },
		]
		const focus = buildFocus({ totals }, "2026", "USD", false)
		expect(focus?.currency).toBe("USD")
		expect(focus?.label).toContain("USD")
		expect(focus?.label).not.toContain("THB")
	})
})
