import { describe, expect, it } from "bun:test"
import { type ProjectionRun, projectionRun } from "./projection-run"

const FIXTURES = new URL("../../../../cli/src/projection/fixtures/", import.meta.url)

async function golden(name: string): Promise<unknown> {
	return JSON.parse(await Bun.file(new URL(name, FIXTURES)).text())
}

function named<N extends ProjectionRun["tables"][number]["name"]>(
	run: ProjectionRun,
	name: N,
): Extract<ProjectionRun["tables"][number], { name: N }> {
	const table = run.tables.find((candidate) => candidate.name === name)
	if (table === undefined) throw new Error(`the output has no ${name} table`)
	return table as Extract<ProjectionRun["tables"][number], { name: N }>
}

describe("the Reporting tables of the run contract against the CLI's goldens", () => {
	it("parses --breakdown-years and --breakdown-months first, with every Reporting field", async () => {
		const run = projectionRun.parse(await golden("run-reporting.output"))
		expect(run.yearStart).toBe(1)
		expect(run.tables.map((table) => table.name)).toEqual([
			"annual",
			"cashflowYears",
			"cashflowYearTotals",
			"cashflowMonths",
			"cashflowMonthTotals",
		])
		const years = named(run, "cashflowYears")
		expect(years.rows[0]).toEqual({
			year: 2026,
			from: "2026-11-15",
			to: "2026-12-31",
			partial: true,
			group: "income",
			id: "pay",
			account: null,
			category: null,
			amount: "2000.00",
		})
		const totals = named(run, "cashflowYearTotals")
		expect(totals.rows[0]).toEqual({
			year: 2026,
			from: "2026-11-15",
			to: "2026-12-31",
			partial: true,
			total: "money in",
			amount: "2600.00",
		})
		const months = named(run, "cashflowMonths")
		expect(months.rows[0]).toMatchObject({
			year: 2026,
			month: "2026-11",
			from: "2026-11-15",
			to: "2026-11-30",
			partial: true,
			amount: "1000.00",
		})
		expect(named(run, "cashflowMonthTotals").rows[0]).toMatchObject({
			year: 2026,
			month: "2026-11",
			total: "money in",
			amount: "1000.00",
		})
	})

	it("parses a year table with employer lines and fees (cli ADR-0086)", async () => {
		const run = projectionRun.parse(await golden("run-income-years.output"))
		expect(run.yearStart).toBe(1)
		expect(named(run, "cashflowYears").rows.map((row) => row.group)).toContain("employer")
		expect(named(run, "cashflowYearTotals").rows).toHaveLength(18)
	})

	it("parses the transfer rows of a Reporting year", async () => {
		const run = projectionRun.parse(await golden("run-routing-years.output"))
		const transfers = named(run, "cashflowYearTransfers")
		expect(transfers.rows[0]).toEqual({
			year: 2026,
			from: "2026-01-01",
			to: "2026-12-31",
			partial: false,
			flow: "roll-pvd",
			source: "pvd",
			target: "rmf",
			amount: "30000.00",
			unmoved: "0.00",
		})
	})

	it("refuses a Reporting row that carries a field the CLI does not state", async () => {
		const body = (await golden("run-reporting.output")) as {
			tables: { name: string; rows: object[] }[]
		}
		const years = body.tables.find((table) => table.name === "cashflowYears")
		if (years === undefined) throw new Error("the output has no cashflowYears table")
		years.rows[0] = { ...years.rows[0], index: 0 }
		expect(projectionRun.safeParse(body).success).toBe(false)
	})

	it("refuses an unknown Reporting section total", async () => {
		const body = (await golden("run-reporting.output")) as {
			tables: { name: string; rows: { total?: string }[] }[]
		}
		const totals = body.tables.find((table) => table.name === "cashflowMonthTotals")
		const first = totals?.rows[0]
		if (first === undefined) throw new Error("the output has no month totals")
		first.total = "income"
		expect(projectionRun.safeParse(body).success).toBe(false)
	})
})
