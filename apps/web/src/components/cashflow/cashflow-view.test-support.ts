import { render } from "svelte/server"
import type { AccountList, ProjectionRun, Read } from "../../lib/contract"
import { cashflowRunFixture } from "../../lib/view/cashflow/fixtures.test-support"
import CashFlowView from "./CashFlowView.svelte"

export const ARGV = ["projection", "run", "--scenario", "base", "--breakdown-years", "--json"]

export const ACCOUNTS: Read<AccountList> = {
	argv: ["account", "list", "--json"],
	ok: true,
	data: {
		accounts: [
			{
				id: "acc-bank",
				name: "Bank",
				type: "asset",
				currency: "THB",
				parentId: null,
				archivedAt: null,
				version: 1,
				createdAt: "2026-10-31T00:00:00Z",
				updatedAt: "2026-10-31T00:00:00Z",
			},
		],
	},
}

/** The Annual cash-flow fixture's lines and totals, restated as the Reporting years 2026 and 2027. */
function withReporting(run: ProjectionRun): ProjectionRun {
	const annual = run.tables.find((table) => table.name === "annual")
	const lines = run.tables.find((table) => table.name === "cashflow")
	const totals = run.tables.find((table) => table.name === "cashflowTotals")
	if (annual?.name !== "annual" || lines?.name !== "cashflow" || totals?.name !== "cashflowTotals")
		throw new Error("the fixture has the annual cash flow tables")
	const yearLines = lines.rows.map((row) => ({
		year: 2026 + row.index,
		from: row.from,
		to: row.to,
		partial: false,
		group: row.group,
		id: row.id,
		account: row.account,
		category: row.category,
		amount: row.amount,
		...(row.entry === undefined ? {} : { entry: row.entry }),
	}))
	const yearTotals = totals.rows.map((row) => ({
		year: 2026 + row.index,
		from: row.from,
		to: row.to,
		partial: false,
		total: row.total,
		amount: row.amount,
	}))
	return {
		...run,
		tables: [
			...run.tables,
			{ name: "cashflowYears", count: yearLines.length, rows: yearLines },
			{ name: "cashflowYearTotals", count: yearTotals.length, rows: yearTotals },
		],
	}
}

export const REPORTING_RUN = withReporting(cashflowRunFixture())

/** The page drawn with the hand-made Reporting years, so its figures stay the fixture's own. */
export function richBody(month = "2026-10"): string {
	const read: Read<ProjectionRun> = { argv: ARGV, ok: true, data: REPORTING_RUN }
	return render(CashFlowView, {
		props: { names: ["base"], projections: { base: read }, scenario: "base", month, yearStart: 1 },
	}).body
}
