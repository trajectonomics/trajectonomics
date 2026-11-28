import type { ProjectionRun } from "../../contract"
import { ANNUAL_ROWS, projectionRunFixture } from "../projection/fixtures.test-support"
import { YEAR_ONE_LINES, YEAR_ZERO_LINES } from "./fixture-lines.test-support"
import { YEAR_ONE_TOTALS, YEAR_ZERO_TOTALS } from "./reporting-totals.test-support"

export { reportingRunFixture } from "./reporting-fixtures.test-support"

/** A run with the annual table and the cash flow tables of two roll-ups: a normal year, then a Shortfall year. */
export function cashflowRunFixture(patch: Partial<ProjectionRun> = {}): ProjectionRun {
	return projectionRunFixture({
		tables: [
			{ name: "annual", count: ANNUAL_ROWS.length, rows: [...ANNUAL_ROWS] },
			{
				name: "cashflow",
				count: YEAR_ZERO_LINES.length + YEAR_ONE_LINES.length,
				rows: [...YEAR_ZERO_LINES, ...YEAR_ONE_LINES],
			},
			{
				name: "cashflowTotals",
				count: YEAR_ZERO_TOTALS.length + YEAR_ONE_TOTALS.length,
				rows: [...YEAR_ZERO_TOTALS, ...YEAR_ONE_TOTALS],
			},
		],
		...patch,
	})
}
