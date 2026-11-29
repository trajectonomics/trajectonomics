import { describe, expect, test } from "bun:test"
import { cashflowAt, viewedMonth } from "./at"
import { demoRun, withLine, withMonth } from "./at-months.test-support"
import { reportingRunFixture } from "./fixtures.test-support"

describe("Month view skips an empty As-of month, Year view never does", () => {
	test("the Demo's empty 2026-10 is shown as 2026-11, with the skip sentence", () => {
		const base = demoRun("base")
		expect(viewedMonth(base, "month", "2026-10")).toEqual({
			month: "2026-11",
			skipped: { asOfMonth: "2026-10", days: 1 },
		})
		const at = cashflowAt(base, base, "month", "2026-10")
		expect(at?.span.key).toBe("2026-11")
		expect(at?.sentence).toBe("Oct 2026 has one day left in the plan, so this is Nov 2026.")
	})

	test("a viewing month before the plan starts names the month first", () => {
		const base = demoRun("base")
		expect(cashflowAt(base, base, "month", "2025-03")?.sentence).toBe(
			"Mar 2025 is before the plan starts. Oct 2026 has one day left in the plan, so this is Nov 2026.",
		)
	})

	test("the same months in Year view are never skipped", () => {
		const base = demoRun("base")
		expect(viewedMonth(base, "year", "2026-10")).toEqual({ month: "2026-10", skipped: null })
		expect(viewedMonth(base, "year", "2025-03")).toEqual({ month: "2026-10", skipped: null })
	})

	test("an As-of month with lines, or the last month, is not skipped", () => {
		const base = demoRun("base")
		expect(viewedMonth(withLine(base, "2026-10"), "month", "2026-10").month).toBe("2026-10")
		expect(viewedMonth({ ...base, horizon: "2026-10-31" }, "month", "2026-10").month).toBe(
			"2026-10",
		)
	})

	test("a run-out month is clamped to the last month, with the run-out sentence", () => {
		const run = withMonth(demoRun("retire-early"), "2053-02", "2053-02-01", "2053-02-01")
		const at = cashflowAt(run, run, "month", "2053-03")
		expect(at?.span.key).toBe("2053-02")
		expect(at?.sentence).toBe("The plan runs out on 1 Feb 2053, so this is its last month.")
	})

	test("an As-of of 31 Dec skips to January", () => {
		const run = reportingRunFixture({ asOf: "2026-12-31" })
		expect(viewedMonth(run, "month", "2026-12").month).toBe("2027-01")
	})
})
