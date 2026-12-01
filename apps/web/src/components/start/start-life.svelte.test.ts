import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte.js"
import { coupleBody } from "../../lib/edit/setup-couple-fixtures.test-support"
import { COUPLE_TAX } from "../../lib/edit/setup-tax-fixtures.test-support"
import { account } from "../../lib/view/start/ledger-fixtures.test-support"
import { stopSnapshot } from "../../lib/view/start/stop-fixtures.test-support"
import { COUPLE_TAX_PROFILE, taxYear } from "../../lib/view/start/tax-fixtures.test-support"
import { LOADING } from "../../lib/view/state"
import StartLifePage from "../pages/StartLifePage.svelte"

/** One tax walk, so the Tax panel's figure draws from the CLI's own figures. */
const WALK = {
	assessable: "360000.00",
	expenses: "180000.00",
	allowances: "100500.00",
	taxableIncome: "79500.00",
}

/** The saved couple: a stop, an open Account and both Returns' dues. */
const SAVED = stopSnapshot(coupleBody({ stopAge: 33, tax: COUPLE_TAX }), {
	stopDate: "2036-06-30",
	tax: COUPLE_TAX_PROFILE,
	accounts: [account("a-bank", "Bank", "asset")],
	taxYears: [
		taxYear({ from: "2026-01-01", partial: true }),
		taxYear({ filer: "me", due: "475.00", walk: WALK }),
		taxYear({ filer: "partner", due: "0.00", walk: { ...WALK, assessable: "336000.00" } }),
	],
})
/** The couple with no stop yet: Your life says so. */
const EARLY = stopSnapshot(coupleBody({ tax: null }))

const page = (): string => render(StartLifePage).body

beforeEach(() => {
	replaceSnapshot(SAVED)
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	setTestUrl("http://127.0.0.1/start/life/")
})

afterEach(() => {
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
})

afterAll(() => snapshotLoader.replace(LOADING))

describe("Your life's screen", () => {
	test("heads the page, draws the stored timeline and links the Dashboard and the answers", () => {
		const body = page()
		expect(body).toContain("Your life")
		expect(body).toContain("data-life-timeline")
		expect(body).toContain("Stop at 33 · Jun 2036")
		expect(body).toContain("Open my Dashboard")
		expect(body).toContain('href="/"')
		expect(body).toContain("Change answers")
		expect(body).toContain('href="/start/you/"')
	})

	test("names each Change link by the answer it changes", () => {
		const body = page()
		for (const label of [
			"Change your stop age",
			"Change Work",
			"Change Spending",
			"Change Have &amp; owe",
			"Change Tax",
		]) {
			expect(body).toContain(`aria-label="${label}"`)
		}
	})

	test("draws the Tax panel's line, and the panels the plan has an answer for", () => {
		const body = page()
		expect(body).toContain("Tax in 2027 · Ploy ฿475 · Ton no tax")
		expect(body).toContain("Have &amp; owe")
		expect(body).toContain("Work")
		expect(body).toContain("Spending")
	})

	test("says no stop age yet, with the way to choose one, before a save", () => {
		replaceSnapshot(EARLY)
		const body = page()
		expect(body).toContain("No stop age yet.")
		expect(body).toContain("Choose when you stop")
		expect(body).toContain('href="/start/stop/"')
	})

	test("offers Change on a screen that can write, and says saving is off when it cannot", () => {
		expect(page()).not.toContain("Saving is off here.")
		editSession.token = null
		expect(page()).toContain("Saving is off here.")
	})
})
