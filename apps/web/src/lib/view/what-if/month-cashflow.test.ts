import { describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../../contract"
import { reportingRunFixture } from "../cashflow/fixtures.test-support"
import { type CashflowSpan, monthSpans } from "../cashflow/span"
import { projectionRunFixture } from "../projection/fixtures.test-support"
import { type ComparedSpan, comparedSpan } from "./cashflow"

function spans(result: ComparedSpan): { whatIf: CashflowSpan; baseline: CashflowSpan | null } {
	if (result === null || !("whatIf" in result)) throw new Error("the panel compares a span")
	return result
}

/** A run that states every month but the one named. */
function withoutMonth(run: ProjectionRun, month: string): ProjectionRun {
	const tables = run.tables.map((table) => {
		if (table.name === "cashflowMonths")
			return { ...table, rows: table.rows.filter((row) => row.month !== month) }
		if (table.name === "cashflowMonthTotals")
			return { ...table, rows: table.rows.filter((row) => row.month !== month) }
		return table
	})
	return { ...run, tables }
}

describe("Month view compares the same YYYY-MM in both runs", () => {
	test("the lens's month is set beside the baseline's same month", () => {
		const lens = reportingRunFixture()
		const baseline = reportingRunFixture()
		const result = spans(comparedSpan(lens, baseline, "month", "2026-11", 1))
		expect(result.whatIf.key).toBe("2026-11")
		expect(result.baseline?.key).toBe("2026-11")
		expect(result.whatIf.lines.length).toBe(1)
	})

	test("a month the lens lacks names the lens's first Reporting year", () => {
		const lens = withoutMonth(reportingRunFixture(), "2026-11")
		expect(monthSpans(lens).map((span) => span.key)).not.toContain("2026-11")
		expect(comparedSpan(lens, reportingRunFixture(), "month", "2026-11", 1)).toEqual({
			otherYear: 2026,
		})
	})

	test("a lens that states no months compares nothing", () => {
		const none = projectionRunFixture({ tables: [] })
		expect(comparedSpan(none, null, "month", "2026-11", 1)).toBeNull()
	})

	test("Year view keeps comparing calendar years", () => {
		const lens = reportingRunFixture()
		const baseline = reportingRunFixture()
		expect(spans(comparedSpan(lens, baseline, "year", "2026-11", 1)).whatIf.key).toBe("2026")
		expect(comparedSpan(lens, null, "year", "2026-11", 4)).toEqual({ kind: "yearStart", month: 4 })
	})
})
