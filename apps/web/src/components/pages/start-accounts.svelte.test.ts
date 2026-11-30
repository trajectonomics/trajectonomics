import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { startSession } from "../../client/start.svelte.js"
import { emptyLedger, failedRead, twoAccounts } from "../../lib/view/start/fixtures.test-support"
import { BLANK_NET_WORTH, withLedger } from "../../lib/view/start/ledger-fixtures.test-support"
import { LOADING } from "../../lib/view/state"
import StartAccountsPage from "./StartAccountsPage.svelte"

const page = (): string => render(StartAccountsPage).body
const tiles = (body: string): number => (body.match(/aria-pressed="false"/g) ?? []).length

beforeEach(() => {
	replaceSnapshot(emptyLedger())
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startSession.reset()
	startSession.accountsSeen = false
	setTestUrl("http://127.0.0.1/start/accounts/")
})

afterEach(() => {
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.busy = false
	editSession.savedUnread = false
	editSession.clear()
	startSession.reset()
})

afterAll(() => snapshotLoader.replace(LOADING))

describe("the Accounts screen on an empty ledger", () => {
	test("draws no figure, the seven tiles, Skip and an outline Next", () => {
		const body = page()
		expect(body).toContain("What do you have?")
		expect(body).not.toContain("data-focus-section")
		expect(tiles(body)).toBe(7)
		expect(body).toContain("Skip for now")
		expect(body).toContain("Next: your plan")
		expect(body).not.toContain("bg-primary")
		expect(body).toContain('aria-current="step"')
	})
})

describe("the Accounts screen with two accounts", () => {
	test("draws the CLI's total and one ✓ row per open account", () => {
		replaceSnapshot(twoAccounts())
		const body = page()
		expect(body).toContain("238,000.00")
		expect(body).toContain("250,000.00")
		expect(body).toContain("−12,000.00")
		expect((body.match(/aria-label="Added"/g) ?? []).length).toBe(2)
		expect(body).not.toContain("Opening balances")
	})
})

describe("the account form", () => {
	test("names a debt's amount as still owed", () => {
		startSession.choose("card", [])
		const body = page()
		expect(body).toContain("Still owed ฿")
		expect(body).toContain('value="Credit card"')
	})

	test("turns Add off and says it is adding while the Edit runs", () => {
		startSession.choose("bank", [])
		editSession.busy = true
		const body = page()
		expect(body).toMatch(/<button[^>]*\sdisabled[^>]*>Adding…<\/button>/)
	})

	test("marks the name the client found taken", () => {
		startSession.choose("bank", [])
		startSession.problems = { name: "You already have Cash. Pick another name." }
		const body = page()
		expect(body).toContain('aria-invalid="true"')
		expect(body).toContain('aria-describedby="start-name-problem"')
		expect(body).toContain("You already have Cash. Pick another name.")
	})

	test("puts a value refusal under the value, in the CLI's words", () => {
		startSession.choose("bank", [])
		startSession.refusal = {
			field: "value",
			message: "Enter 0 or more.",
			hint: "The CLI's hint.",
			fromCli: true,
		}
		const body = page()
		expect(body).toContain('aria-describedby="start-value-problem"')
		expect(body).toContain("Enter 0 or more.")
		expect(body).toContain("data-cli")
	})

	test("says a form refusal in its alert, with the hint", () => {
		startSession.choose("bank", [])
		startSession.refusal = {
			field: null,
			message: "That is not an account.",
			hint: "Try again.",
			fromCli: false,
		}
		const body = page()
		expect(body).toContain('role="alert"')
		expect(body).toContain("That is not an account.")
		expect(body).toContain("Try again.")
	})

	test("says the account it added", () => {
		startSession.added = "Savings"
		expect(page()).toContain("Added Savings.")
	})

	test("turns Add off after a write the page could not read again", () => {
		startSession.choose("bank", [])
		editSession.savedUnread = true
		const body = page()
		expect(body).toMatch(/<button[^>]*\sdisabled[^>]*>Add<\/button>/)
	})
})

describe("a failed read", () => {
	test("shows the accounts' own failure instead of the tiles", () => {
		replaceSnapshot(failedRead("accounts"))
		const body = page()
		expect(body).toContain("Accounts could not be read")
		expect(body).not.toContain("start-tile-bank")
		expect(body).toContain("Next: your plan")
	})

	test("shows the net worth failure instead of the figure", () => {
		replaceSnapshot(failedRead("netWorth"))
		const body = page()
		expect(body).toContain("Net worth could not be read")
		expect(body).not.toContain("data-focus-section")
	})
})

test("offers the Overview alone once a plan exists", () => {
	replaceSnapshot(withLedger(emptyLedger(), [], ["base"], BLANK_NET_WORTH))
	const body = page()
	expect(body).toContain("Go to Overview")
	expect(body).not.toContain('href="/plans/new/')
	expect(body).not.toContain("Skip for now")
})
