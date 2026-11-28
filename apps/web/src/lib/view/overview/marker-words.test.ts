import { describe, expect, test } from "bun:test"
import { monthsBetween } from "../viewing-date/month"
import type { ViewingRange } from "../viewing-date/range"
import { monthly, netWorthRead } from "../viewing-date/rows.test-support"
import { DEMO } from "../what-if/fixtures.test-support"
import { greetingOf } from "./greeting"
import { markerWords } from "./viewing-marker"

const RANGE: ViewingRange = { first: "2024-11", asOf: "2026-10", last: "2053-12" }
const THB = [{ currency: "THB", amount: "1214900.00" }]

describe("markerWords", () => {
	const today = { kind: "today", read: netWorthRead("2026-10-31", THB) } as const
	const past = { kind: "past", read: netWorthRead("2026-08-31", THB) } as const
	const future = { kind: "future", row: monthly("2027-01-31", "1530000.00") } as const

	test("says the month, its offset and the CLI's exact figure", () => {
		expect(markerWords(today, "2026-10", RANGE, "THB", false)).toEqual({
			label: "Oct 2026 · 1.21M",
			valueText: "Oct 2026, today, net worth 1,214,900.00 THB",
		})
		expect(markerWords(past, "2026-08", RANGE, "THB", false).valueText).toBe(
			"Aug 2026, 2 months ago, net worth 1,214,900.00 THB",
		)
		expect(markerWords(future, "2027-01", RANGE, "THB", false)).toEqual({
			label: "Jan 2027 · 1.53M",
			valueText: "Jan 2027, in 3 months, net worth 1,530,000.00 THB",
		})
	})

	test("says a run-out, a month with no figure, and a hidden amount", () => {
		expect(
			markerWords({ kind: "ranOut", date: "2053-02-01" }, "2053-03", RANGE, "THB", false),
		).toEqual({
			label: "Mar 2053 · ran out",
			valueText: "Mar 2053, in 317 months, the plan has run out",
		})
		expect(
			markerWords({ kind: "ranOut", date: "2052-09-01" }, "2052-10", RANGE, "THB", false).valueText,
		).toBe("Oct 2052, in 26 years, the plan has run out")
		expect(markerWords({ kind: "missing" }, "2031-03", RANGE, "THB", false)).toEqual({
			label: "Mar 2031 · no figure",
			valueText: "Mar 2031, no figure",
		})
		const hidden = markerWords(future, "2027-01", RANGE, "THB", true)
		expect(hidden.label).toBe("Jan 2027 · •••••")
		expect(hidden.valueText).toBe("Jan 2027, in 3 months, net worth hidden")
	})
})

test("the greeting takes the offset from the As-of to the viewing month", () => {
	expect(greetingOf(DEMO, monthsBetween("2026-10", "2026-11"))).toBe(
		"Hello there, this is where you'll be in 1 month",
	)
})
