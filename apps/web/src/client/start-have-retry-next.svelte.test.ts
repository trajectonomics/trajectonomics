import { afterEach, beforeEach, expect, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import { coupleBody } from "../lib/edit/setup-couple-fixtures.test-support"
import type { SetupBody } from "../lib/edit/setup-edit"
import { haveSnapshot } from "../lib/view/start/have-fixtures.test-support"
import { editSession } from "./edit.svelte.js"
import { forgetRetryBase, retryBaseLive, startAnswersOf } from "./setup-retry.svelte.js"
import { replaceSnapshot } from "./snapshot.svelte.js"
import { startHave } from "./start-have.svelte.js"
import { startWork } from "./start-work.svelte.js"
import { addIncome, setIncome } from "./start-work-actions"

const H = (d: string) => `jcs1:sha256:${d.repeat(64)}`
const AB = { contentHash: H("a"), householdHash: H("b") }
const CD = { contentHash: H("c"), householdHash: H("d") }
// Stored answers hold no income yet; the refused Work save sent one, and its partial write left no flow.
const NO_INCOME = coupleBody({ accountOwners: [], pot: [], tax: null, costs: [], incomes: [] })
const HELD = haveSnapshot(NO_INCOME, [], "0.00", AB)
const STRIPPED = haveSnapshot(NO_INCOME, [], "0.00", CD)
const realFetch = globalThis.fetch
/** A posted body: a save-setup, or an add-accounts read only for its kind. */
type Posted = Omit<SetupBody, "kind"> & { kind: string }
let posted: Posted[] = []
let answers: unknown[] = []
beforeEach(() => {
	setTestUrl("http://127.0.0.1/start/work/")
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startHave.reset()
	startWork.reset()
	forgetRetryBase()
	navigations.length = 0
	posted = []
	answers = []
	globalThis.fetch = (async (_u: string, init?: RequestInit) => {
		posted.push(JSON.parse(String(init?.body ?? "{}")) as Posted)
		return Response.json(answers[Math.min(posted.length - 1, answers.length - 1)])
	}) as unknown as typeof fetch
})
afterEach(() => {
	globalThis.fetch = realFetch
	editSession.token = null
	editSession.clear()
	startHave.reset()
	startWork.reset()
	forgetRetryBase()
})

test("a Have retry of a kept body with an income opens Tax, not Stop", async () => {
	replaceSnapshot(HELD)
	addIncome(startWork, HELD, startWork.incomesOf(HELD), "me", "bonus")
	const [row] = startWork.incomesOf(HELD)
	setIncome(startWork, HELD, startWork.incomesOf(HELD), row!.id, { amount: "5000" })
	answers = [
		{
			ok: false,
			error: { code: "database_busy", exitCode: 2, message: "Busy." },
			snapshot: STRIPPED,
			resumable: true,
		},
	]
	await startWork.save(HELD)
	expect(posted[0]!.incomes.length).toBe(1)
	expect(retryBaseLive(STRIPPED)).toBe(true)
	expect(startAnswersOf(STRIPPED).incomes.length).toBe(1)
	// The person moves on to Have (Skip or the bar) and presses Next there: the retry.
	setTestUrl("http://127.0.0.1/start/have/")
	navigations.length = 0
	answers = [
		{
			ok: true,
			snapshot: haveSnapshot(posted[0]! as SetupBody, [], "0.00", {
				contentHash: H("e"),
				householdHash: H("f"),
			}),
		},
	]
	await startHave.save(STRIPPED)
	expect(posted[1]!.kind).toBe("save-setup")
	expect(posted[1]!.incomes.length).toBe(1)
	expect(navigations).toEqual(["/start/tax/"])
})
