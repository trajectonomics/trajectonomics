import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { demoSnapshotText } from "../../../scripts/demo-snapshot"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { type Snapshot, snapshot as snapshotSchema } from "../../lib/contract"
import { LOADING } from "../../lib/view/state"
import Route from "../../routes/check-in/+page.svelte"
import CheckInPage from "./CheckInPage.svelte"

const DEMO: Snapshot = snapshotSchema.parse(JSON.parse(await demoSnapshotText()))

function withoutAccounts(): Snapshot {
	const next = structuredClone(DEMO)
	if (!next.reads.accounts.ok) throw new Error("the Demo reads its accounts")
	next.reads.accounts = { ...next.reads.accounts, data: { accounts: [] } }
	return next
}

const page = (): string => render(CheckInPage).body

afterAll(() => {
	snapshotLoader.replace(LOADING)
	editSession.token = null
	setTestUrl("http://127.0.0.1/")
})

beforeEach(() => {
	replaceSnapshot(DEMO)
	editSession.token = null
	setTestUrl("http://127.0.0.1/check-in/?demo=1&scenario=base")
})

describe("the Check in page over the Demo Snapshot", () => {
	test("opens on today's net worth line, then each account's last balance", () => {
		const body = page()
		expect(body).toContain("Since your last check-in: as of 31 Oct 2026")
		expect(body).toContain("1.21M")
		expect(body).toContain("data-focus-visual")
		expect(body).toContain("Where each account stands")
		for (const name of ["Bank", "Fund", "Car Loan"]) expect(body).toContain(name)
		expect(body).toContain("662,300.00")
		expect(body).toContain("26 Oct 2026")
		expect(body).toContain("This month so far")
		expect(body).toContain("Profit and loss, year to date")
		expect(body).toContain("Your plan assumes")
		for (const name of ["Income", "Expenses", "Household"]) expect(body).toContain(name)
		expect(body).toContain("Now check your plan →")
		expect(body).not.toContain("undefined")
		expect(body).not.toContain("NaN")
	})

	test("reads the As-of even when the address asks for another month", () => {
		setTestUrl("http://127.0.0.1/check-in/?demo=1&at=2025-06")
		const body = render(Route).body
		expect(body).toContain("Since your last check-in: as of 31 Oct 2026")
		expect(body).not.toContain("Viewing Jun 2025")
	})

	test("asks for accounts first when the sheet is empty", () => {
		replaceSnapshot(withoutAccounts())
		const body = page()
		expect(body).toContain("Add your accounts first")
		expect(body).toContain('href="/plans/new/?demo=1&amp;scenario=base"')
		expect(body).not.toContain("Record today's values")
		expect(body).not.toContain("Bank")
	})

	test("says where to record values when this build has no Edits", () => {
		const body = page()
		expect(body).toContain("Open Trajectonomics on your own computer to record today's values.")
		expect(body).not.toContain("Record today's values →")
	})

	test("links to the Net worth form where Edits are on", () => {
		editSession.token = "t"
		setTestUrl("http://127.0.0.1/check-in/?scenario=base")
		const body = page()
		expect(body).toContain('href="/net-worth/?scenario=base"')
		expect(body).toContain("Record today's values →")
		expect(body).not.toContain("Open Trajectonomics on your own computer")
	})

	test("holds the chips back when the Snapshot holds no plan", () => {
		replaceSnapshot({ ...DEMO, params: { ...DEMO.params, scenarios: [] } })
		const body = page()
		expect(body).not.toContain("Your plan assumes")
		expect(body).not.toContain("Household")
	})
})
