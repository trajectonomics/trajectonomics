import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { openDemoSession, useSessionHooks } from "../../client/what-if.test-support"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import CashFlowView from "../cashflow/CashFlowView.svelte"

useSessionHooks()

/** The What-if panel's intro on the Cash flow page, for a viewing month. */
function introAt(month: string, view: "year" | "month" = "year"): string {
	const body = render(CashFlowView, {
		props: {
			names: DEMO.params.scenarios,
			projections: DEMO.reads.projections,
			scenario: "base",
			month,
			view,
		},
	}).body
	return body.match(/The cash flow of [^<]* with the session's changes\./)?.[0] ?? ""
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
})
