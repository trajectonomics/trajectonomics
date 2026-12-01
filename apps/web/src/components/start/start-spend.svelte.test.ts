import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { startSpend } from "../../client/start-spend.svelte.js"
import { addFree, removeFree, setCategory, setFree } from "../../client/start-spend-actions"
import { spendBodyOf, spendChanged } from "../../client/start-spend-answers"
import { coupleBody } from "../../lib/edit/setup-couple-fixtures.test-support"
import { setupBody } from "../../lib/edit/setup-fixtures.test-support"
import { setupHousehold } from "../../lib/edit/setup-household"
import { setupRefusal } from "../../lib/edit/setup-refusal"
import { reportingRunFixture } from "../../lib/view/cashflow/reporting-fixtures.test-support"
import { planLedger } from "../../lib/view/start/route-fixtures.test-support"
import { spendWrittenOf } from "../../lib/view/start/spend-body"
import { setupFixtures } from "../../lib/view/start/spend-fixtures.test-support"
import { LOADING } from "../../lib/view/state"
import StartSpendingPage from "../pages/StartSpendingPage.svelte"

const SINGLE = planLedger({
	parts: {
		household: setupHousehold(
			setupBody({
				costs: [],
				incomes: [],
				accountOwners: [],
				pot: [],
				tax: null,
				stopAge: null,
			}),
		),
	},
})
const COUPLE = planLedger({
	parts: { household: setupHousehold(coupleBody({ costs: [], incomes: [] })) },
})
const PARENT = planLedger({
	parts: {
		household: setupHousehold(
			coupleBody({
				costs: [],
				incomes: [],
				people: [
					...coupleBody().people,
					{
						id: "dep-2",
						name: "Som",
						role: "dependent",
						relation: "parent",
						born: "1958-02",
						lifeExpectancy: 85,
					},
				],
			}),
		),
	},
})

/** A Snapshot whose "My plan" read carries the Cash flow Reporting years, so the page can show the after-save figures. */
function projected() {
	const base = planLedger()
	return {
		...base,
		reads: {
			...base.reads,
			projections: { "My plan": { argv: [], ok: true as const, data: reportingRunFixture() } },
		},
	}
}

const page = (): string => render(StartSpendingPage).body
const realFetch = globalThis.fetch
let calls = 0

beforeEach(() => {
	replaceSnapshot(COUPLE)
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startSpend.reset()
	calls = 0
	globalThis.fetch = (async () => {
		calls += 1
		return Response.json({ ok: true, snapshot: COUPLE })
	}) as unknown as typeof fetch
	setTestUrl("http://127.0.0.1/start/spending/")
})

afterEach(() => {
	globalThis.fetch = realFetch
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
	startSpend.reset()
})

afterAll(() => snapshotLoader.replace(LOADING))

describe("step Spending with and without a partner", () => {
	test("asks Whose and Paid by only with a partner", () => {
		replaceSnapshot(SINGLE)
		expect(page()).not.toContain("Whose?")
		expect(page()).not.toContain("Paid by")
		replaceSnapshot(COUPLE)
		expect(page()).toContain("Whose?")
		expect(page()).toContain("Paid by")
	})

	test("a child's cost ends at a selected age, and a parent's for life", () => {
		expect(page()).toContain('id="spend-dep-dep-1-age"')
		expect(page()).toContain("they turn 22")
		replaceSnapshot(PARENT)
		expect(page()).toContain("for life")
	})

	test("names an owner select for its row and a dependent's controls for the dependent", () => {
		const body = page()
		expect(body).toContain("Whose? Food")
		expect(body).toContain("Paid by Mai")
		expect(body).toContain("Until Mai")
	})

	test("shows a stored age the design does not list as its own option", () => {
		const body = coupleBody({
			costs: [
				{
					id: "out-2",
					label: "Costs for Mai",
					amount: "8000",
					frequency: "monthly",
					owner: "shared",
					until: { person: "dep-1", age: 20 },
				},
			],
		})
		replaceSnapshot(setupFixtures(body))
		expect(page()).toContain('<option value="20" selected="">they turn 20</option>')
	})

	test("an edit hides the after-save figures, and spendChanged says so", () => {
		const snapshot = projected()
		replaceSnapshot(snapshot)
		expect(page()).toContain("Spending in 2027: ฿1,500.00")
		setCategory(startSpend, snapshot, "Food", { amount: "8000" })
		expect(spendChanged(startSpend, snapshot)).toBe(true)
		expect(page()).not.toContain("Spending in 2027")
	})
})

describe("step Spending's rows", () => {
	test("+ Something else adds a row named and removed with its owner", () => {
		expect(page()).toContain("+ Something else")
		const id = addFree(startSpend, COUPLE)
		expect(page()).toContain(`id="spend-${id}-label"`)
		setFree(startSpend, COUPLE, id, { label: "Insurance", owner: "shared" })
		expect(page()).toContain('aria-label="Remove Insurance of Shared"')
		removeFree(startSpend, COUPLE, id)
		expect(page()).not.toContain(`id="spend-${id}-label"`)
	})

	test("never reuses a removed row's id", () => {
		replaceSnapshot(SINGLE)
		const first = addFree(startSpend, SINGLE)
		removeFree(startSpend, SINGLE, first)
		const second = addFree(startSpend, SINGLE)
		expect(first).toBe("out-1")
		expect(second).toBe("out-2")
	})

	test("shows a zero amount's problem on its own row and sends nothing", async () => {
		replaceSnapshot(SINGLE)
		setCategory(startSpend, SINGLE, "Food", { amount: "0" })
		await startSpend.save(SINGLE)
		expect(calls).toBe(0)
		expect(page()).toContain('id="spend-cat-1-problem"')
		expect(page()).toContain("Enter an amount above zero, or leave it empty.")
	})
})

describe("a CLI refusal on a Spending save", () => {
	test("shows on the cost row its path names, and a person's refusal above Next", () => {
		setCategory(startSpend, COUPLE, "Food", { amount: "8000" })
		const written = spendWrittenOf(spendBodyOf(startSpend, COUPLE))
		startSpend.refusal = setupRefusal(
			{
				code: "invalid_input",
				exitCode: 2,
				message: "The CLI says no.",
				path: "document.flows.0.amount",
			},
			null,
			written,
		)
		expect(page()).toContain("The CLI says no.")
		expect(page()).toContain('id="spend-cat-1-problem"')
		startSpend.refusal = setupRefusal(
			{ code: "invalid_input", exitCode: 2, message: "Person no.", path: "people.0.born" },
			null,
			written,
		)
		expect(page()).toContain("Person no.")
		expect(page()).not.toContain('id="spend-cat-1-problem"')
	})
})

describe("step Spending where a page cannot write", () => {
	test("draws the form read-only, with SavingOff and no primary", () => {
		editSession.token = null
		const body = page()
		expect(body).toContain("Saving is off here. To save, run")
		expect(body).not.toContain("+ Something else")
		expect(body).not.toContain(">Next: what you have<")
	})
})
