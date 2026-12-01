import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import { coupleBody } from "../lib/edit/setup-couple-fixtures.test-support"
import type { SetupBody } from "../lib/edit/setup-edit"
import { planLedger } from "../lib/view/start/route-fixtures.test-support"
import { setupFixtures } from "../lib/view/start/spend-fixtures.test-support"
import { editSession } from "./edit.svelte.js"
import { forgetRetryBase, retryBaseLive, startAnswersOf } from "./setup-retry.svelte.js"
import { startSpend } from "./start-spend.svelte.js"
import { setCategory } from "./start-spend-actions"
import { spendBodyOf } from "./start-spend-answers"
import { startWork } from "./start-work.svelte.js"
import { addIncome, setIncome } from "./start-work-actions"
import { workBodyOf } from "./start-work-answers"

const HASH = (digit: string): string => `jcs1:sha256:${digit.repeat(64)}`

/** The couple the form starts from, with no Account Owner because the fixture ledger holds no Account. */
const BASE = coupleBody({ accountOwners: [] })

/** The Snapshot the page held when it sent its body. */
const HELD = setupFixtures(BASE, { contentHash: HASH("a"), householdHash: HASH("b") })

/** The same plan after another process moved its hashes on. */
const MOVED = setupFixtures(BASE, { contentHash: HASH("c"), householdHash: HASH("d") })

/** The re-read after the stripped household write: no Anchors, no Owners, and both hashes moved. */
const STRIPPED = planLedger({
	parts: {
		contentHash: HASH("c"),
		householdHash: HASH("d"),
		household: {
			schemaVersion: 3,
			people: [
				{ id: "me", role: "holder", born: "2003-06", lifeExpectancy: 90 },
				{ id: "dep-1", role: "dependent", relation: "child", born: "2021-06", lifeExpectancy: 90 },
				{ id: "partner", role: "partner", born: "2002-03", lifeExpectancy: 85 },
			],
			anchors: [],
			owners: [],
			married: true,
		},
	},
})

const realFetch = globalThis.fetch
let posted: SetupBody | null = null

/** A server whose answer is `value`, keeping the body the page posted. */
function answers(value: unknown): void {
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		posted = init?.body === undefined ? null : (JSON.parse(String(init.body)) as SetupBody)
		return Response.json(value)
	}) as unknown as typeof fetch
}

/** One refusal: its code, whether its re-read is resumable, and the Snapshot it answered. */
function refused(code: string, resumable: boolean, snapshot = STRIPPED): void {
	answers({ ok: false, error: { code, exitCode: 2, message: "busy" }, snapshot, resumable })
}

/** A Bonus row with an amount, so Next sends the person's Work draft. */
function addBonus(): void {
	addIncome(startWork, HELD, startWork.incomesOf(HELD), "me", "bonus")
	const [row] = startWork.incomesOf(HELD)
	setIncome(startWork, HELD, startWork.incomesOf(HELD), row!.id, { amount: "5000" })
}

/** The sent body under the re-read's hashes: what a reader must give back. */
function underReRead(sent: SetupBody): SetupBody {
	return { ...sent, expect: { contentHash: HASH("c"), householdHash: HASH("d") } }
}

beforeEach(() => {
	setTestUrl("http://127.0.0.1/start/work/")
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startWork.reset()
	startSpend.reset()
	forgetRetryBase()
	navigations.length = 0
	posted = null
})

afterEach(() => {
	globalThis.fetch = realFetch
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
	editSession.savedUnread = false
	startWork.reset()
	startSpend.reset()
	forgetRetryBase()
})

describe("a save refused after a real write", () => {
	// Mutation: read setupAnswersOf instead of the base, and the stripped re-read loses until, Owners and stopAge.
	test("step Work shows the sent answers and its retry sends them with its drafts", async () => {
		addBonus()
		refused("database_busy", true)
		await startWork.save(HELD)
		const sent = posted!
		expect(startAnswersOf(STRIPPED)).toEqual(underReRead(sent))
		expect(workBodyOf(startWork, STRIPPED)).toEqual(underReRead(sent))
		expect(workBodyOf(startWork, STRIPPED).incomes.some((row) => row.label === "Bonus")).toBe(true)
	})

	// Mutation: the same on step Spending, whose costs' `until` the stripped household drops.
	test("step Spending shows the sent costs and its retry sends them with its drafts", async () => {
		setCategory(startSpend, HELD, "Home & rent", { amount: "9000" })
		refused("database_busy", true)
		await startSpend.save(HELD)
		const sent = posted!
		expect(startAnswersOf(STRIPPED)).toEqual(underReRead(sent))
		expect(spendBodyOf(startSpend, STRIPPED)).toEqual(underReRead(sent))
		expect(
			spendBodyOf(startSpend, STRIPPED).costs.find((cost) => cost.label === "Home & rent")?.amount,
		).toBe("9000")
	})

	// Mutation: remove the forget on a successful save, and the base outlives the answers it held.
	test("a successful save clears the base", async () => {
		addBonus()
		refused("database_busy", true)
		await startWork.save(HELD)
		expect(retryBaseLive(STRIPPED)).toBe(true)
		answers({ ok: true, snapshot: STRIPPED })
		await startWork.save(STRIPPED)
		expect(retryBaseLive(STRIPPED)).toBe(false)
	})
})

describe("a refusal that must not keep the answers", () => {
	// Mutation: keep a base from scenario_changed, and the next save sends the stale drafts over the other writer.
	test("scenario_changed, then database_busy, sends no stale draft and keeps no base", async () => {
		addBonus()
		refused("scenario_changed", true, MOVED)
		await startWork.save(HELD)
		expect(retryBaseLive(MOVED)).toBe(false)
		refused("database_busy", false, MOVED)
		await startWork.save(MOVED)
		expect(posted?.incomes).toEqual([])
		expect(retryBaseLive(MOVED)).toBe(false)
	})

	// Mutation: restamp the drafts onto the re-read, and this old draft comes back on the next save.
	test("drafts the Snapshot already moved past stay dropped, and the sent body is kept", async () => {
		setCategory(startSpend, HELD, "Home & rent", { amount: "9000" })
		refused("database_busy", true, MOVED)
		await startSpend.save(MOVED)
		const sent = posted!
		expect(retryBaseLive(MOVED)).toBe(true)
		answers({ ok: true, snapshot: MOVED })
		await startSpend.save(MOVED)
		expect(posted?.costs.some((cost) => cost.label === "Home & rent")).toBe(false)
		expect(posted).toEqual(sent)
	})

	// Mutation: set a base without `resumable`, and a save that changed nothing is retried as if it had.
	test("a refusal that is not resumable keeps no base", async () => {
		addBonus()
		refused("database_busy", false, MOVED)
		await startWork.save(HELD)
		expect(retryBaseLive(MOVED)).toBe(false)
	})
})
