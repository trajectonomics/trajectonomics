import { describe, expect, test } from "bun:test"
import { projectionRun } from "../../contract/projection-run"
import { reportTables } from "./tables"

const FIXTURES = new URL("../../../../../cli/src/projection/fixtures/", import.meta.url)

const ROW = {
	year: 2026,
	from: "2026-12-01",
	to: "2026-12-31",
	partial: false,
	month: "2026-12",
	flow: "roll-pvd",
	source: "pvd",
	target: "funds",
	amount: "1000.00",
	unmoved: "250.00",
}

/** The routing golden with one month transfers table added, as `--breakdown-months first` states it. */
async function bodyWith(rows: readonly object[]): Promise<{ tables: object[] }> {
	const name = new URL("run-routing-years.output", FIXTURES)
	const body = JSON.parse(await Bun.file(name).text())
	body.tables.push({ name: "cashflowMonthTransfers", count: rows.length, rows })
	return body
}

describe("a month transfers row, from the contract to its Reports table", () => {
	test("the contract reads every field of a month transfers row", async () => {
		const run = projectionRun.parse(await bodyWith([ROW]))
		const table = run.tables.find((candidate) => candidate.name === "cashflowMonthTransfers")
		expect(table?.rows).toEqual([ROW])
	})

	test("the contract refuses a row without its month or its unmoved amount", async () => {
		const { month: _month, ...noMonth } = ROW
		const { unmoved: _unmoved, ...noUnmoved } = ROW
		expect(projectionRun.safeParse(await bodyWith([noMonth])).success).toBe(false)
		expect(projectionRun.safeParse(await bodyWith([noUnmoved])).success).toBe(false)
		expect(projectionRun.safeParse(await bodyWith([{ ...ROW, month: "December" }])).success).toBe(
			false,
		)
	})

	test("Reports keys the month transfer fields as the CLI names them", async () => {
		const tables = reportTables(projectionRun.parse(await bodyWith([ROW])))
		const table = tables.find((candidate) => candidate.name === "cashflowMonthTransfers")
		expect(table?.columns.map((column) => column.key)).toEqual([
			"year",
			"month",
			"from",
			"to",
			"partial",
			"flow",
			"source",
			"target",
			"amount",
			"unmoved",
		])
		expect(table?.records[0]?.["month"]).toBe("2026-12")
		expect(table?.records[0]?.["unmoved"]).toBe("250.00")
	})
})
