import { describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../../contract"
import { cashflowAt, cashflowSource } from "./at"
import { demoRun, withMonth } from "./at-months.test-support"
import { reportingRunFixture } from "./fixtures.test-support"

/** A live read of one year: the same dates and plan, but only that year's month tables. */
function onlyMonth(run: ProjectionRun, month: string): ProjectionRun {
	return {
		...run,
		tables: run.tables.map((table) => {
			if (table.name === "cashflowMonths")
				return { ...table, rows: table.rows.filter((row) => row.month === month) }
			if (table.name === "cashflowMonthTotals")
				return { ...table, rows: table.rows.filter((row) => row.month === month) }
			return table
		}),
	}
}

describe("Month view reads its span from rows, but clamps and skips on the plan", () => {
	test("a live read of 2053 holds the last month the plan ran out in", () => {
		const plan = demoRun("retire-early")
		const rows = onlyMonth(withMonth(plan, "2053-02", "2053-02-01", "2053-02-28"), "2053-02")
		const at = cashflowAt(rows, plan, "month", "2053-03")
		expect(at?.span.key).toBe("2053-02")
		expect(at?.sentence).toBe("The plan runs out on 1 Feb 2053, so this is its last month.")
	})

	test("the Source asks for the year the live read does not state", () => {
		expect(cashflowSource(demoRun("retire-early"), "retire-early", "month", "2053-03", 1)).toEqual({
			kind: "read",
			request: { plan: "retire-early", yearStart: 1, year: 2053 },
		})
	})

	test("a 31 Dec As-of skips to the January the rows state", () => {
		const plan = reportingRunFixture({ asOf: "2026-12-31" })
		const rows = onlyMonth(withMonth(plan, "2027-01", "2027-01-01", "2027-01-31"), "2027-01")
		const at = cashflowAt(rows, plan, "month", "2026-12")
		expect(at?.span.key).toBe("2027-01")
		expect(at?.sentence).toBe("Dec 2026 has 31 days left in the plan, so this is Jan 2027.")
	})
})
