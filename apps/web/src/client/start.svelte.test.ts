import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test"
import { EDIT_PATH, REREAD_PATH } from "../lib/edit/guard"
import { emptyLedger } from "../lib/view/start/fixtures.test-support"
import type { TakenName } from "../lib/view/start/form"
import { LOADING } from "../lib/view/state"
import { snapshotLoader } from "./browser"
import { editSession } from "./edit.svelte.js"
import { startSession } from "./start.svelte.js"
import { realFetch } from "./what-if.test-support"

const AS_OF = "2026-11-30"
const SAVED = { ok: true, snapshot: emptyLedger() }
const TAKEN: readonly TakenName[] = [{ name: "Cash", archived: false }]

/** Every request a test's fake server was sent. */
const sent: { url: string; body: unknown }[] = []

/** A fake server whose every answer is the given JSON. */
function answerWith(value: unknown): void {
	answerInOrder([value])
}

/** A fake server that answers the requests in order, repeating the last answer. */
function answerInOrder(values: readonly unknown[]): void {
	let index = 0
	globalThis.fetch = (async (url: string, init?: { body?: string }) => {
		sent.push({ url, body: init?.body === undefined ? null : JSON.parse(init.body) })
		const value = values[Math.min(index, values.length - 1)]
		index += 1
		return new Response(JSON.stringify(value))
	}) as unknown as typeof fetch
}

/** Opens the Bank tile with the name and value given. */
function fill(name = "Savings", value = "250000"): void {
	startSession.choose("bank", [])
	startSession.setName(name)
	startSession.setValue(value)
}

beforeEach(() => {
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startSession.reset()
	startSession.accountsSeen = false
	sent.length = 0
})

afterEach(() => {
	globalThis.fetch = realFetch
	editSession.token = null
	editSession.clear()
	editSession.savedUnread = false
})

afterAll(() => snapshotLoader.replace(LOADING))

describe("adding one account", () => {
	test("sends the one row the form checked, at the As-of date", async () => {
		answerWith(SAVED)
		fill()
		expect(await startSession.add(AS_OF, [])).toBe("added")
		expect(sent).toHaveLength(1)
		expect(sent[0]?.body).toEqual({
			kind: "add-accounts",
			date: AS_OF,
			accounts: [{ name: "Savings", type: "asset", currency: "THB", value: "250000" }],
		})
		expect(startSession.added).toBe("Savings")
		expect(startSession.tile).toBeNull()
		expect(startSession.problems).toEqual({})
	})

	test("sends nothing for an invalid draft", async () => {
		answerWith(SAVED)
		fill("Savings", "")
		expect(await startSession.add(AS_OF, [])).toBe("invalid")
		expect(sent).toEqual([])
		expect(startSession.problems.value).toBe("Enter what it is worth. 0 is fine.")
		expect(startSession.tile).toBe("bank")
	})

	test("sends nothing for a name the ledger holds", async () => {
		answerWith(SAVED)
		fill("Cash", "1")
		expect(await startSession.add(AS_OF, TAKEN)).toBe("invalid")
		expect(sent).toEqual([])
		expect(startSession.problems.name).toBe("You already have Cash. Pick another name.")
	})

	test("keeps the draft when the CLI refuses it at a field", async () => {
		answerWith({
			ok: false,
			error: {
				code: "account_name_taken",
				exitCode: 2,
				message: "That name is taken.",
				hint: "Pick another name.",
				path: "document.accounts.1.name",
			},
		})
		fill()
		expect(await startSession.add(AS_OF, [])).toBe("refused")
		expect(startSession.refusal?.field).toBe("name")
		expect(startSession.refusal?.message).toBe("That name is taken.")
		expect(startSession.name).toBe("Savings")
		expect(startSession.tile).toBe("bank")
		expect(editSession.error).toBeNull()
		expect(editSession.failure).toBeNull()
	})

	test("leaves added null when the write landed unread, and ignores the next add", async () => {
		answerWith({
			ok: false,
			error: { code: "written_reread_failed", exitCode: 1, message: "Saved." },
		})
		fill()
		expect(await startSession.add(AS_OF, [])).toBe("added")
		expect(editSession.savedUnread).toBe(true)
		expect(startSession.added).toBeNull()
		expect(startSession.tile).toBeNull()
		fill("Salary", "1")
		expect(await startSession.add(AS_OF, [])).toBe("ignored")
		expect(sent).toHaveLength(1)
	})
})

describe("making the ledger", () => {
	test("reads the Snapshot again when another process made the ledger first", async () => {
		answerInOrder([
			{ ok: false, error: { code: "ledger_exists", exitCode: 2, message: "It exists." } },
			SAVED,
		])
		await startSession.createLedger()
		expect(sent.map((request) => request.url)).toEqual([EDIT_PATH, REREAD_PATH])
		expect(startSession.refusal).toBeNull()
	})

	test("says why when the re-read after ledger_exists fails", async () => {
		answerInOrder([
			{ ok: false, error: { code: "ledger_exists", exitCode: 2, message: "It exists." } },
			{ ok: false, error: { code: "database_busy", exitCode: 3, message: "Busy." } },
		])
		await startSession.createLedger()
		expect(startSession.refusal?.message).toBe("Busy.")
	})

	test("does nothing without a token, for an Add as well", async () => {
		editSession.token = null
		await startSession.createLedger()
		fill()
		expect(await startSession.add(AS_OF, [])).toBe("ignored")
		expect(sent).toEqual([])
	})
})

test("choosing toggles a tile, and reset forgets the draft but not the visit", () => {
	startSession.accountsSeen = true
	startSession.choose("bank", [])
	expect(startSession.name).toBe("Bank account")
	startSession.choose("bank", [])
	expect(startSession.tile).toBeNull()
	startSession.choose("cash", [])
	expect(startSession.name).toBe("Cash")
	startSession.added = "Cash"
	startSession.reset()
	expect(startSession.tile).toBeNull()
	expect(startSession.added).toBeNull()
	expect(startSession.accountsSeen).toBe(true)
})
