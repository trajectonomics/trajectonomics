import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import { coupleBody } from "../lib/edit/setup-couple-fixtures.test-support"
import { setupBody } from "../lib/edit/setup-fixtures.test-support"
import { taxSnapshot } from "../lib/view/start/tax-fixtures.test-support"
import { editSession } from "./edit.svelte.js"
import { replaceSnapshot } from "./snapshot.svelte.js"
import { startTax } from "./start-tax.svelte.js"
import { setClaim, setKind } from "./start-tax-actions"

const H = (digit: string): string => `jcs1:sha256:${digit.repeat(64)}`
const BODY = coupleBody({ tax: null })
const START = taxSnapshot(BODY, { contentHash: H("a"), householdHash: H("b") })
const MOVED = taxSnapshot(BODY, { contentHash: H("c"), householdHash: H("d") })
const NO_INCOME = taxSnapshot(coupleBody({ tax: null, incomes: [] }))
const OTHER = taxSnapshot(setupBody({ incomes: [{ ...setupBody().incomes[0]!, label: "Rent" }] }), {
	contentHash: H("a"),
	householdHash: H("b"),
})

const realFetch = globalThis.fetch
/** A posted body: a save-setup, read only for the fields these tests check. */
type Posted = {
	kind: string
	married?: boolean
	tax?: { filing: string; returns: { person: string; claims: Record<string, string> }[] }
	expect?: unknown
}
let posted: Posted[] = []
let answers: unknown[] = []

beforeEach(() => {
	setTestUrl("http://127.0.0.1/start/tax/")
	replaceSnapshot(START)
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startTax.reset()
	navigations.length = 0
	posted = []
	answers = []
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		posted.push(JSON.parse(String(init?.body ?? "{}")) as Posted)
		return Response.json(answers[Math.min(posted.length - 1, answers.length - 1)])
	}) as unknown as typeof fetch
})

afterEach(() => {
	globalThis.fetch = realFetch
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
	startTax.reset()
})

describe("step Tax's Next", () => {
	// A step that opens Stop without saving sends no Tax, so the plan stays untaxed.
	test("posts one save-setup with the claims and opens Stop", async () => {
		setClaim(startTax, START, "me", "socialSecurity", "10500")
		setClaim(startTax, START, "partner", "socialSecurity", "10500")
		answers = [{ ok: true, snapshot: MOVED }]
		await startTax.save(START)
		expect(posted).toHaveLength(1)
		expect(posted[0]?.kind).toBe("save-setup")
		expect(posted[0]?.married).toBe(true)
		expect(posted[0]?.tax?.filing).toBe("separate")
		expect(
			posted[0]?.tax?.returns.map((ret) => [ret.person, ret.claims["socialSecurity"]]),
		).toEqual([
			["me", "10500"],
			["partner", "10500"],
		])
		expect(navigations).toContain("/start/stop/")
	})

	// Sending a save with no income would write a tax section the CLI refuses.
	test("with no income opens Stop and writes nothing", async () => {
		replaceSnapshot(NO_INCOME)
		await startTax.save(NO_INCOME)
		expect(posted).toEqual([])
		expect(navigations).toContain("/start/stop/")
	})

	// Checking only the amount would post a body whose missing kind the schema refuses.
	test("blocks on an income whose kind nobody chose, before any request", async () => {
		replaceSnapshot(OTHER)
		await startTax.save(OTHER)
		expect(posted).toEqual([])
		expect(startTax.problems.get("tax-kind-in-1")).toBe("Choose how Rent is taxed, or skip.")
	})
})

describe("step Tax's drafts", () => {
	// Never stamping the drafts keeps a kind the person chose over a Snapshot another writer moved.
	test("stay while the Snapshot's hashes are unchanged, and drop when they move", () => {
		setKind(startTax, START, "in-1", "income.section40_2")
		expect(startTax.modelOf(START).returns[0]?.incomes[0]?.kind).toBe("income.section40_2")
		expect(startTax.changed(START)).toBe(true)
		expect(startTax.modelOf(MOVED).returns[0]?.incomes[0]?.kind).toBe("income.section40_1")
		expect(startTax.changed(MOVED)).toBe(false)
	})

	// Reading the plan's defaults again instead of the stored tax drops the claims a taxed visit shows.
	test("read the stored tax back, so a taxed visit starts from it", () => {
		expect(startTax.modelOf(START).returns.map((ret) => ret.person)).toEqual(["me", "partner"])
		expect(startTax.bodyOf(START).tax?.returns[0]?.claims["children"]).toBe("1")
	})
})
