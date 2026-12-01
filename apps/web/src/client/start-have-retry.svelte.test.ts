import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import { coupleBody } from "../lib/edit/setup-couple-fixtures.test-support"
import type { SetupBody } from "../lib/edit/setup-edit"
import { haveSnapshot } from "../lib/view/start/have-fixtures.test-support"
import { editSession } from "./edit.svelte.js"
import { forgetRetryBase, retryBaseLive, startAnswersOf } from "./setup-retry.svelte.js"
import { replaceSnapshot } from "./snapshot.svelte.js"
import { startHave } from "./start-have.svelte.js"
import { setHaveOwner, setHaveRow } from "./start-have-actions"

const H = (d: string) => `jcs1:sha256:${d.repeat(64)}`
const AB = { contentHash: H("a"), householdHash: H("b") }
const CD = { contentHash: H("c"), householdHash: H("d") }
const BODY = coupleBody({ accountOwners: [], pot: [], tax: null, costs: [] })
// The stripped re-read: the household lost its owners and the flows lost nothing we read here.
const STRIPPED_BODY = coupleBody({ accountOwners: [], pot: [], tax: null, costs: [] })
const BANK = {
	id: "01a22d16-ac9e-70fa-9605-93382313e302",
	name: "Bangkok Bank",
	type: "asset" as const,
	amount: "120000.00",
}
const NEW = {
	id: "01a22d16-ac9e-70fa-9605-93382313e399",
	name: "Bank account",
	type: "asset" as const,
	amount: "5000.00",
}

const realFetch = globalThis.fetch
/** A posted body: a save-setup, or an add-accounts read only for its kind. */
type Posted = Omit<SetupBody, "kind"> & { kind: string }
let posted: Posted[] = []
let answers: unknown[] = []
beforeEach(() => {
	setTestUrl("http://127.0.0.1/start/have/")
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startHave.reset()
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
	forgetRetryBase()
})

describe("review: Have after a resumable refusal", () => {
	test("a listed Account's partner owner comes from the kept base and the retry sends it", async () => {
		const held = haveSnapshot(BODY, [BANK], "120000.00", AB)
		const stripped = haveSnapshot(STRIPPED_BODY, [BANK], "120000.00", CD)
		replaceSnapshot(held)
		setHaveOwner(startHave, held, BANK.id, "partner")
		answers = [
			{
				ok: false,
				error: { code: "database_busy", exitCode: 2, message: "Busy." },
				snapshot: stripped,
				resumable: true,
			},
		]
		await startHave.save(held)
		const sent = posted[0]!
		expect(sent.accountOwners).toEqual([{ account: BANK.id, person: "partner" }])
		expect(retryBaseLive(stripped)).toBe(true)
		expect(startAnswersOf(stripped).accountOwners).toEqual(sent.accountOwners)
		startHave.reset() // a fresh visit: no draft holds the owner
		expect(startHave.answersOf(stripped).listed[0]?.owner).toBe("partner")
		answers = [{ ok: true, snapshot: stripped }]
		await startHave.save(stripped)
		expect(posted[1]!).toEqual({ ...sent, expect: CD })
	})

	test("a new Bank account for the partner: add lands, save-setup refused resumable, the retry keeps the partner", async () => {
		const held = haveSnapshot(BODY, [], "0.00", AB)
		const added = haveSnapshot(BODY, [NEW], "5000.00", AB)
		const stripped = haveSnapshot(STRIPPED_BODY, [NEW], "5000.00", CD)
		replaceSnapshot(held)
		setHaveRow(startHave, held, "have-1", { value: "5000", owner: "partner" })
		answers = [
			{ ok: true, snapshot: added },
			{
				ok: false,
				error: { code: "database_busy", exitCode: 2, message: "Busy." },
				snapshot: stripped,
				resumable: true,
			},
		]
		await startHave.save(held)
		expect(posted.map((b) => b.kind)).toEqual(["add-accounts", "save-setup"])
		expect(posted[1]!.accountOwners).toEqual([{ account: NEW.id, person: "partner" }])
		expect(retryBaseLive(stripped)).toBe(true)
		expect(startHave.answersOf(stripped).listed[0]?.owner).toBe("partner")
		expect(startHave.answersOf(stripped).rows).toEqual([])
		startHave.reset()
		expect(startHave.answersOf(stripped).listed[0]?.owner).toBe("partner")
		answers = [{ ok: true, snapshot: stripped }]
		await startHave.save(stripped)
		expect(posted.map((b) => b.kind)).toEqual(["add-accounts", "save-setup", "save-setup"])
		expect(posted[2]!).toEqual({ ...posted[1]!, expect: CD })
	})
})
