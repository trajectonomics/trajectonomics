import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { snapshotLoader } from "../../client/browser"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import type { AccountList, ProjectionRun, Read } from "../../lib/contract"
import { reportingRunFixture } from "../../lib/view/cashflow/fixtures.test-support"
import { projectionRunFixture } from "../../lib/view/projection/fixtures.test-support"
import { LOADING } from "../../lib/view/state"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import CashFlowView from "./CashFlowView.svelte"

const ARGV = ["projection", "run", "--scenario", "base", "--breakdown-years", "--json"]
const ACCOUNTS: Read<AccountList> = {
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

// The page reads the ledger names from the Snapshot it shows.
beforeEach(() => replaceSnapshot({ ...DEMO, reads: { ...DEMO.reads, accounts: ACCOUNTS } }))
afterAll(() => snapshotLoader.replace(LOADING))

function renderView(
	projections: Readonly<Record<string, Read<ProjectionRun>>>,
	month = "2026-10",
): string {
	return render(CashFlowView, {
		props: { names: Object.keys(projections), projections, scenario: "base", month, yearStart: 1 },
	}).body
}

const okRun = (run: ProjectionRun): Read<ProjectionRun> => ({ argv: ARGV, ok: true, data: run })

describe("CashFlowView", () => {
	test("shows the Reporting year's span line, a diagram and a table of its lines and totals", () => {
		const body = renderView({ base: okRun(reportingRunFixture()) })
		expect(body).toContain("31 Oct 2026 to 31 Dec 2026, a partial year.")
		expect(body).not.toContain('name="year"')
		expect(body).not.toContain("is in the year from")
		expect(body).toContain("<svg")
		expect(body).toContain('role="group"')
		expect(body).toContain("Each line of the year")
		expect(body).toContain("money in")
		expect(body).toContain("180,000.00")
	})

	test("the As-of month shows the first Reporting year", () => {
		const body = renderView({ base: okRun(reportingRunFixture()) })
		expect(body).toContain("Where does your money go in 2026?")
		expect(body).toContain("180,000.00")
	})

	test("the viewing month picks the Reporting year that holds it", () => {
		const body = renderView({ base: okRun(reportingRunFixture()) }, "2027-10")
		expect(body).toContain("Where does your money go in 2027?")
		expect(body).toContain("1 Jan 2027 to 31 Dec 2027.")
		expect(body).toContain("1,000.00")
		expect(body).toContain('data-waterfall-column="unmet"')
		expect(body).toContain("fill-destructive")
		expect(body).toContain("Unmet: 500.00 THB")
	})

	test("the Demo at its As-of reads 2026, the partial first Reporting year", () => {
		const body = renderView(DEMO.reads.projections)
		expect(body).toContain("Where does your money go in 2026?")
		expect(body).toContain("31 Oct 2026 to 31 Dec 2026, a partial year.")
	})

	test("older figures with no yearly breakdown say so, and draw no diagram", () => {
		const body = renderView({ base: okRun(projectionRunFixture()) })
		expect(body).toContain("No cash flow for base")
		expect(body).toContain(
			"These figures hold no yearly breakdown. Write them again with this version of openretire.",
		)
		expect(body).not.toContain("<svg")
	})

	test("a failed Read shows the CLI's own message, not a diagram", () => {
		const failed: Read<ProjectionRun> = {
			argv: ARGV,
			ok: false,
			error: { code: "NOPE", exitCode: 1, message: "no such Scenario" },
		}
		const body = renderView({ base: failed })
		expect(body).toContain("no such Scenario")
		expect(body).not.toContain("<svg")
	})

	test("a Reporting year with totals but no lines says so, without a diagram or table", () => {
		const run = reportingRunFixture()
		const tables = run.tables.map((table) =>
			table.name === "cashflowYears" ? { ...table, rows: [] } : table,
		)
		const body = renderView({ base: okRun({ ...run, tables }) })
		expect(body).toContain("No money moves on these days.")
		expect(body).toContain("data-waterfall")
		expect(body).not.toContain('role="group"')
		expect(body).not.toContain("Each line of the year")
	})
})
