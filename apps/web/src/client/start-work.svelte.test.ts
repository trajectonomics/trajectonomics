import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import type { Snapshot } from "../lib/contract"
import { planLedger, setupHousehold } from "../lib/view/start/route-fixtures.test-support"
import { editSession } from "./edit.svelte.js"
import { startWork } from "./start-work.svelte.js"
import { addIncome, removeIncome, setIncome, setJob } from "./start-work-actions"
import { workBodyOf } from "./start-work-answers"

const HASH = (digit: string): string => `jcs1:sha256:${digit.repeat(64)}`

const HOLDER = {
	id: "me",
	displayLabel: "Ploy",
	role: "holder" as const,
	born: "2003-06",
	lifeExpectancy: 90,
	gender: "woman" as const,
}

const PARTNER = {
	id: "partner",
	displayLabel: "Ton",
	role: "partner" as const,
	born: "2002-03",
	lifeExpectancy: 85,
	gender: "man" as const,
}

/** A couple with no job and no income. */
const COUPLE = planLedger({
	parts: {
		contentHash: HASH("a"),
		householdHash: HASH("b"),
		household: { schemaVersion: 3, people: [HOLDER, PARTNER], anchors: [], owners: [] },
	},
})

/** The same couple under the same hashes. */
const SAME = planLedger({
	parts: {
		contentHash: HASH("a"),
		householdHash: HASH("b"),
		household: { schemaVersion: 3, people: [HOLDER, PARTNER], anchors: [], owners: [] },
	},
})

/** The holder alone, after a step You save moved the plan on. */
const SINGLE = planLedger({
	parts: {
		contentHash: HASH("c"),
		householdHash: HASH("d"),
		household: setupHousehold({ work: null }),
	},
})

/** A Bonus row with an amount, so Next would send it. */
function addBonus(snapshot: Snapshot): void {
	addIncome(startWork, snapshot, startWork.incomesOf(snapshot), "me", "bonus")
	const [row] = startWork.incomesOf(snapshot)
	setIncome(startWork, snapshot, startWork.incomesOf(snapshot), row!.id, { amount: "5000" })
}

const realFetch = globalThis.fetch
let answer: unknown = null

beforeEach(() => {
	setTestUrl("http://127.0.0.1/start/work/")
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startWork.reset()
	navigations.length = 0
	answer = null
	globalThis.fetch = (async () => Response.json(answer)) as unknown as typeof fetch
})

afterEach(() => {
	globalThis.fetch = realFetch
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
	editSession.savedUnread = false
	startWork.reset()
})

describe("step Work's drafts", () => {
	test("a step You save that removes the partner drops them, and the body has no partner", () => {
		setJob(startWork, COUPLE, startWork.peopleOf(COUPLE), "partner", "office")
		expect(startWork.incomesOf(COUPLE).some((row) => row.owner === "partner")).toBe(true)
		const body = workBodyOf(startWork, SINGLE)
		expect(body.people.map((person) => person.id)).toEqual(["me"])
		expect(body.incomes).toEqual([])
	})

	test("picking the same job again brings back a pay row the person removed", () => {
		setJob(startWork, COUPLE, startWork.peopleOf(COUPLE), "me", "office")
		const [pay] = startWork.incomesOf(COUPLE)
		if (pay === undefined) throw new Error("no pay row")
		removeIncome(startWork, COUPLE, startWork.incomesOf(COUPLE), pay.id)
		expect(startWork.incomesOf(COUPLE)).toEqual([])
		setJob(startWork, COUPLE, startWork.peopleOf(COUPLE), "me", "office")
		expect(startWork.incomesOf(COUPLE).map((row) => row.label)).toEqual(["Salary"])
	})

	test("survive while the Snapshot's hashes are unchanged", () => {
		addBonus(COUPLE)
		expect(startWork.incomesOf(COUPLE)).toHaveLength(1)
		expect(startWork.incomesOf(SAME)).toHaveLength(1)
	})
})

describe("step Work's save", () => {
	test("clears the drafts on a successful save", async () => {
		addBonus(COUPLE)
		answer = { ok: true, snapshot: SINGLE }
		await startWork.save(COUPLE)
		expect(editSession.savedUnread).toBe(false)
		// COUPLE's hashes still match the drafts', so only the reset can hide the Bonus here.
		expect(startWork.incomesOf(COUPLE)).toEqual([])
		expect(navigations).toContain("/start/spending/")
	})

	test("keeps them on a save that landed unread", async () => {
		addBonus(COUPLE)
		answer = {
			ok: false,
			error: { code: "written_reread_failed", exitCode: 1, message: "Saved, not read." },
		}
		await startWork.save(COUPLE)
		expect(editSession.savedUnread).toBe(true)
		expect(startWork.incomesOf(COUPLE)).toHaveLength(1)
		expect(navigations).toContain("/start/spending/")
	})
})
