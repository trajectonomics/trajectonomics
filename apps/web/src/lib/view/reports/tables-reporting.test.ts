import { describe, expect, test } from "bun:test"
import { projectionRun } from "../../contract/projection-run"
import type { ReportTable } from "./table"
import { reportTables } from "./tables"

const FIXTURES = new URL("../../../../../cli/src/projection/fixtures/", import.meta.url)

async function tablesOf(name: string): Promise<ReportTable[]> {
	const body = JSON.parse(await Bun.file(new URL(name, FIXTURES)).text())
	return reportTables(projectionRun.parse(body))
}

function named(tables: readonly ReportTable[], name: string): ReportTable {
	const table = tables.find((candidate) => candidate.name === name)
	if (table === undefined) throw new Error(`the report holds no ${name} table`)
	return table
}

describe("the Reporting tables of Reports, cell for cell", () => {
	test("a Reporting year holds its span, its line and the CLI's own field order", async () => {
		const years = named(await tablesOf("run-reporting.output"), "cashflowYears")
		expect(years.columns.map((column) => column.key)).toEqual([
			"year",
			"from",
			"to",
			"partial",
			"group",
			"id",
			"account",
			"category",
			"amount",
		])
		expect(years.records[0]).toEqual({
			year: "2026",
			from: "2026-11-15",
			to: "2026-12-31",
			partial: "true",
			group: "income",
			id: "pay",
			account: "",
			category: "",
			amount: "2000.00",
		})
		expect(years.records).toHaveLength(10)
	})

	test("a Reporting month names its month, and its totals name the CLI's section", async () => {
		const tables = await tablesOf("run-reporting.output")
		const months = named(tables, "cashflowMonths")
		expect(months.columns.map((column) => column.key)).toContain("month")
		expect(months.records[0]?.["month"]).toBe("2026-11")
		const totals = named(tables, "cashflowMonthTotals")
		expect(totals.columns.map((column) => column.key)).toEqual([
			"year",
			"month",
			"from",
			"to",
			"partial",
			"total",
			"amount",
		])
		expect(totals.records[0]?.["amount"]).toBe("1000.00")
		expect(totals.records).toHaveLength(18)
	})

	test("a Reporting year's transfer fields are keyed as the CLI names them", async () => {
		const transfers = named(await tablesOf("run-routing-years.output"), "cashflowYearTransfers")
		expect(transfers.columns.map((column) => column.key)).toEqual([
			"year",
			"from",
			"to",
			"partial",
			"flow",
			"source",
			"target",
			"amount",
			"unmoved",
		])
		expect(transfers.records[0]?.["flow"]).toBe("roll-pvd")
		expect(transfers.records[0]?.["unmoved"]).toBe("0.00")
	})
})
