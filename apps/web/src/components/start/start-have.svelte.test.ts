import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { navigations, setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte.js"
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

	test("tie a refusal to the Account's select", () => {
		startHave.refusal = {
			row: SAVINGS.id,
			message: "That owner needs a partner.",
			hint: null,
			fromCli: true,
		}
		const body = page()
		expect(body).toContain(`id="have-account-${SAVINGS.id}-problem"`)
		expect(body).toContain("That owner needs a partner.")
		expect(body).toContain(
			`aria-invalid="true" aria-describedby="have-account-${SAVINGS.id}-problem"`,
		)
	})
})

describe("step Have & owe's new rows", () => {
	test("a tile adds a row with its side's value label", () => {
		addHaveRow(startHave, COUPLE, "bank")
		addHaveRow(startHave, COUPLE, "loan")
		const body = page()
		expect(body).toContain("Worth today ฿")
		expect(body).toContain("Still owed ฿")
	})

	test("opens on a Bank account prompt when the ledger has no asset", () => {
		replaceSnapshot(NO_INCOME)
		const body = page()
		expect(body).toContain('id="have-1-name"')
		expect(body).toContain('value="Bank account"')
		expect(body).toContain("Leave empty to skip.")
	})

	test("names an unnamed row's group with its place", () => {
		addHaveRow(startHave, COUPLE, "other")
		expect(page()).toContain(`<legend class="sr-only">New account 1</legend>`)
	})

	test("marks a name problem on Name alone, under its own message", () => {
		const key = addHaveRow(startHave, COUPLE, "loan")
		startHave.problems = new Map([[key, { name: "Name this account, or remove this row." }]])
		const body = page()
		expect(body).toContain(`aria-describedby="${key}-name-problem"`)
		expect(body).toContain(`id="${key}-name-problem"`)
		expect(body).not.toContain(`id="${key}-value-problem"`)
	})

	test("marks a value problem on the amount alone, under its own message", () => {
		const key = addHaveRow(startHave, COUPLE, "loan")
		startHave.problems = new Map([[key, { value: "Enter what you still owe, above zero." }]])
		const body = page()
		expect(body).toContain(`aria-describedby="${key}-value-problem"`)
		expect(body).toContain("Enter what you still owe, above zero.")
		expect(body).not.toContain(`id="${key}-name-problem"`)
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

	test("turns Next off, with the reason, when the Accounts could not be read", () => {
		const failed = {
			...COUPLE,
			reads: {
				...COUPLE.reads,
				accounts: {
					argv: ["account", "list", "--json"],
					ok: false as const,
					error: { code: "database_busy", exitCode: 2, message: "Busy." },
				},
			},
		}
		replaceSnapshot(failed)
		const body = page()
		expect(body).toContain("Your accounts could not be read.")
		expect(body).toMatch(/<button[^>]*disabled[^>]*>[^<]*Next: your tax/)
		expect(body).toContain("Skip for now")
	})
})

describe("step Have & owe's picture", () => {
	test("shows the CLI's own net worth while nothing is unsaved", () => {
		expect(page()).toContain("Net worth: ฿238,000.00")
	})

	test("hides the net worth while a change is unsaved", () => {
		addHaveRow(startHave, COUPLE, "cash")
		expect(page()).not.toContain("Net worth:")
	})
})

describe("step Have & owe's refusals", () => {
	test("a refusal on a new row draws on it, and one elsewhere above Next", () => {
		const key = addHaveRow(startHave, COUPLE, "loan")
		startHave.refusal = {
			row: key,
			field: "value",
			message: "That name is taken.",
			hint: null,
			fromCli: true,
		}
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
