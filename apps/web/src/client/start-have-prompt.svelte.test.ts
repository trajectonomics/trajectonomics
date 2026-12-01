/** The Bank account prompt of step Have & owe, and what a save does with a row it does not send. */
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { setTestUrl } from "../../scripts/svelte/app-stub"
import { coupleBody } from "../lib/edit/setup-couple-fixtures.test-support"
import { haveSnapshot } from "../lib/view/start/have-fixtures.test-support"
import { HAVE_WORDS } from "../lib/view/start/have-words"
import { editSession } from "./edit.svelte.js"
import { replaceSnapshot } from "./snapshot.svelte.js"
import { startHave } from "./start-have.svelte.js"
import { addHaveRow, setHaveRow } from "./start-have-actions"

const BODY = coupleBody({ accountOwners: [], pot: [], tax: null })
const BANK = {
	id: "01a22d16-ac9e-70fa-9605-93382313e302",
	name: "Bank account",
	type: "asset" as const,
	amount: "5000.00",
}
const START = haveSnapshot(BODY, [], "0.00")
const ADDED = haveSnapshot(BODY, [BANK], "5000.00")
const RENAMED = haveSnapshot(BODY, [{ ...BANK, name: "KBank" }], "5000.00")
const BUSY = { code: "database_busy", exitCode: 2, message: "Busy." }
/** A re-read whose accounts read failed, so it lists no Account. */
const UNLISTED = {
	...ADDED,
	reads: {
		...ADDED.reads,
		accounts: { argv: ["account", "list", "--json"], ok: false as const, error: BUSY },
	},
}
const SAVED = { ok: true, snapshot: ADDED }

const realFetch = globalThis.fetch
let posted: { kind?: string; accounts?: unknown; accountOwners?: unknown }[] = []
let answers: unknown[] = []

beforeEach(() => {
	setTestUrl("http://127.0.0.1/start/have/")
	replaceSnapshot(START)
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startHave.reset()
	posted = []
	answers = []
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		posted.push(init?.body === undefined ? {} : JSON.parse(String(init.body)))
		return Response.json(answers[Math.min(posted.length - 1, answers.length - 1)])
	}) as unknown as typeof fetch
})

afterEach(() => {
	globalThis.fetch = realFetch
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
	startHave.reset()
})

/** Adds a row from a tile and names it "Bank account", as the prompt is already named. */
function addSecondBankAccount(tile: "bank" | "cash", owner: "me" | "partner"): void {
	const key = addHaveRow(startHave, START, tile)
	setHaveRow(startHave, START, key, { name: "Bank account", value: "5000", owner })
}

describe("the Bank account prompt", () => {
	// Reading "untouched" as "no readable amount" drops the typed text and opens Tax with no Account.
	test("blocks Next on a typed amount it cannot read, and posts nothing", async () => {
		answers = [{ ok: true, snapshot: START }]
		setHaveRow(startHave, START, "have-1", { value: "12000,50" })
		await startHave.save(START)
		expect(posted).toEqual([])
		expect(startHave.problems.get("have-1")).toEqual({ value: HAVE_WORDS.haveValueFormat })
	})

	// Reading the unsent prompt's owner stores the added Account as the partner's.
	test("left empty, gives its owner to no Account of the same name", async () => {
		answers = [SAVED, SAVED]
		setHaveRow(startHave, START, "have-1", { owner: "partner" })
		addSecondBankAccount("cash", "me")
		await startHave.save(START)
		expect(posted.map((body) => body.kind)).toEqual(["add-accounts", "save-setup"])
		expect(posted[0]?.accounts).toEqual([
			{ name: "Bank account", type: "asset", currency: "THB", value: "5000" },
		])
		// The holder's own Account is stated by omission.
		expect(posted[1]?.accountOwners).toEqual([])
	})

	// Reconciling the unsent prompt carries its owner first, so the retry forgets the partner.
	test("left empty, keeps the added row's owner through a refused save and its retry", async () => {
		answers = [SAVED, { ok: false, error: BUSY }, SAVED]
		addSecondBankAccount("bank", "partner")
		await startHave.save(START)
		await startHave.save(ADDED)
		expect(posted.map((body) => body.kind)).toEqual(["add-accounts", "save-setup", "save-setup"])
		expect(posted[2]?.accountOwners).toEqual([{ account: BANK.id, person: "partner" }])
	})
})

describe("the reconcile right after an add", () => {
	// Without it only a later read adopts the draft, and none here lists the Account under the draft's name.
	test("drops the draft and carries its owner from the add's own Snapshot", async () => {
		answers = [SAVED, { ok: false, error: BUSY, snapshot: UNLISTED }]
		setHaveRow(startHave, START, "have-1", { value: "5000", owner: "partner" })
		await startHave.save(START)
		expect(startHave.answersOf(UNLISTED).rows).toEqual([])
		expect(startHave.answersOf(RENAMED).rows).toEqual([])
		expect(startHave.answersOf(RENAMED).listed.map((row) => row.owner)).toEqual(["partner"])
	})
})
