import { toChartNumber } from "../../chart/number"
import type { NetWorth, ProjectionRun, Read, Snapshot } from "../../contract"
import { annualRowsOf, monthlyRowsOf } from "../projection/annual"
import type { ChartRow, FocusLine } from "./focus-chart-axis"

/**
 * The focus chart's line on a plan (web ADR 0033): the month-ends the ledger's history states before the As-of, the
 * As-of read, and the plan's monthly rows, or its annual closes when the Snapshot holds no monthly read. The As-of
 * read owns the As-of's point, so a history month-end there is dropped. A Read with no total in the plan's currency
 * leaves a gap, and no currency is converted.
 */
export function focusLine(
	snapshot: Snapshot,
	plan: string | null,
	run: ProjectionRun | null,
): FocusLine {
	const currency = currencyOf(snapshot, plan, run)
	const date = snapshot.params.asOf
	const asOf = { to: date, y: totalIn(snapshot.reads.netWorth, currency) }
	const history = snapshot.params.historyDates.flatMap((to, index) =>
		to < date ? [{ to, y: totalIn(snapshot.reads.netWorthHistory[index], currency) }] : [],
	)
	return { past: [...history, asOf], future: [asOf, ...futureRows(snapshot, plan, run)] }
}

/** The currency the plan states: its projection's, or its monthly run's when the projection read failed. */
function currencyOf(
	snapshot: Snapshot,
	plan: string | null,
	run: ProjectionRun | null,
): string | null {
	if (run !== null) return run.currency
	const monthly = plan === null ? undefined : snapshot.reads.monthly[plan]
	return monthly?.ok === true ? monthly.data.currency : null
}

/** A Read's total in a currency as a chart number, or null when it failed or states no total in that currency. */
function totalIn(read: Read<NetWorth> | undefined, currency: string | null): number | null {
	if (currency === null || read === undefined || !read.ok) return null
	const total = read.data.totals?.find((one) => one.currency === currency)
	return total === undefined ? null : toChartNumber(total.amount)
}

/** The plan's nominal net worth after the As-of: its monthly rows, else its annual closes. */
function futureRows(
	snapshot: Snapshot,
	plan: string | null,
	run: ProjectionRun | null,
): ChartRow[] {
	const asOf = snapshot.params.asOf
	const monthly = plan === null ? undefined : snapshot.reads.monthly[plan]
	const rows = monthly?.ok === true ? monthlyRowsOf(monthly.data) : null
	if (rows !== null) {
		return rows.flatMap((row) =>
			row.date > asOf ? [{ to: row.date, y: toChartNumber(row.netWorth) }] : [],
		)
	}
	if (run === null) return []
	return annualRowsOf(run).flatMap((row) =>
		row.to > asOf ? [{ to: row.to, y: toChartNumber(row.closingNetWorth) }] : [],
	)
}
