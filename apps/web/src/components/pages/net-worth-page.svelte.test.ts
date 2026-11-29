import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { pnlMonths } from "../../client/pnl-months.svelte"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { openDemoSession, useSessionHooks } from "../../client/what-if.test-support"
import { LOADING } from "../../lib/view/state"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import Route from "../../routes/net-worth/+page.svelte"
import NetWorthPage from "./NetWorthPage.svelte"

useSessionHooks()

// The Snapshot store and the address are shared by every test file in the process, so they are put back.
afterAll(() => {
	snapshotLoader.replace(LOADING)
	pnlMonths.clear()
	setTestUrl("http://127.0.0.1/")
})

beforeEach(() => {
	replaceSnapshot(DEMO)
	pnlMonths.clear()
	// The tab has read the two months these checks open; the view model needs no live server in a render test.
	const read = DEMO.reads.pnl
	pnlMonths.entries = {
		"2026-10": { status: "done", read },
		"2025-06": { status: "done", read },
	}
	setTestUrl("http://127.0.0.1/net-worth/?scenario=base")
})

/** The page, handed the month its route would read from `?at=`. */
function page(at: string, name = "base"): string {
	return render(NetWorthPage, { props: { scenario: name, at } }).body
}

describe("the Net worth page at each viewing month", () => {
	test("today shows the P&L to date and the value sheet", () => {
		const body = page("")
		expect(body).toContain("P&amp;L, Oct 2026 to date")
		expect(body).toContain("Record today's values")
		expect(body).toContain("You own")
		expect(body).toContain("You owe")
	})

	test("a past month shows that month's P&L and month-end's composition, and marks its row", () => {
		const body = page("2025-06")
		expect(body).toContain("462k THB as of 30 Jun 2025")
		expect(body).toContain("P&amp;L, Jun 2025")
		expect(body).toContain("Income less expenses")
		expect(body).toContain("You own")
		expect(body).toContain("You owe")
		expect(body).toContain("Fund")
		expect(body).not.toContain("Record today's values")
		expect(body).not.toContain("The history uses")
		expect(body.match(/aria-current="date"/g)).toHaveLength(1)
	})

	test("a future month shows the figure, the P&L note and the plan-year end's Accounts", () => {
		const body = page("2030-07")
		expect(body).toContain("P&amp;L, Jul 2030")
		expect(body).toContain("No ledger figures for a future month.")
		expect(body).toContain("3.44M THB on 31 Jul 2030")
		expect(body).toContain(
			"Your accounts at 31 Oct 2030, the end of the plan year that holds Jul 2030, in the plan base.",
		)
		expect(body).toContain("Assets")
		expect(body).toContain("Debts")
		expect(body).toContain("863,179.20")
		expect(body).not.toContain("Accounts are shown up to today.")
		expect(body).not.toContain("Income less expenses")
	})

	test("a month before the ledger starts reads as the first month the page shows, card and all", () => {
		replaceSnapshot({ ...DEMO, params: { ...DEMO.params, historyDates: [] } })
		const body = page("2025-06")
		expect(body).toContain("P&amp;L, Oct 2026 to date")
		expect(body).not.toContain("P&amp;L, Jun 2025")
	})

	test("a plan that ran out shows its label and no figure", () => {
		const body = page("2053-03", "retire-early")
		expect(body).toContain("The plan retire-early runs out on 1 Feb 2053.")
		expect(body).not.toContain("data-focus-answer")
	})

	test("a month no figure states shows the notice", () => {
		replaceSnapshot({ ...DEMO, reads: { ...DEMO.reads, monthly: {} } })
		expect(page("2030-06")).toContain("This plan has no month-by-month figures.")
	})
})

test("the route hands ?at= to the page", () => {
	setTestUrl("http://127.0.0.1/net-worth/?scenario=base&at=2025-06")
	const body = render(Route, {}).body
	expect(body).toContain("462k THB as of 30 Jun 2025")
})

test("a past and a future month keep the What-if panel", async () => {
	await openDemoSession()
	for (const at of ["2025-06", "2030-06"]) {
		expect(page(at)).toContain("What-if on base")
	}
})
