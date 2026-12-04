import { afterEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { reportingRunFixture } from "../../lib/view/cashflow/fixtures.test-support"
import { baselineRun } from "../../lib/view/what-if/baseline"
import { DEMO, demoLens } from "../../lib/view/what-if/fixtures.test-support"
import {
	demoRead,
	demoRun,
	requestOf,
	resetReads,
	setEntry,
} from "../cashflow/cashflow-read.test-support"
import CashFlowWhatIf from "./CashFlowWhatIf.svelte"

const HOW_TO_READ = "The what-if value is the main figure"

afterEach(resetReads)

function panel(
	lens: ReturnType<typeof demoLens>,
	month: string,
	yearStart = 1,
	view: "year" | "month" = "year",
): string {
	return render(CashFlowWhatIf, {
		props: { lens, baseline: baselineRun(DEMO, "base"), month, yearStart, view },
	}).body
}

/** The Demo's As-of moved to 31 Dec 2026, with December's lines empty so Month view skips to Jan 2027. */
function yearEnd(): ReturnType<typeof demoRun> {
	const run = structuredClone(demoRun("base"))
	run.asOf = "2026-12-31"
	run.tables = run.tables.map((table) =>
		table.name === "cashflowMonths"
			? { ...table, rows: table.rows.filter((row) => row.month !== "2026-12") }
			: table,
	)
	return run
}

describe("the Cash flow What-if panel's three cases", () => {
	test("a year both runs state is compared, the baseline's figures beside the what-if's", () => {
		const body = panel(demoLens(), "2027-10")
		expect(body).toContain("The cash flow of 2027 with the session's changes.")
		expect(body).toContain(HOW_TO_READ)
		expect(body).not.toContain("No such year")
	})

	test("a year the what-if does not state names its first year, and shows no figures", () => {
		const body = panel({ ...demoLens(), run: reportingRunFixture() }, "2030-06")
		expect(body).toContain("This year is not in the what-if, and its first year is 2026.")
		expect(body).not.toContain(HOW_TO_READ)
		expect(body).not.toContain("money in")
	})

	test("a what-if with no run draws no panel", () => {
		expect(panel({ ...demoLens(), run: null }, "2027-10")).not.toContain("What-if on")
	})

	test("a year-end skip compares the Snapshot's span, not a done read of another year", async () => {
		setEntry(requestOf(2027), { status: "done", read: await demoRead("base", 2027) })
		const body = render(CashFlowWhatIf, {
			props: {
				lens: demoLens(),
				baseline: yearEnd(),
				month: "2026-12",
				view: "month",
				yearStart: 1,
			},
		}).body
		expect(body).toContain("This what-if compares calendar years, and the months of 2026.")
		expect(body).not.toContain(HOW_TO_READ)
		expect(body).not.toContain("money in")
	})
})

describe("the Cash flow What-if panel with a year start of April", () => {
	test("Year view says the what-if compares years that start in January, and shows no figures", () => {
		const body = panel(demoLens(), "2027-10", 4)
		expect(body).toContain("This what-if compares years that start in January, not April.")
		expect(body).not.toContain(HOW_TO_READ)
	})

	test("Month view still compares the month the Snapshot states", () => {
		const body = panel(demoLens(), "2026-11", 4, "month")
		expect(body).toContain("The cash flow of Nov 2026 with the session's changes.")
		expect(body).toContain(HOW_TO_READ)
	})
})
