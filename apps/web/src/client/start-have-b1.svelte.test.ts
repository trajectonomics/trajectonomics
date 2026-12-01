import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { setTestUrl } from "../../scripts/svelte/app-stub"
import { coupleBody } from "../lib/edit/setup-couple-fixtures.test-support"
import { haveSnapshot } from "../lib/view/start/have-fixtures.test-support"
import { editSession } from "./edit.svelte.js"
import { replaceSnapshot } from "./snapshot.svelte.js"
import { startHave } from "./start-have.svelte.js"
import { addHaveRow, setHaveRow } from "./start-have-actions"

const CASH = {
	id: "01a22d16-ac9e-70fa-9605-93382313e302",
	name: "Cash",
	type: "asset" as const,
	amount: "5000.00",
}
const CASH_BOX = {
	id: "01a22d16-ac9e-70fa-9605-93382313e303",
	name: "Cash box",
	type: "asset" as const,
	amount: "9000.00",
}

const BODY = coupleBody({
	accountOwners: [{ account: CASH.id, person: "partner" }],
	pot: [],
	tax: null,
})
const START = haveSnapshot(BODY, [CASH], "5000.00")
const ADDED = haveSnapshot(BODY, [CASH, CASH_BOX], "14000.00")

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

describe("step Have & owe's draft beside a listed Account", () => {
	// Reconciling on every read drops the draft at "Cash", loses its amount and overwrites Cash's owner.
	test("keeps a row typed as Cash box beside a listed Cash, and Cash's owner stays the partner", async () => {
		const key = addHaveRow(startHave, START, "cash")
		for (const name of ["C", "Ca", "Cas", "Cash", "Cash ", "Cash b", "Cash bo", "Cash box"]) {
			setHaveRow(startHave, START, key, { name })
		}
		setHaveRow(startHave, START, key, { value: "9000" })
		const answers = startHave.answersOf(START)
		expect(answers.rows.map((row) => row.name)).toEqual(["Cash box"])
		expect(answers.listed.find((row) => row.id === CASH.id)?.owner).toBe("partner")
		const next = [
			{ ok: true, snapshot: ADDED },
			{ ok: true, snapshot: ADDED },
		]
		globalThis.fetch = (async (_url: string, init?: RequestInit) => {
			posted.push(init?.body === undefined ? {} : JSON.parse(String(init.body)))
			return Response.json(next[Math.min(posted.length - 1, next.length - 1)])
		}) as unknown as typeof fetch
		await startHave.save(START)
		expect(posted.map((body) => body.kind)).toEqual(["add-accounts", "save-setup"])
		expect(posted[0]?.accounts).toEqual([
			{ name: "Cash box", type: "asset", currency: "THB", value: "9000" },
		])
		expect(posted[1]?.accountOwners).toEqual([{ account: CASH.id, person: "partner" }])
	})
})
