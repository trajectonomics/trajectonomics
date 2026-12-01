import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { navigations, setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { startHave } from "../../client/start-have.svelte.js"
import { addHaveRow } from "../../client/start-have-actions"
import { coupleBody } from "../../lib/edit/setup-couple-fixtures.test-support"
import { setupBody } from "../../lib/edit/setup-fixtures.test-support"
import { haveSnapshot } from "../../lib/view/start/have-fixtures.test-support"
import { LOADING } from "../../lib/view/state"
import StartHavePage from "../pages/StartHavePage.svelte"

const SAVINGS = {
	id: "01a22d16-ac9e-70fa-9605-93382313e302",
	name: "Savings",
	type: "asset" as const,
	amount: "250000.00",
}
const CARD = {
	id: "01a22d16-ac9e-70fa-9605-93382313e303",
	name: "Card",
	type: "liability" as const,
	amount: "12000.00",
}

const COUPLE = haveSnapshot(
	coupleBody({
		accountOwners: [{ account: SAVINGS.id, person: "partner" }],
		pot: [],
		tax: null,
	}),
	[SAVINGS, CARD],
	"238000.00",
)
const SINGLE = haveSnapshot(
	setupBody({ accountOwners: [], incomes: [], costs: [] }),
	[SAVINGS],
	"250000.00",
)
const NO_INCOME = haveSnapshot(
	coupleBody({ accountOwners: [], incomes: [], costs: [], pot: [], tax: null }),
	[],
	"0.00",
)

const page = (): string => render(StartHavePage).body

beforeEach(() => {
	replaceSnapshot(COUPLE)
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startHave.reset()
	navigations.length = 0
	setTestUrl("http://127.0.0.1/start/have/")
})

afterEach(() => {
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
	startHave.reset()
})

afterAll(() => snapshotLoader.replace(LOADING))

describe("step Have & owe's listed Accounts", () => {
	test("show the CLI's own value, an asset and a debt", () => {
		const body = page()
		expect(body).toContain("Savings")
		expect(body).toContain("Worth today ฿250,000.00")
		expect(body).toContain("Card")
		expect(body).toContain("Still owed ฿12,000.00")
	})

	test("ask Whose only with a partner", () => {
		expect(page()).toContain("Whose?")
		expect(page()).toContain("Whose? Savings")
		replaceSnapshot(SINGLE)
		expect(page()).not.toContain("Whose?")
	})
})

describe("step Have & owe's new rows", () => {
	test("a tile adds a row with its side's value label", () => {
		addHaveRow(startHave, COUPLE, "bank")
		addHaveRow(startHave, COUPLE, "loan")
		const body = page()
		expect(body).toContain("+ Add")
		expect(body).toContain("Worth today ฿")
		expect(body).toContain("Still owed ฿")
	})

	test("opens on a Bank account row when the ledger has no asset", () => {
		replaceSnapshot(NO_INCOME)
		const body = page()
		expect(body).toContain('id="have-1-name"')
		expect(body).toContain('value="Bank account"')
	})
})

describe("step Have & owe's Next and Skip", () => {
	test("labels Next for the Tax step when an income is stored, and links Skip to it", () => {
		const body = page()
		expect(body).toContain("Next: your tax")
		expect(body).toContain('href="/start/tax/"')
		expect(body).toContain("Skip for now")
		expect(navigations).toEqual([])
	})

	test("labels Next for Stop when no income is stored", () => {
		replaceSnapshot(NO_INCOME)
		expect(page()).toContain("Next: when you stop")
		expect(page()).toContain('href="/start/stop/"')
	})
})

describe("step Have & owe's refusals", () => {
	test("a refusal on a new row draws on it, and one elsewhere above Next", () => {
		const key = addHaveRow(startHave, COUPLE, "loan")
		startHave.refusal = { row: key, message: "That name is taken.", hint: null, fromCli: true }
		expect(page()).toContain(`id="${key}-value-problem"`)
		expect(page()).toContain("That name is taken.")
		startHave.refusal = {
			row: "elsewhere",
			message: "Nothing was saved.",
			hint: null,
			fromCli: false,
		}
		const body = page()
		expect(body).not.toContain(`id="${key}-value-problem"`)
		expect(body).toContain("Nothing was saved.")
	})
})

describe("step Have & owe where a page cannot write", () => {
	test("draws the form read-only, with SavingOff and no Next", () => {
		editSession.token = null
		const body = page()
		expect(body).toContain("Saving is off here. To save, run")
		expect(body).not.toContain("Next: your tax")
		expect(body).toContain("Skip for now")
	})
})
