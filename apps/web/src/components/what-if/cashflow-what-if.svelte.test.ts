import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { reportingRunFixture } from "../../lib/view/cashflow/fixtures.test-support"
import { baselineRun } from "../../lib/view/what-if/baseline"
import { DEMO, demoLens } from "../../lib/view/what-if/fixtures.test-support"
import CashFlowWhatIf from "./CashFlowWhatIf.svelte"

const HOW_TO_READ = "The what-if value is the main figure"

function panel(lens: ReturnType<typeof demoLens>, month: string): string {
	return render(CashFlowWhatIf, { props: { lens, baseline: baselineRun(DEMO, "base"), month } })
		.body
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
		expect(body).toContain("This what-if compares calendar years, and the months of 2026.")
		expect(body).not.toContain(HOW_TO_READ)
		expect(body).not.toContain("money in")
	})

	test("a what-if with no run draws no panel", () => {
		expect(panel({ ...demoLens(), run: null }, "2027-10")).not.toContain("What-if on")
	})
})
