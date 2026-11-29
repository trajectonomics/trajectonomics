import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { openDemoSession, useSessionHooks } from "../../client/what-if.test-support"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import CashFlowView from "../cashflow/CashFlowView.svelte"

useSessionHooks()

function viewBody(month: string, view: "year" | "month" = "year", yearStart = 1): string {
	return render(CashFlowView, {
		props: {
			names: DEMO.params.scenarios,
			projections: DEMO.reads.projections,
			scenario: "base",
			month,
			view,
			yearStart,
		},
	}).body
}

/** The What-if panel's intro on the Cash flow page, for a viewing month. */
function introAt(month: string, view: "year" | "month" = "year"): string {
	return (
		viewBody(month, view).match(/The cash flow of [^<]* with the session's changes\./)?.[0] ?? ""
	)
}

describe("the Cash flow What-if panel", () => {
	test("names the Reporting year that holds the viewing month, not the As-of month's", async () => {
		await openDemoSession()
		expect(introAt("2026-10")).toBe("The cash flow of 2026 with the session's changes.")
		expect(introAt("2027-10")).toBe("The cash flow of 2027 with the session's changes.")
	})

	test("names the Reporting month, not its year, in Month view", async () => {
		await openDemoSession()
		expect(introAt("2026-10", "month")).toBe(
			"The cash flow of Nov 2026 with the session's changes.",
		)
	})

	test("CashFlowView hands its year start to the What-if panel", async () => {
		await openDemoSession()
		const body = viewBody("2026-10", "year", 4)
		expect(body).toContain("This what-if compares calendar years, and the months of 2026.")
		expect(body).not.toContain("The cash flow of 2026 with the session's changes.")
	})
})
