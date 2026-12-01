import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import { coupleBody } from "../lib/edit/setup-couple-fixtures.test-support"
import { haveSnapshot } from "../lib/view/start/have-fixtures.test-support"
import { editSession } from "./edit.svelte.js"
import { replaceSnapshot } from "./snapshot.svelte.js"
import { startHave } from "./start-have.svelte.js"
import { addHaveRow, removeHaveRow, setHaveOwner, setHaveRow } from "./start-have-actions"
import { haveChanged } from "./start-have-answers"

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
const NO_INCOME = coupleBody({ accountOwners: [], pot: [], tax: null, costs: [], incomes: [] })

const BANK = {
	id: "01a22d16-ac9e-70fa-9605-93382313e302",
	name: "Bangkok Bank",
	type: "asset" as const,
	amount: "120000.00",
}

const START = haveSnapshot(BODY, [], "0.00")
const STOP = haveSnapshot(NO_INCOME, [], "0.00")
const WITH_BANK = haveSnapshot(BODY, [BANK], "120000.00")
const CASH = {
	id: "01a22d16-ac9e-70fa-9605-93382313e304",
	name: "Cash",
	type: "asset" as const,
	amount: "5000.00",
}
const WITH_CASH = haveSnapshot(BODY, [CASH], "5000.00")
const CLOSED = haveSnapshot(
	BODY,
	[{ ...CASH, name: "Bank account", amount: "0.00", archived: true }],
	"0.00",
)
const MOVED = haveSnapshot(BODY, [BANK], "120000.00", {
	contentHash: `jcs1:sha256:${"c".repeat(64)}`,
	householdHash: `jcs1:sha256:${"d".repeat(64)}`,
})

const realFetch = globalThis.fetch
let posted: { kind?: string }[] = []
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

describe("step Have & owe's local rules", () => {
	// Skipping the local check posts add-accounts instead of nothing.
	test("blocks a new row with an empty amount before any request", async () => {
		answers = [{ ok: true, snapshot: START }]
		addHaveRow(startHave, START, "loan")
		await startHave.save(START)
		expect(posted).toEqual([])
		expect(startHave.problems.get("have-2")).toEqual({
			value: "Enter what you still owe, above zero.",
		})
	})

	// Reusing a removed row's key fails the have-3 assertion.
	test("forgets a removed row's problem and keeps the next key unique", () => {
		const key = addHaveRow(startHave, START, "cash")
		removeHaveRow(startHave, START, key)
		expect(addHaveRow(startHave, START, "cash")).toBe("have-3")
	})

	// Dropping a draft named Cash hides the clash the reviewer's browser saw instead of showing it.
	test("keeps a draft named like a listed Account and flags its name", async () => {
		replaceSnapshot(WITH_CASH)
		const key = addHaveRow(startHave, WITH_CASH, "cash")
		setHaveRow(startHave, WITH_CASH, key, { name: "Cash", value: "9000" })
		await startHave.save(WITH_CASH)
		expect(posted).toEqual([])
		expect(startHave.problems.get(key)?.name).toBe(
			"There is already an account called Cash. Pick another name.",
		)
	})

	// Checking an untouched Bank account prompt blocks Next on a name it never sends.
	test("does not block Next on an untouched Bank account prompt whose name a closed account holds", async () => {
		replaceSnapshot(CLOSED)
		answers = [{ ok: true, snapshot: CLOSED }]
		await startHave.save(CLOSED)
		expect(posted.map((body) => body.kind)).toEqual(["save-setup"])
		expect(startHave.problems.size).toBe(0)
	})

	// Saying nothing changed hides the net worth after a change; the picture test checks the render.
	test("reports a change after a new row or an owner choice", () => {
		expect(haveChanged(startHave, START)).toBe(false)
		addHaveRow(startHave, START, "cash")
		expect(haveChanged(startHave, START)).toBe(true)
		startHave.reset()
		replaceSnapshot(WITH_BANK)
		expect(haveChanged(startHave, WITH_BANK)).toBe(false)
		setHaveOwner(startHave, WITH_BANK, BANK.id, "partner")
		expect(haveChanged(startHave, WITH_BANK)).toBe(true)
	})
})

describe("step Have & owe's next step after a save", () => {
	// Always opening Tax strands a plan with no income.
	test("opens Stop when the stored answers hold no income", async () => {
		replaceSnapshot(STOP)
		answers = [{ ok: true, snapshot: STOP }]
		await startHave.save(STOP)
		expect(navigations).toContain("/start/stop/")
	})

	// Ignoring the re-read's moved hashes drops the owner choices the draft kept.
	test("keeps the owner choices when a refused save re-read moved the hashes", async () => {
		replaceSnapshot(WITH_BANK)
		setHaveOwner(startHave, WITH_BANK, BANK.id, "partner")
		answers = [
			{
				ok: false,
				error: { code: "database_busy", exitCode: 2, message: "Busy." },
				snapshot: MOVED,
			},
		]
		await startHave.save(WITH_BANK)
		expect(startHave.refusal).not.toBeNull()
		expect(startHave.answersOf(MOVED).listed.find((row) => row.id === BANK.id)?.owner).toBe(
			"partner",
		)
	})
})

describe("step Have & owe's guards", () => {
	// Reset clears the owner choices; without it a return to the step keeps the draft's.
	test("forgets the visit after a save, closing the phone's picture sheet", async () => {
		answers = [{ ok: true, snapshot: START }]
		startHave.sheetOpen = true
		await startHave.save(START)
		expect(startHave.sheetOpen).toBe(false)
	})

	// Letting a save start while one is in flight posts a second Edit.
	test("posts nothing while an Edit is in flight, and leaves no false refusal", async () => {
		editSession.busy = true
		await startHave.save(START)
		expect(posted).toEqual([])
		expect(startHave.refusal).toBeNull()
	})

	// A failed accounts read cannot know which names are taken, so Next must write nothing.
	test("posts nothing when the Accounts could not be read", async () => {
		const failed = {
			...START,
			reads: {
				...START.reads,
				accounts: {
					argv: ["account", "list", "--json"],
					ok: false as const,
					error: { code: "database_busy", exitCode: 2, message: "Busy." },
				},
			},
		}
		await startHave.save(failed)
		expect(posted).toEqual([])
	})
})
