import type { ProjectionRun } from "../../contract"
import { DEMO } from "../what-if/fixtures.test-support"

/** One plan's projection run from the Demo Snapshot. */
export function demoRun(plan: string): ProjectionRun {
	const read = DEMO.reads.projections[plan]
	if (read === undefined || !read.ok) throw new Error(`the Demo projects ${plan}`)
	return read.data
}

/** Add one stated month of the given span, with no lines, to a run. */
export function withMonth(
	run: ProjectionRun,
	month: string,
	from: string,
	to: string,
): ProjectionRun {
	return {
		...run,
		tables: run.tables.map((table) =>
			table.name === "cashflowMonthTotals"
				? {
						...table,
						rows: [
							...table.rows,
							{
								year: Number(month.slice(0, 4)),
								month,
								from,
								to,
								partial: true,
								total: "money in" as const,
								amount: "0.00",
							},
						],
					}
				: table,
		),
	}
}

/** Add a line of the given month, so the month is no longer empty. */
export function withLine(run: ProjectionRun, month: string): ProjectionRun {
	return {
		...run,
		tables: run.tables.map((table) =>
			table.name === "cashflowMonths"
				? {
						...table,
						rows: [
							...table.rows,
							{
								year: Number(month.slice(0, 4)),
								month,
								from: `${month}-01`,
								to: `${month}-28`,
								partial: false,
								group: "income" as const,
								id: "salary",
								account: null,
								category: null,
								amount: "100.00",
							},
						],
					}
				: table,
		),
	}
}
