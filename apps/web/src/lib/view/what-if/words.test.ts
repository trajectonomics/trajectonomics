import { describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../../contract"
import { reportingRunFixture } from "../cashflow/fixtures.test-support"
import { type ComparedSpan, comparedSpan } from "./cashflow"
import { gapSentence } from "./words"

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

/** A result that shows no span, or a thrown error when the panel compared one. */
function gap(result: ComparedSpan): Exclude<NonNullable<ComparedSpan>, { whatIf: unknown }> {
	if (result === null || "whatIf" in result) throw new Error("the panel shows no span")
	return result
}

describe("a Cash flow what-if that shows no span", () => {
	test("a year that does not start in January says the what-if compares January years", () => {
		const result = gap(comparedSpan(reportingRunFixture(), null, "year", "2026-11", 4))
		expect(result).toEqual({ kind: "yearStart", month: 4 })
		expect(gapSentence(result)).toBe(
			"This what-if compares years that start in January, not April.",
		)
	})

	test("a year the what-if lacks names the lens's first year", () => {
		const result = gap(comparedSpan(reportingRunFixture(), null, "year", "2030-06", 1))
		expect(result).toEqual({ kind: "missingYear", year: 2026 })
		expect(gapSentence(result)).toBe("This year is not in the what-if, and its first year is 2026.")
	})

	test("those two reasons do not share a sentence", () => {
		const start = gapSentence(gap(comparedSpan(reportingRunFixture(), null, "year", "2026-11", 4)))
		const missing = gapSentence(
			gap(comparedSpan(reportingRunFixture(), null, "year", "2030-06", 1)),
		)
		expect(start).not.toBe(missing)
	})

	test("a month the lens lacks still names the lens's first year", () => {
		const lens = withoutMonth(reportingRunFixture(), "2026-11")
		const result = gap(comparedSpan(lens, reportingRunFixture(), "month", "2026-11", 1))
		expect(result).toEqual({ otherYear: 2026 })
		expect(gapSentence(result)).toBe(
			"This what-if compares calendar years, and the months of 2026.",
		)
	})
})
