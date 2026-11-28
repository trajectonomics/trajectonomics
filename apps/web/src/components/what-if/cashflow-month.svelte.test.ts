import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { openDemoSession, useSessionHooks } from "../../client/what-if.test-support"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import CashFlowView from "../cashflow/CashFlowView.svelte"

useSessionHooks()

/** The What-if panel's intro on the Cash flow page, for a viewing month. */
function introAt(month: string): string {
	const body = render(CashFlowView, {
		props: {
			names: DEMO.params.scenarios,
			projections: DEMO.reads.projections,
			scenario: "base",
			month,
		},
	}).body
	return body.match(/The cash flow of ([^<]*) with the session's changes\./)?.[1] ?? ""
}

describe("the Cash flow What-if panel", () => {
	test("names the roll-up that holds the viewing month, not the As-of month's", async () => {
		await openDemoSession()
		expect(introAt("2026-10")).toStartWith("31 Oct 2026 to 30 Oct 2027")
		expect(introAt("2027-10")).toStartWith("31 Oct 2027 to 30 Oct 2028")
	})
})
