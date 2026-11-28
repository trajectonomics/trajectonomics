import { describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../../contract"
import { reportingYearOf } from "../../snapshot/breakdown"
import { DEMO } from "../what-if/fixtures.test-support"
import { cashflowAt, cashflowSource, spanLine, viewedMonth } from "./at"
import { yearName, yearSpans } from "./span"

/** One plan's projection run from the Demo Snapshot. */
function demoRun(plan: string): ProjectionRun {
	const read = DEMO.reads.projections[plan]
	if (read === undefined || !read.ok) throw new Error(`the Demo projects ${plan}`)
	return read.data
}

describe("cashflowAt", () => {
	test("a month before the plan shows the first Reporting year and says so", () => {
		const base = demoRun("base")
		const at = cashflowAt(base, base, "year", "2025-03")
		expect(at?.span.year).toBe(2026)
		expect(at?.sentence).toBe("Mar 2025 is before the plan starts, so this is its first year.")
	})

	test("the As-of month and a later month are in their own years", () => {
		const base = demoRun("base")
		expect(cashflowAt(base, base, "year", "2026-10")?.span.key).toBe("2026")
		expect(cashflowAt(base, base, "year", "2027-10")?.span.key).toBe("2027")
		expect(cashflowAt(base, base, "year", "2026-10")?.sentence).toBeNull()
		expect(cashflowAt(base, base, "year", "2027-10")?.sentence).toBeNull()
	})

	test("a month after a run-out shows the last year with the run-out sentence", () => {
		const run = demoRun("retire-early")
		const at = cashflowAt(run, run, "year", "2053-03")
		expect(at?.span.year).toBe(2053)
		expect(at?.sentence).toBe("The plan runs out on 1 Feb 2053, so this is its last year.")
	})
})

describe("viewedMonth", () => {
	test("clamps to the As-of month and to the month the plan ends", () => {
		const base = demoRun("base")
		expect(viewedMonth(base, "year", "2025-03").month).toBe("2026-10")
		expect(viewedMonth(base, "year", "2099-01").month).toBe("2053-12")
		expect(viewedMonth(base, "year", "2030-06")).toEqual({ month: "2030-06", skipped: null })
	})

	test("a plan that runs out ends at its run-out month, not its horizon", () => {
		expect(viewedMonth(demoRun("retire-early"), "year", "2099-01").month).toBe("2053-02")
	})
})

describe("cashflowSource", () => {
	test("a March 2027 month in a year starting in April reads 2026, in both views", () => {
		const base = demoRun("base")
		for (const view of ["year", "month"] as const)
			expect(cashflowSource(base, "base", view, "2027-03", 4)).toEqual({
				kind: "read",
				request: { plan: "base", yearStart: 4, year: 2026 },
			})
	})

	test("October 2026 is before a November start, so its Reporting year is 2025", () => {
		const base = demoRun("base")
		expect(reportingYearOf("2026-10", 11)).toBe(2025)
		expect(cashflowSource(base, "base", "year", "2026-10", 11)).toEqual({
			kind: "read",
			request: { plan: "base", yearStart: 11, year: 2025 },
		})
	})
})

describe("yearName", () => {
	test("the Demo's one-day first Reporting year at start 11 is named Oct 2026", () => {
		const base = demoRun("base")
		const first = yearSpans(base)[0]
		if (first === undefined) throw new Error("the Demo has a first year")
		// With years starting in November, the CLI's first Reporting year is the As-of day alone.
		const oneDay = { ...first, from: base.asOf, to: base.asOf, partial: true }
		expect(yearName(oneDay, 11)).toBe("Oct 2026")
	})
})

describe("spanLine", () => {
	test("the side sentence comes first, then the span's own dates", () => {
		const base = demoRun("base")
		const before = cashflowAt(base, base, "year", "2025-03")
		const inside = cashflowAt(base, base, "year", "2027-10")
		if (before === null || inside === null) throw new Error("the Demo has years")
		expect(spanLine(before)).toBe(
			"Mar 2025 is before the plan starts, so this is its first year. 31 Oct 2026 to 31 Dec 2026, a partial year.",
		)
		expect(spanLine(inside)).toBe("1 Jan 2027 to 31 Dec 2027.")
	})
})
