import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import { coupleBody } from "../lib/edit/setup-couple-fixtures.test-support"
import { haveSnapshot } from "../lib/view/start/have-fixtures.test-support"
import { editSession } from "./edit.svelte.js"
import { replaceSnapshot } from "./snapshot.svelte.js"
import { startHave } from "./start-have.svelte.js"
import { addHaveRow, setHaveOwner, setHaveRow } from "./start-have-actions"

const BODY = coupleBody({
	accountOwners: [],
	pot: [],
	tax: null,
	costs: [],
	incomes: [
		{
			id: "in-1",
			label: "Salary",
			amount: "30000",
			frequency: "monthly",
			earned: true,
			owner: "me",
		},
	],
})

const BANK = {
	id: "01a22d16-ac9e-70fa-9605-93382313e302",
	name: "Bangkok Bank",
	type: "asset" as const,
	amount: "120000.00",
}
const LOAN = {
	id: "01a22d16-ac9e-70fa-9605-93382313e303",
	name: "Car loan",
	type: "liability" as const,
	amount: "300000.00",
}

const START = haveSnapshot(BODY, [], "0.00")
const ADDED = haveSnapshot(BODY, [BANK, LOAN], "420000.00")

const realFetch = globalThis.fetch
let posted: {
	kind?: string
	accounts?: readonly { name: string; type?: string; currency?: string; value?: string }[]
	accountOwners?: readonly { account: string; person: string }[]
}[] = []
let answers: unknown[] = []

beforeEach(() => {
	setTestUrl("http://127.0.0.1/start/have/")
	replaceSnapshot(START)
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startHave.reset()
	navigations.length = 0
	posted = []
	answers = []
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		posted.push(init?.body === undefined ? {} : JSON.parse(String(init.body)))
		const answer = answers[Math.min(posted.length - 1, answers.length - 1)]
		return Response.json(answer)
	}) as unknown as typeof fetch
})

afterEach(() => {
	globalThis.fetch = realFetch
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
	startHave.reset()
})

/** Fills the opening Bank row, adds the car loan, and names the owners as the browser check does. */
function fillRows(snapshot = START): void {
	setHaveRow(startHave, snapshot, "have-1", {
		name: "Bangkok Bank",
		value: "120000",
		owner: "partner",
	})
	const key = addHaveRow(startHave, snapshot, "loan")
	setHaveRow(startHave, snapshot, key, {
		name: "Car loan",
		value: "300000",
		owner: "shared",
	})
}

describe("step Have & owe's save", () => {
	// A save that sends save-setup first, or keys owners by name, fails here.
	test("posts add-accounts, then save-setup with the ledger ids", async () => {
		answers = [
			{ ok: true, snapshot: ADDED },
			{ ok: true, snapshot: ADDED },
		]
		fillRows()
		await startHave.save(START)
		expect(posted.map((body) => body.kind)).toEqual(["add-accounts", "save-setup"])
		expect(posted[0]?.accounts?.map((row) => row.name)).toEqual(["Bangkok Bank", "Car loan"])
		expect(posted[1]?.accountOwners).toEqual([
			{ account: BANK.id, person: "partner" },
			{ account: LOAN.id, person: "shared" },
		])
		expect(navigations).toContain("/start/tax/")
	})

	// A save that carries on to save-setup after the refusal fails the single call.
	test("posts nothing more when add-accounts is refused", async () => {
		answers = [
			{
				ok: false,
				error: {
					code: "account_name_taken",
					exitCode: 2,
					message: "That name is taken.",
					path: "document.accounts.1.name",
				},
			},
		]
		fillRows()
		await startHave.save(START)
		expect(posted.map((body) => body.kind)).toEqual(["add-accounts"])
		expect(startHave.refusal?.row).toBe("have-1")
		expect(startHave.refusal?.field).toBe("name")
		expect(navigations).toEqual([])
	})

	// Keeping the rows makes the retry post add-accounts again; losing the owners empties the save's owners.
	test("after a save-setup refusal drops the rows and the retry sends only the save", async () => {
		const busy = {
			ok: false,
			error: { code: "database_busy", exitCode: 2, message: "Busy." },
		}
		answers = [{ ok: true, snapshot: ADDED }, busy, { ok: true, snapshot: ADDED }]
		fillRows()
		await startHave.save(START)
		expect(posted.map((body) => body.kind)).toEqual(["add-accounts", "save-setup"])
		expect(startHave.answersOf(ADDED).rows).toEqual([])
		expect(startHave.answersOf(ADDED).listed.map((row) => row.owner)).toEqual(["partner", "shared"])
		await startHave.save(ADDED)
		expect(posted.map((body) => body.kind)).toEqual(["add-accounts", "save-setup", "save-setup"])
		expect(posted[2]?.accountOwners).toEqual([
			{ account: BANK.id, person: "partner" },
			{ account: LOAN.id, person: "shared" },
		])
	})

	// Sending add-accounts when no row was added fails the single call.
	test("keeps a listed Account's owner change without a new row", async () => {
		const withAccount = haveSnapshot(BODY, [BANK], "120000.00")
		replaceSnapshot(withAccount)
		answers = [{ ok: true, snapshot: withAccount }]
		setHaveOwner(startHave, withAccount, BANK.id, "partner")
		await startHave.save(withAccount)
		expect(posted.map((body) => body.kind)).toEqual(["save-setup"])
		expect(posted[0]?.accountOwners).toEqual([{ account: BANK.id, person: "partner" }])
	})

	// A placeholder sent on an untouched form makes the single call fail.
	test("sends no add-accounts for the untouched Bank account prompt", async () => {
		answers = [{ ok: true, snapshot: START }]
		await startHave.save(START)
		expect(posted.map((body) => body.kind)).toEqual(["save-setup"])
	})

	// The prompt's empty state being sent fails the account count.
	test("sends the Bank account prompt once its value is typed, 0 included", async () => {
		answers = [
			{ ok: true, snapshot: ADDED },
			{ ok: true, snapshot: ADDED },
		]
		setHaveRow(startHave, START, "have-1", { value: "0" })
		await startHave.save(START)
		expect(posted.map((body) => body.kind)).toEqual(["add-accounts", "save-setup"])
		expect(posted[0]?.accounts).toEqual([
			{ name: "Bank account", type: "asset", currency: "THB", value: "0" },
		])
	})

	// A save that carries on after a rebase-less add writes an Account and then keys no owner.
	test("an add that landed unread is adopted from the next Snapshot, which then sends only the save", async () => {
		answers = [
			{
				ok: false,
				error: {
					code: "written_reread_failed",
					exitCode: 1,
					message: "Saved, but the page could not show it.",
				},
			},
		]
		fillRows()
		await startHave.save(START)
		expect(posted.map((body) => body.kind)).toEqual(["add-accounts"])
		replaceSnapshot(ADDED)
		expect(startHave.answersOf(ADDED).rows).toEqual([])
		expect(startHave.answersOf(ADDED).listed.map((row) => row.owner)).toEqual(["partner", "shared"])
		answers = [{ ok: true, snapshot: ADDED }]
		await startHave.save(ADDED)
		expect(posted.map((body) => body.kind)).toEqual(["add-accounts", "save-setup"])
		expect(posted[1]?.accountOwners).toEqual([
			{ account: BANK.id, person: "partner" },
			{ account: LOAN.id, person: "shared" },
		])
	})
})
