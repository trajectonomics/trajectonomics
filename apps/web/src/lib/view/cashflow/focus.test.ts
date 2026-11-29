import { describe, expect, test } from "bun:test"
import { reportingRunFixture } from "./fixtures.test-support"
import { spanFocusView } from "./focus"
import { type CashflowSpan, yearSpans } from "./span"

const SPANS = yearSpans(reportingRunFixture())

function spanOf(key: string): CashflowSpan {
	const span = SPANS.find((one) => one.key === key)
	if (span === undefined) throw new Error(`the fixture has span ${key}`)
	return span
}

describe("spanFocusView", () => {
	test("writes what is left over on the bar, with every use beside it", () => {
		const focus = spanFocusView(spanOf("2026"), "2026", "THB", false)
		expect(focus?.label).toBe(
			"Where does your money go in 2026? 4.8k THB left over. From 124k THB coming in.",
		)
		expect(focus?.answer).toBe("4800.00")
		expect(focus?.short).toBe(false)
		expect(focus?.shortBar).toBeNull()
		expect(focus?.emptyBar).toBe(false)
		expect(focus?.segments.map((segment) => [segment.name, segment.accent])).toEqual([
			["tax", false],
			["spending", false],
			["saving", false],
			["left over", true],
		])
		expect(focus?.segments.map((segment) => segment.share)).toEqual([
			4200 / 124500,
			50700 / 124500,
			64800 / 124500,
			4800 / 124500,
		])
		expect(focus?.segments.at(-1)?.label).toBeNull()
		expect(focus?.segments[0]?.label).toBeNull()
	})

	test("writes the unmet amount as short, and draws money in against it", () => {
		const focus = spanFocusView(spanOf("2027"), "2027", "THB", false)
		expect(focus?.label).toBe(
			"Where does your money go in 2027? 500.00 THB short. From 1k THB coming in.",
		)
		expect(focus?.answer).toBe("500.00")
		expect(focus?.short).toBe(true)
		expect(focus?.segments).toEqual([])
		expect(focus?.shortBar).toEqual({ moneyIn: 1000 / 1500, unmet: 500 / 1500 })
		expect(focus?.emptyBar).toBe(false)
	})

	test("draws a thin baseline when every use of the span is zero", () => {
		const span = spanOf("2026")
		const zero = span.totals.map((total) => ({ ...total, amount: "0.00" }))
		const focus = spanFocusView({ ...span, totals: zero }, "2026", "THB", false)
		expect(focus?.answer).toBe("0.00")
		expect(focus?.short).toBe(false)
		expect(focus?.segments.map((segment) => segment.share)).toEqual([0, 0, 0, 0])
		expect(focus?.emptyBar).toBe(true)
	})

	test("draws a zero left over as an answer with no accent width, never as a missing bar", () => {
		const span = spanOf("2026")
		const totals = span.totals.map((total) =>
			total.total === "left over" ? { ...total, amount: "0.00" } : total,
		)
		const focus = spanFocusView({ ...span, totals }, "2026", "THB", false)
		expect(focus?.answer).toBe("0.00")
		expect(focus?.segments.at(-1)?.share).toBe(0)
		expect(focus?.emptyBar).toBe(false)
	})

	test("has no focus point when the span states no money in or no use total to draw", () => {
		const span = spanOf("2026")
		expect(
			spanFocusView(
				{ ...span, totals: span.totals.filter((total) => total.total !== "money in") },
				"2026",
				"THB",
				false,
			),
		).toBeNull()
		expect(
			spanFocusView(
				{ ...span, totals: span.totals.filter((total) => total.total !== "spending") },
				"2026",
				"THB",
				false,
			),
		).toBeNull()
	})

	test("treats a missing unmet total as no shortfall, without inventing an amount", () => {
		const span = spanOf("2026")
		const focus = spanFocusView(
			{ ...span, totals: span.totals.filter((total) => total.total !== "unmet") },
			"2026",
			"THB",
			false,
		)
		expect(focus?.short).toBe(false)
		expect(focus?.answer).toBe("4800.00")
		expect(focus?.shortBar).toBeNull()
	})

	test("says the amount is hidden with Hide amounts on, and still says where the span landed", () => {
		const leftOver = spanFocusView(spanOf("2026"), "2026", "THB", true)
		expect(leftOver?.label).toBe(
			"Where does your money go in 2026? The amount is hidden, and it is left over. From an amount that is hidden coming in.",
		)
		expect(leftOver?.label).not.toContain("4.8k")
		expect(leftOver?.label).not.toContain("124k")
		const short = spanFocusView(spanOf("2027"), "2027", "THB", true)
		expect(short?.label).toContain("it is short")
		expect(short?.label).not.toContain("500.00")
	})
})
