import { describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../../contract"
import { demoRun, withLine } from "../cashflow/at-months.test-support"
import { reportingRunFixture } from "../cashflow/fixtures.test-support"
import { type CashflowSpan, monthSpans } from "../cashflow/span"
import { type ComparedSpan, comparedSpan } from "./cashflow"

function spans(result: ComparedSpan): { whatIf: CashflowSpan; baseline: CashflowSpan | null } {
	if (result === null || !("whatIf" in result)) throw new Error("the panel compares a span")
	return result
}

function withNovemberMoneyIn(run: ProjectionRun, amount: string): ProjectionRun {
	return {
		...run,
		tables: run.tables.map((table) =>
			table.name === "cashflowMonthTotals"
				? {
						...table,
						rows: table.rows.map((row) =>
							row.month === "2026-11" && row.total === "money in" ? { ...row, amount } : row,
						),
					}
				: table,
		),
	}
}

function total(span: CashflowSpan | null, name: string): string | undefined {
	return span?.totals.find((one) => one.total === name)?.amount
}

describe("comparedSpan pins Month view's key and each run's own figures", () => {
	test("base against itself at the empty October compares November", () => {
		const base = demoRun("base")
		const result = spans(comparedSpan(base, base, "month", "2026-10", 1))
		expect(result.whatIf.key).toBe("2026-11")
		expect(result.baseline?.key).toBe("2026-11")
	})

	test("the baseline holds its own November money in, beside the lens's", () => {
		const lens = reportingRunFixture()
		const baseline = withNovemberMoneyIn(reportingRunFixture(), "99999.99")
		const result = spans(comparedSpan(lens, baseline, "month", "2026-11", 1))
		expect(total(result.whatIf, "money in")).toBe("124500.00")
		expect(total(result.baseline, "money in")).toBe("99999.99")
	})

	test("the skip follows the baseline, not a lens that fills October", () => {
		const lens = withLine(demoRun("base"), "2026-10")
		expect(monthSpans(lens).find((one) => one.key === "2026-10")?.lines.length).toBe(1)
		const result = spans(comparedSpan(lens, demoRun("base"), "month", "2026-10", 1))
		expect(result.whatIf.key).toBe("2026-11")
		expect(result.baseline?.key).toBe("2026-11")
	})

	test("a non-January year start still compares the same month", () => {
		const result = spans(
			comparedSpan(reportingRunFixture(), reportingRunFixture(), "month", "2026-11", 4),
		)
		expect(result.whatIf.key).toBe("2026-11")
		expect(result.baseline?.key).toBe("2026-11")
	})
})
