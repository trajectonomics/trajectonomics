// A second partial refusal keeps the retry base, and step You keeps it too (web ADR 0053, issue #1148).
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import type { HouseholdDocument } from "../lib/contract"
import { coupleBody } from "../lib/edit/setup-couple-fixtures.test-support"
import type { SetupBody } from "../lib/edit/setup-edit"
import { planLedger } from "../lib/view/start/route-fixtures.test-support"
import { setupFixtures } from "../lib/view/start/spend-fixtures.test-support"
import { editSession } from "./edit.svelte.js"
import { forgetRetryBase, retryBaseLive } from "./setup-retry.svelte.js"
import { startSpend } from "./start-spend.svelte.js"
import { setCategory } from "./start-spend-actions"
import { startWork } from "./start-work.svelte.js"
import { addIncome, setIncome } from "./start-work-actions"
import { startYou } from "./start-you.svelte.js"

const HASH = (digit: string): string => `jcs1:sha256:${digit.repeat(64)}`

/** The couple the form starts from, with no Account Owner because the fixture ledger holds no Account. */
const BASE = coupleBody({ accountOwners: [] })

/** The Snapshot the page held when it sent its body. */
const HELD = setupFixtures(BASE, { contentHash: HASH("a"), householdHash: HASH("b") })

/** The household the stripped write leaves: no Anchors, no Owners. */
const STRIPPED_HOUSEHOLD: HouseholdDocument = {
	schemaVersion: 3,
	people: [
		{ id: "me", role: "holder", born: "2003-06", lifeExpectancy: 90 },
		{ id: "dep-1", role: "dependent", relation: "child", born: "2021-06", lifeExpectancy: 90 },
		{ id: "partner", role: "partner", born: "2002-03", lifeExpectancy: 85 },
	],
	anchors: [],
	owners: [],
	married: true,
}

/** The re-read after the first refusal. */
const STRIPPED = planLedger({
	parts: { contentHash: HASH("c"), householdHash: HASH("d"), household: STRIPPED_HOUSEHOLD },
})

/** The re-read after the second refusal, with the hashes moved once more. */
const AGAIN = planLedger({
	parts: { contentHash: HASH("e"), householdHash: HASH("f"), household: STRIPPED_HOUSEHOLD },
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

beforeEach(() => {
	setTestUrl("http://127.0.0.1/start/work/")
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startWork.reset()
	startSpend.reset()
	startYou.reset()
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
	startYou.reset()
	forgetRetryBase()
})

describe("a second partial refusal while a base is live", () => {
	// Mutation: gate the base on the drafts being live, and the second refusal drops the answers.
	test("keeps the base, and the third save sends it", async () => {
		addBonus()
		refused("database_busy", true)
		await startWork.save(HELD)
		const sent = posted!
		refused("database_busy", true, AGAIN)
		await startWork.save(STRIPPED)
		expect(retryBaseLive(AGAIN)).toBe(true)
		answers({ ok: true, snapshot: AGAIN })
		await startWork.save(AGAIN)
		expect(posted).toEqual({
			...sent,
			expect: { contentHash: HASH("e"), householdHash: HASH("f") },
		})
	})

	// Mutation: the same gate on step Spending, and its second refusal drops the answers too.
	test("keeps the base on step Spending, and the third save sends it", async () => {
		setCategory(startSpend, HELD, "Home & rent", { amount: "9000" })
		refused("database_busy", true)
		await startSpend.save(HELD)
		const sent = posted!
		refused("database_busy", true, AGAIN)
		await startSpend.save(STRIPPED)
		expect(retryBaseLive(AGAIN)).toBe(true)
		answers({ ok: true, snapshot: AGAIN })
		await startSpend.save(AGAIN)
		expect(posted).toEqual({
			...sent,
			expect: { contentHash: HASH("e"), householdHash: HASH("f") },
		})
	})
})

describe("a resumable refusal on step You", () => {
	// Mutation: read setupAnswersOf, or run without the held Snapshot, and the retry loses the sent people.
	test("shows the sent people and sends them on the retry", async () => {
		refused("database_busy", true)
		await startYou.save(HELD)
		const sent = posted!
		expect(startYou.peopleOf(STRIPPED)).toEqual(sent.people)
		answers({ ok: true, snapshot: STRIPPED })
		await startYou.save(STRIPPED)
		expect(posted).toEqual({
			...sent,
			expect: { contentHash: HASH("c"), householdHash: HASH("d") },
		})
	})
})
