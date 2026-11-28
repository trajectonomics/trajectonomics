import type { ProjectionRun } from "../../contract"
import { ANNUAL_ROWS, projectionRunFixture } from "../projection/fixtures.test-support"
import type { CashflowTotal } from "./cashflow"
import { YEAR_ONE_TOTALS, YEAR_ZERO_TOTALS } from "./reporting-totals.test-support"

type Table = ProjectionRun["tables"][number]
type Span = { from: string; to: string; partial: boolean }
type YearTotals = Extract<Table, { name: "cashflowYearTotals" }>["rows"][number]
type YearLines = Extract<Table, { name: "cashflowYears" }>["rows"][number]
type MonthTotals = Extract<Table, { name: "cashflowMonthTotals" }>["rows"][number]
type MonthLines = Extract<Table, { name: "cashflowMonths" }>["rows"][number]

const FIRST_YEAR: Span = { from: "2026-10-31", to: "2026-12-31", partial: true }
const NEXT_YEAR: Span = { from: "2027-01-01", to: "2027-12-31", partial: false }
const NOVEMBER: Span = { from: "2026-11-01", to: "2026-11-30", partial: false }
const DECEMBER: Span = { from: "2026-12-01", to: "2026-12-31", partial: false }

function yearTotals(year: number, span: Span, totals: readonly CashflowTotal[]): YearTotals[] {
	return totals.map((row) => ({ year, ...span, total: row.total, amount: row.amount }))
}

function monthTotalsOf(month: string, span: Span): MonthTotals[] {
	return YEAR_ZERO_TOTALS.slice(0, 2).map((row) => ({
		year: 2026,
		month,
		...span,
		total: row.total,
		amount: row.amount,
	}))
}

function yearLine(year: number, span: Span, amount: string): YearLines {
	return { year, ...span, group: "income", id: "salary", account: null, category: null, amount }
}

function monthLine(month: string, span: Span, amount: string): MonthLines {
	return {
		year: 2026,
		month,
		...span,
		group: "income",
		id: "salary",
		account: null,
		category: null,
		amount,
	}
}

/** A run with the six Reporting tables of cli ADR-0086, in the CLI's order, beside the Annual tables. */
export function reportingRunFixture(patch: Partial<ProjectionRun> = {}): ProjectionRun {
	const years = [
		...yearTotals(2026, FIRST_YEAR, YEAR_ZERO_TOTALS),
		...yearTotals(2027, NEXT_YEAR, YEAR_ONE_TOTALS),
	]
	const yearLines = [
		yearLine(2026, FIRST_YEAR, "180000.00"),
		yearLine(2027, NEXT_YEAR, "360000.00"),
	]
	const monthTotals = [...monthTotalsOf("2026-11", NOVEMBER), ...monthTotalsOf("2026-12", DECEMBER)]
	const monthLines = [monthLine("2026-11", NOVEMBER, "90000.00")]
	return projectionRunFixture({
		yearStart: 1,
		tables: [
			{ name: "annual", count: ANNUAL_ROWS.length, rows: [...ANNUAL_ROWS] },
			{ name: "cashflowYears", count: yearLines.length, rows: yearLines },
			{ name: "cashflowYearTotals", count: years.length, rows: years },
			{ name: "cashflowYearTransfers", count: 0, rows: [] },
			{ name: "cashflowMonths", count: monthLines.length, rows: monthLines },
			{ name: "cashflowMonthTotals", count: monthTotals.length, rows: monthTotals },
			{ name: "cashflowMonthTransfers", count: 0, rows: [] },
		],
		...patch,
	})
}
