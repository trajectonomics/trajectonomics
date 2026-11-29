import { afterEach, describe, expect, test } from "bun:test"
import type { ProjectionRun, Read } from "../../lib/contract"
import {
	demoRead,
	demoRun,
	renderSpan,
	requestOf,
	resetReads,
	setEntry,
} from "./cashflow-read.test-support"

afterEach(resetReads)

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
})
