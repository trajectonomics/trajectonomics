import { afterAll, afterEach, beforeEach, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import type { ProjectionRun } from "../../lib/contract"
import { reportingRunFixture } from "../../lib/view/cashflow/fixtures.test-support"
import { LOADING } from "../../lib/view/state"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import { requestOf, resetReads, setEntry } from "../cashflow/cashflow-read.test-support"
import { ARGV } from "../cashflow/cashflow-view.test-support"
import CashFlowPage from "./CashFlowPage.svelte"

afterAll(() => {
	snapshotLoader.replace(LOADING)
	setTestUrl("http://127.0.0.1/")
})
beforeEach(() => {
	replaceSnapshot(DEMO)
	setTestUrl("http://127.0.0.1/cash-flow/?at=2026-10")
})
afterEach(resetReads)

function page(yearStart: number, demoNote: boolean): string {
	return render(CashFlowPage, {
		props: {
			scenario: "base",
			at: "2026-10",
			onAt: () => {},
			cash: "year",
			onCash: () => {},
			yearStart,
			demoNote,
		},
	}).body
}

/** The fixture's Reporting years restated as the April 2026 to March 2027 year a read at start 4 states. */
function aprilYear(): ProjectionRun {
	const run = structuredClone(reportingRunFixture({ yearStart: 4 }))
	for (const table of run.tables) {
		if (table.name !== "cashflowYearTotals" && table.name !== "cashflowYears") continue
		for (const row of table.rows) {
			row.from = "2026-04-01"
			row.to = "2027-03-31"
			row.partial = false
		}
	}
	return run
}

test("with a note and a start of April the page says the Demo shows January and passes four through", () => {
	setEntry(requestOf(2026, 4), {
		status: "done",
		read: { argv: ARGV, ok: true, data: aprilYear() },
	})
	const body = page(4, true)
	expect(body).toContain("The demo shows years from January.")
	expect(body).toContain("Where does your money go in Apr 2026 to Mar 2027?")
})

test("without a note the page says nothing about the Demo's January years", () => {
	expect(page(1, false)).not.toContain("The demo shows years from January.")
})
