import { afterEach, describe, expect, test } from "bun:test"
import { reportingRunFixture } from "../../lib/view/cashflow/fixtures.test-support"
import {
	demoRun,
	reading,
	renderSpan,
	requestOf,
	resetReads,
	setEntry,
} from "./cashflow-read.test-support"

afterEach(resetReads)

describe("CashFlowSpanView in Month view", () => {
	test("shows the viewed month from the Snapshot, with the skip, its span line, the strip and its lines", () => {
		const body = renderSpan(demoRun("base"), "month", "2026-10")
		expect(body).toContain("Where does your money go in Nov 2026?")
		expect(body).toContain("24.5k")
		expect(body).toContain("Oct 2026 has one day left in the plan, so this is Nov 2026.")
		expect(body).toContain("1 Nov 2026 to 30 Nov 2026.")
		expect(body).toContain("data-month-strip")
		expect(body).toContain("Each line of the month, with the total of its section")
		expect(body).toContain("Cash flow, Nov 2026")
	})

	test("an empty month from the Snapshot says no money moves on these days", () => {
		const body = renderSpan(reportingRunFixture(), "month", "2026-12")
		expect(body).toContain("No money moves on these days.")
		expect(body).not.toContain("Each line of the month")
	})

	test("a year the Snapshot lacks says it is reading that month, in a tall status box", () => {
		const body = renderSpan(demoRun("base"), "month", "2030-06")
		expect(body).toContain('role="status"')
		expect(body).toContain(reading("2030-06"))
		expect(body).toContain("min-h-[300px]")
		expect(body).not.toContain("The months of 2030 are not in these figures yet.")
		expect(body).not.toContain("data-month-strip")
	})

	test("a loading entry says the same", () => {
		setEntry(requestOf(), { status: "loading" })
		const body = renderSpan(demoRun("base"), "month", "2030-06")
		expect(body).toContain(reading("2030-06"))
		expect(body).not.toContain("data-month-strip")
	})

	test("a waiting entry says it waits for traj", () => {
		setEntry(requestOf(), { status: "waiting" })
		const body = renderSpan(demoRun("base"), "month", "2030-06")
		expect(body).toContain("Waiting for openretire…")
		expect(body).not.toContain(reading("2030-06"))
	})
})

describe("CashFlowSpanView in Year view", () => {
	test("keeps the Reporting year's focus, span line, diagram and table", () => {
		const body = renderSpan(demoRun("base"), "year", "2026-10")
		expect(body).toContain("Where does your money go in 2026?")
		expect(body).toContain("31 Oct 2026 to 31 Dec 2026, a partial year.")
		expect(body).toContain("Each line of the year, with the total of its section")
		expect(body).not.toContain("data-month-strip")
	})
})
