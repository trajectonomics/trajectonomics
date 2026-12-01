import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import { coupleBody } from "../lib/edit/setup-couple-fixtures.test-support"
import { setupFixtures } from "../lib/view/start/spend-fixtures.test-support"
import { editSession } from "./edit.svelte.js"
import { startSpend } from "./start-spend.svelte.js"
import { setCategory } from "./start-spend-actions"
import { spendBodyOf, spendChanged } from "./start-spend-answers"
import { setDependent } from "./start-spend-dependent"

const HASH = (digit: string): string => `jcs1:sha256:${digit.repeat(64)}`

/** A couple with a shared child cost and a monthly food cost. */
const BODY = coupleBody({
	costs: [
		{
			id: "out-2",
			label: "Costs for Mai",
			amount: "8000",
			frequency: "monthly",
			owner: "shared",
			until: { person: "dep-1", age: 22 },
		},
		{ id: "out-3", label: "Food", amount: "6000", frequency: "monthly", owner: "partner" },
	],
})
const COUPLE = setupFixtures(BODY, { contentHash: HASH("a"), householdHash: HASH("b") })
/** The same plan after a save elsewhere moved its hashes on. */
const MOVED = setupFixtures(BODY, { contentHash: HASH("c"), householdHash: HASH("d") })

const realFetch = globalThis.fetch
let answer: unknown = null
let calls = 0
let posted: { costs?: readonly { id: string; amount: string }[] } | null = null

beforeEach(() => {
	setTestUrl("http://127.0.0.1/start/spending/")
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startSpend.reset()
	navigations.length = 0
	answer = null
	calls = 0
	posted = null
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		calls += 1
		posted = init?.body === undefined ? null : JSON.parse(String(init.body))
		return Response.json(answer)
	}) as unknown as typeof fetch
})

afterEach(() => {
	globalThis.fetch = realFetch
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
	editSession.savedUnread = false
	startSpend.reset()
})

describe("step Spending's drafts", () => {
	test("survive while the Snapshot's hashes are unchanged", () => {
		setCategory(startSpend, COUPLE, "Food", { amount: "9000" })
		expect(startSpend.answersOf(COUPLE).categories.find((row) => row.name === "Food")?.amount).toBe(
			"9000",
		)
	})

	test("a Snapshot whose hashes moved drops them", () => {
		setCategory(startSpend, COUPLE, "Food", { amount: "9000" })
		expect(startSpend.answersOf(MOVED).categories.find((row) => row.name === "Food")?.amount).toBe(
			"6000",
		)
		expect(spendChanged(startSpend, MOVED)).toBe(false)
	})
})

describe("step Spending's save", () => {
	test("posts the person's costs and opens Have & owe", async () => {
		setCategory(startSpend, COUPLE, "Food", { amount: "9000" })
		answer = { ok: true, snapshot: MOVED }
		await startSpend.save(COUPLE)
		expect(calls).toBe(1)
		expect(posted?.costs?.find((cost) => cost.id === "out-3")?.amount).toBe("9000")
		expect(navigations).toContain("/start/have/")
	})

	test("sends the age the Until select chose", () => {
		setDependent(startSpend, COUPLE, "dep-1", { age: 25 })
		expect(
			spendBodyOf(startSpend, COUPLE).costs.find((cost) => cost.id === "out-2")?.until,
		).toEqual({ person: "dep-1", age: 25 })
	})
})
