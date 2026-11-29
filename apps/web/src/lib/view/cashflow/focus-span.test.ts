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
	test("names the span in the question, and keeps the CLI's own strings", () => {
		const focus = spanFocusView(spanOf("2026"), "2026", "THB", false)
		if (focus === null) throw new Error("the span has a focus")
		expect(focus.label).toBe(
			"Where does your money go in 2026? 4.8k THB left over. From 124k THB coming in.",
		)
		expect(focus.answer).toBe("4800.00")
		expect(focus.moneyIn).toBe("124500.00")
		expect(focus.currency).toBe("THB")
		expect("year" in focus).toBe(false)
		expect(focus.segments.map((segment) => [segment.name, segment.accent])).toEqual([
			["tax", false],
			["spending", false],
			["saving", false],
			["left over", true],
		])
	})

	test("uses the caller's name for a year that starts outside January", () => {
		const focus = spanFocusView(spanOf("2026"), "Nov 2026 to Mar 2027", "THB", false)
		expect(focus?.label.startsWith("Where does your money go in Nov 2026 to Mar 2027?")).toBe(true)
		expect(focus?.label).not.toContain("in 2026?")
	})

	test("hides both amounts when Hide amounts is on", () => {
		const focus = spanFocusView(spanOf("2026"), "2026", "THB", true)
		expect(focus?.label).toBe(
			"Where does your money go in 2026? The amount is hidden, and it is left over. From an amount that is hidden coming in.",
		)
		expect(focus?.label).not.toContain("4.8k")
		expect(focus?.label).not.toContain("124k")
		expect(focus?.answer).toBe("4800.00")
	})

	test("writes an unmet total as short, with no segments and a short bar", () => {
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

	test("has no focus point without totals, and none for a missing span", () => {
		expect(spanFocusView(null, "2026", "THB", false)).toBeNull()
		expect(spanFocusView({ ...spanOf("2026"), totals: [] }, "2026", "THB", false)).toBeNull()
		expect(
			spanFocusView(
				{
					...spanOf("2026"),
					totals: spanOf("2026").totals.filter((row) => row.total !== "money in"),
				},
				"2026",
				"THB",
				false,
			),
		).toBeNull()
	})
})

describe("an empty span is shown, not dropped", () => {
	test("a span with no lines and zero totals answers zero left over, with an empty bar", () => {
		const zero = spanOf("2026").totals.map((row) => ({ total: row.total, amount: "0.00" }))
		const focus = spanFocusView(
			{ ...spanOf("2026"), lines: [], totals: zero },
			"Dec 2026",
			"USD",
			false,
		)
		expect(focus?.label).toBe(
			"Where does your money go in Dec 2026? 0.00 USD left over. From 0.00 USD coming in.",
		)
		expect(focus?.answer).toBe("0.00")
		expect(focus?.currency).toBe("USD")
		expect(focus?.emptyBar).toBe(true)
	})
})
