import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import { coupleBody } from "../lib/edit/setup-couple-fixtures.test-support"
import { taxSnapshot } from "../lib/view/start/tax-fixtures.test-support"
import { editSession } from "./edit.svelte.js"
import { forgetRetryBase, retryBaseLive, startAnswersOf } from "./setup-retry.svelte.js"
import { replaceSnapshot } from "./snapshot.svelte.js"
import { startTax } from "./start-tax.svelte.js"
import { setClaim } from "./start-tax-actions"

const H = (digit: string): string => `jcs1:sha256:${digit.repeat(64)}`
const BODY = coupleBody({ tax: null })
const HELD = taxSnapshot(BODY, { contentHash: H("a"), householdHash: H("b") })
const STRIPPED = taxSnapshot(BODY, { contentHash: H("c"), householdHash: H("d") })
const MOVED = taxSnapshot(BODY, { contentHash: H("c"), householdHash: H("d") })

const realFetch = globalThis.fetch
/** A posted body, read only for the fields the retry must repeat. */
type Posted = {
	tax?: { returns: { person: string; claims: Record<string, string> }[] }
	expect?: { contentHash: string; householdHash: string }
	married?: boolean
}
let posted: Posted[] = []
let answers: unknown[] = []

beforeEach(() => {
	setTestUrl("http://127.0.0.1/start/tax/")
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startTax.reset()
	forgetRetryBase()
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
	setEditUrl()
	editSession.token = null
	editSession.clear()
	startTax.reset()
	forgetRetryBase()
})

/** Resets the test address after a check. */
function setEditUrl(): void {
	setTestUrl("http://127.0.0.1/")
}

describe("step Tax after a resumable refusal", () => {
	// Reading the stripped plan instead of the kept base sends an empty tax section on the retry.
	test("keeps the answers the failed save sent, and the retry sends them under the re-read's hashes", async () => {
		replaceSnapshot(HELD)
		setClaim(startTax, HELD, "me", "socialSecurity", "10500")
		setClaim(startTax, HELD, "partner", "socialSecurity", "10500")
		answers = [
			{
				ok: false,
				error: { code: "database_busy", exitCode: 2, message: "Busy." },
				snapshot: STRIPPED,
				resumable: true,
			},
		]
		await startTax.save(HELD)
		const sent = posted[0]!
		expect(sent.married).toBe(true)
		expect(sent.tax?.returns[1]?.claims["socialSecurity"]).toBe("10500")
		expect(retryBaseLive(STRIPPED)).toBe(true)
		expect(startAnswersOf(STRIPPED).tax?.returns[1]?.claims["socialSecurity"]).toBe("10500")
		expect(startTax.modelOf(STRIPPED).returns[1]?.claims["socialSecurity"]).toBe("10500")
		expect(startTax.changed(STRIPPED)).toBe(true)

		startTax.reset()
		expect(startTax.bodyOf(STRIPPED).tax?.returns[0]?.claims["socialSecurity"]).toBe("10500")
		answers = [{ ok: true, snapshot: MOVED }]
		await startTax.save(STRIPPED)
		expect(posted).toHaveLength(2)
		expect(posted[1]).toEqual({ ...sent, expect: { contentHash: H("c"), householdHash: H("d") } })
		expect(navigations).toContain("/start/stop/")
	})
})
