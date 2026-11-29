import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import type { ProjectionRun } from "../../lib/contract"
import { reportingRunFixture } from "../../lib/view/cashflow/fixtures.test-support"
import { NO_ITEM_NAMES } from "../../lib/view/item-names"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import CashFlowSpanView from "./CashFlowSpanView.svelte"

function demoRun(name: string): ProjectionRun {
	const read = DEMO.reads.projections[name]
	if (read === undefined || !read.ok) throw new Error(`the Demo projects ${name}`)
	return read.data
}

function renderSpan(
	run: ProjectionRun,
	view: "year" | "month",
	month: string,
	name = "base",
): string {
	return render(CashFlowSpanView, {
		props: { run, name, view, month, names: NO_ITEM_NAMES },
	}).body
}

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

	test("a year whose months the Snapshot lacks says so, with no strip or body", () => {
		const body = renderSpan(demoRun("base"), "month", "2030-06")
		expect(body).toContain("The months of 2030 are not in these figures yet.")
		expect(body).not.toContain("data-month-strip")
		expect(body).not.toContain("Each line of the month")
	})

	test("an empty month says no money moves on these days", () => {
		const body = renderSpan(reportingRunFixture(), "month", "2026-12")
		expect(body).toContain("No money moves on these days.")
		expect(body).not.toContain("Each line of the month")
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
