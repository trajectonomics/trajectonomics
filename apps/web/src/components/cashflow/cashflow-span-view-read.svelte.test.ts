import { afterEach, describe, expect, test } from "bun:test"
import type { ProjectionRun, Read } from "../../lib/contract"
import { YEAR_ZERO_TOTALS } from "../../lib/view/cashflow/annual-totals.test-support"
import { reportingRunFixture } from "../../lib/view/cashflow/fixtures.test-support"
import {
	demoRead,
	demoRun,
	renderSpan,
	requestOf,
	resetReads,
	setEntry,
} from "./cashflow-read.test-support"
import { ARGV } from "./cashflow-view.test-support"

afterEach(resetReads)

/** A run whose As-of precedes June, with June restated as the month of the April-to-March Reporting year. */
function aprilRun(): ProjectionRun {
	const run = structuredClone(reportingRunFixture({ yearStart: 4 }))
	run.asOf = "2026-04-01"
	run.tables = run.tables.map((table) => {
		if (table.name === "cashflowMonths")
			return {
				...table,
				rows: table.rows.map((row) => ({
					...row,
					month: "2026-06",
					from: "2026-06-01",
					to: "2026-06-30",
				})),
			}
		if (table.name === "cashflowMonthTotals")
			return {
				...table,
				count: YEAR_ZERO_TOTALS.length,
				rows: YEAR_ZERO_TOTALS.map((row) => ({
					year: 2026,
					month: "2026-06",
					from: "2026-06-01",
					to: "2026-06-30",
					partial: false,
					total: row.total,
					amount: row.amount,
				})),
			}
		return table
	})
	return run
}

const read2030 = await demoRead("base", 2030)

/** The same successful read, with June's lines taken away: the CLI can answer an empty month. */
function withoutJune(read: Read<ProjectionRun>): Read<ProjectionRun> {
	if (!read.ok) throw new Error("the Demo read failed")
	const run = structuredClone(read.data)
	run.tables = run.tables.map((table) =>
		table.name === "cashflowMonths"
			? {
					...table,
					rows: table.rows.filter((one) => one.month !== "2030-06"),
					count: table.rows.filter((one) => one.month !== "2030-06").length,
				}
			: table,
	)
	return { ...read, data: run }
}

describe("a Cash flow month the tab read live", () => {
	test("draws the read's month with the Snapshot's plan and dates", () => {
		setEntry(requestOf(), { status: "done", read: read2030 })
		const body = renderSpan(demoRun("base"), "month", "2030-06")
		expect(body).toContain("Where does your money go in Jun 2030?")
		expect(body).toContain("1 Jun 2030 to 30 Jun 2030.")
		expect(body).toContain("data-month-strip")
		// The read's month is both a table row and the marked column of a strip built from its own months.
		expect(body).toContain('<th scope="row">Jun 2030</th>')
		expect(body).toContain(
			'class="mt-1 w-full truncate text-center text-xs font-bold border-b-2 border-accent print:border-foreground">Jun</span>',
		)
		expect(body).toContain('<th scope="row">Jul 2030</th>')
		expect(body).toContain("Each line of the month, with the total of its section")
		expect(body).toContain("Cash flow, Jun 2030")
		expect(body).not.toContain("The demo holds the months of the first year only.")
	})

	test("an empty month says no money moves on these days, with the strip still drawn", () => {
		setEntry(requestOf(), { status: "done", read: withoutJune(read2030) })
		const body = renderSpan(demoRun("base"), "month", "2030-06")
		expect(body).toContain("Where does your money go in Jun 2030?")
		expect(body).toContain("No money moves on these days.")
		expect(body).toContain("data-month-strip")
		expect(body).not.toContain("Each line of the month")
	})

	test("a month read at a start of April draws its strip from April to March", () => {
		const run = aprilRun()
		setEntry(requestOf(2026, 4), { status: "done", read: { argv: ARGV, ok: true, data: run } })
		const body = renderSpan(run, "month", "2026-06", "base", 4)
		const names = [...body.matchAll(/>([A-Z][a-z]{2})<\/span>/g)].map((match) => match[1])
		expect(names.slice(0, 12)).toEqual([
			"Apr",
			"May",
			"Jun",
			"Jul",
			"Aug",
			"Sep",
			"Oct",
			"Nov",
			"Dec",
			"Jan",
			"Feb",
			"Mar",
		])
		expect(body).toContain("Cash flow, Jun 2026")
	})

	test("Month view never serves another year from a held read", () => {
		setEntry(requestOf(2030), { status: "done", read: read2030 })
		expect(renderSpan(demoRun("base"), "month", "2031-06", "base", 1)).toContain(
			"Reading the year that holds Jun 2031…",
		)
	})
})
