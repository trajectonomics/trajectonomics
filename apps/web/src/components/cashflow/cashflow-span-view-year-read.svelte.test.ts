import { afterEach, describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../../lib/contract"
import { reportingRunFixture } from "../../lib/view/cashflow/fixtures.test-support"
import {
	demoRun,
	reading,
	renderSpan,
	requestOf,
	resetReads,
	setEntry,
} from "./cashflow-read.test-support"
import { ARGV } from "./cashflow-view.test-support"

afterEach(resetReads)

/** The fixture's first Reporting year restated as the April 2026 to March 2027 year the CLI reads at start 4. */
function aprilYear(): ProjectionRun {
	const run = structuredClone(reportingRunFixture({ yearStart: 4 }))
	for (const table of run.tables) {
		if (table.name !== "cashflowYearTotals") continue
		for (const row of table.rows) {
			row.from = "2026-04-01"
			row.to = "2027-03-31"
			row.partial = false
		}
	}
	return run
}

/** The fixture's Reporting years restated as the April-to-March years a read at start 4 states. */
function laterYears(): ProjectionRun {
	const run = structuredClone(reportingRunFixture({ yearStart: 4 }))
	for (const table of run.tables) {
		if (table.name !== "cashflowYearTotals" && table.name !== "cashflowYears") continue
		for (const row of table.rows) {
			if (row.year === 2026) {
				row.year = 2028
				row.from = "2028-04-01"
				row.to = "2029-03-31"
			} else {
				row.year = 2029
				row.from = "2029-04-01"
				row.to = "2030-03-31"
			}
			row.partial = false
		}
	}
	return run
}

describe("CashFlowSpanView in Year view with a year start of April", () => {
	test("a live read that has not answered shows the status", () => {
		setEntry(requestOf(2026, 4), { status: "loading" })
		const body = renderSpan(demoRun("base"), "year", "2026-11", "base", 4)
		expect(body).toContain('role="status"')
		expect(body).toContain(reading("2026-11"))
		expect(body).not.toContain("data-focus-heading")
	})

	test("a finished read draws its Reporting year, not the Snapshot's calendar year", () => {
		setEntry(requestOf(2026, 4), {
			status: "done",
			read: { argv: ARGV, ok: true, data: aprilYear() },
		})
		const body = renderSpan(demoRun("base"), "year", "2026-11", "base", 4)
		expect(body).toContain("Where does your money go in Apr 2026 to Mar 2027?")
		expect(body).toContain("1 Apr 2026 to 31 Mar 2027.")
		expect(body).toContain("Each line of the year, with the total of its section")
		expect(body).not.toContain("Where does your money go in 2026?")
	})

	test("a finished read of another year serves a later year without a read of its own", () => {
		setEntry(requestOf(2026, 4), {
			status: "done",
			read: { argv: ARGV, ok: true, data: laterYears() },
		})
		const body = renderSpan(demoRun("base"), "year", "2028-06", "base", 4)
		expect(body).toContain("Where does your money go in Apr 2028 to Mar 2029?")
		expect(body).not.toContain("Reading the year that holds Jun 2028…")
		expect(body).not.toContain("Waiting for openretire…")
	})
})

describe("a Cash flow view reading October 2026 at a year start of April", () => {
	// Both views ask for the Reporting year holding the month viewed: 2026 for Oct and for the skipped Nov.
	test("Year view names the month it views", () => {
		const body = renderSpan(demoRun("base"), "year", "2026-10", "base", 4)
		expect(body).toContain(reading("2026-10"))
		expect(body).not.toContain("Where does your money go")
	})

	test("Month view skips the empty As-of month and names Nov 2026", () => {
		const body = renderSpan(demoRun("base"), "month", "2026-10", "base", 4)
		expect(body).toContain(reading("2026-11"))
		expect(body).not.toContain("Where does your money go")
	})
})
