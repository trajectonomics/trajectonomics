import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import { coupleBody } from "../lib/edit/setup-couple-fixtures.test-support"
import { CHILD, setupBody } from "../lib/edit/setup-fixtures.test-support"
import { COUPLE_TAX } from "../lib/edit/setup-tax-fixtures.test-support"
import { COUPLE_TAX_PROFILE, taxSnapshot } from "../lib/view/start/tax-fixtures.test-support"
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
		expect(startTax.changed(START)).toBe(false)
	})

	// Sending a save with no income would write a tax section the CLI refuses.
	test("sends a grouped or padded amount as a plain decimal", async () => {
		setClaim(startTax, START, "me", "socialSecurity", "10,500")
		setClaim(startTax, START, "partner", "socialSecurity", " 10500 ")
		answers = [{ ok: true, snapshot: MOVED }]
		await startTax.save(START)
		expect(posted[0]?.tax?.returns.map((ret) => ret.claims["socialSecurity"])).toEqual([
			"10500",
			"10500",
		])
	})

	test("sends a grouped decimal's fraction unchanged", async () => {
		setClaim(startTax, START, "me", "socialSecurity", "9,000.50")
		answers = [{ ok: true, snapshot: MOVED }]
		await startTax.save(START)
		expect(posted[0]?.tax?.returns[0]?.claims["socialSecurity"]).toBe("9000.50")
	})

	test("blocks a decimal comma on its field, before any request", async () => {
		setClaim(startTax, START, "me", "socialSecurity", "12,5")
		await startTax.save(START)
		expect(posted).toEqual([])
		expect(startTax.problems.get("tax-ss-me")).toBe("Enter an amount such as 12500 or 12500.50.")
	})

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
		expect(startTax.problems.get("tax-kind-me-in-1")).toBe("Choose how Rent is taxed, or skip.")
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

	// A broken social security behind a hidden field must not block the save or reach the body.
	test("posts past a broken social security typed before the kind changed", async () => {
		setClaim(startTax, START, "me", "socialSecurity", "12,5")
		setKind(startTax, START, "in-1", "income.section40_2")
		answers = [{ ok: true, snapshot: MOVED }]
		await startTax.save(START)
		expect(posted).toHaveLength(1)
		expect(startTax.problems.size).toBe(0)
		expect(posted[0]?.tax?.returns[0]?.claims["socialSecurity"]).toBeUndefined()
	})

	// Validating a hidden social security field keeps Next from saving a value the person no longer sees.
	test("drops a social security typed before the kind changed away from 40(1)", async () => {
		setClaim(startTax, START, "me", "socialSecurity", "10500")
		setKind(startTax, START, "in-1", "income.section40_2")
		answers = [{ ok: true, snapshot: MOVED }]
		await startTax.save(START)
		expect(posted).toHaveLength(1)
		expect(posted[0]?.tax?.returns[0]?.claims["socialSecurity"]).toBeUndefined()
	})

	// A lower child count must lower the higher-rate count it allows, or the body states more high-rate children.
	test("a lower child count lowers the higher-rate count with it", () => {
		setClaim(startTax, START, "me", "children", "0")
		const claims = startTax.modelOf(START).returns[0]?.claims ?? {}
		expect(claims["childrenAtHigherRate"]).toBeUndefined()
		expect(startTax.modelOf(START).returns[0]?.childrenClaim).toBe(0)
	})

	// Reading the higher rate from the births alone sends 0 once the child has left, and drops the stored allowance.
	test("choosing 0 and then the stored child count again keeps the stored higher-rate count", async () => {
		const tax = {
			...COUPLE_TAX,
			returns: [
				{ person: "me", claims: { children: "1", childrenAtHigherRate: "1" } },
				COUPLE_TAX.returns[1]!,
			],
		}
		const body = coupleBody({
			tax,
			costs: [],
			people: coupleBody().people.filter((one) => one.id !== "dep-1"),
		})
		const snapshot = taxSnapshot(body, {
			contentHash: H("a"),
			householdHash: H("b"),
			tax: {
				...COUPLE_TAX_PROFILE,
				returns: {
					me: { children: 1, childrenAtHigherRate: 1 },
					partner: { children: 1, childrenAtHigherRate: 1 },
				},
			},
		})
		replaceSnapshot(snapshot)
		setClaim(startTax, snapshot, "me", "children", "0")
		setClaim(startTax, snapshot, "me", "children", "1")
		answers = [{ ok: true, snapshot: MOVED }]
		await startTax.save(snapshot)
		expect(posted[0]?.tax?.returns[0]?.claims["childrenAtHigherRate"]).toBe("1")
	})

	// A child born in 2018 is at the higher rate; a 2019 cut-off would drop them.
	test("counts a child born in 2018 at the higher rate", () => {
		const child = { ...CHILD, born: "2018-06" }
		const body = setupBody({ people: [setupBody().people[0]!, child] })
		const snapshot = taxSnapshot(body)
		replaceSnapshot(snapshot)
		setClaim(startTax, snapshot, "me", "children", "1")
		expect(startTax.modelOf(snapshot).returns[0]?.claims["childrenAtHigherRate"]).toBe("1")
	})

	// Reading the plan's defaults again instead of the stored tax drops the claims a taxed visit shows.
	test("read the stored tax back, so a taxed visit starts from it", () => {
		expect(startTax.modelOf(START).returns.map((ret) => ret.person)).toEqual(["me", "partner"])
		expect(startTax.bodyOf(START).tax?.returns[0]?.claims["children"]).toBe("1")
	})
})
