import { describe, expect, test } from "bun:test"
import { cashflowAt, viewedMonth } from "./at"
import { demoRun, withLine, withMonth } from "./at-months.test-support"
import { reportingRunFixture } from "./fixtures.test-support"

describe("Month view's skip and side boundaries", () => {
	test("the next month equal to the horizon is still shown", () => {
		const run = withMonth(
			reportingRunFixture({ horizon: "2026-11-30" }),
			"2026-10",
			"2026-10-01",
			"2026-10-31",
		)
		expect(viewedMonth(run, "month", "2026-10").month).toBe("2026-11")
		expect(cashflowAt(run, run, "month", "2026-10")?.span.key).toBe("2026-11")
	})

	test("an empty month that is not the As-of month stays put", () => {
		expect(viewedMonth(reportingRunFixture(), "month", "2026-12").month).toBe("2026-12")
	})

	test("a non-empty As-of month has no sentence", () => {
		const run = withLine(demoRun("base"), "2026-10")
		expect(cashflowAt(run, run, "month", "2026-10")?.sentence).toBeNull()
	})

	test("the last month has no sentence", () => {
		const run = reportingRunFixture({ horizon: "2026-11-30" })
		expect(cashflowAt(run, run, "month", "2026-11")?.sentence).toBeNull()
	})

	test("past the horizon of a lasting plan says ends on", () => {
		const run = withMonth(reportingRunFixture(), "2028-12", "2028-12-01", "2028-12-31")
		expect(cashflowAt(run, run, "month", "2029-05")?.sentence).toBe(
			"The plan ends on 31 Dec 2028, so this is its last month.",
		)
	})

	test("a skip into April keeps the month's leading zero", () => {
		const run = withMonth(
			reportingRunFixture({ asOf: "2026-03-31" }),
			"2026-03",
			"2026-03-01",
			"2026-03-31",
		)
		expect(viewedMonth(run, "month", "2026-03").month).toBe("2026-04")
	})
})
