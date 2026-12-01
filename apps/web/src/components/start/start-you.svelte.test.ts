import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { startYou } from "../../client/start-you.svelte.js"
import { emptyLedger } from "../../lib/view/start/fixtures.test-support"
import { LOADING } from "../../lib/view/state"
import StartYouPage from "../pages/StartYouPage.svelte"

const AS_OF = "2026-11-30"
const SNAPSHOT = emptyLedger()
const page = (): string => render(StartYouPage).body
const realFetch = globalThis.fetch
const answers: unknown[] = []

/** Queues the answers the mocked server gives, in order, as the client's own tests do. */
function server(...next: unknown[]): void {
	answers.push(...next)
	globalThis.fetch = (async () => Response.json(answers.shift())) as unknown as typeof fetch
}

beforeEach(() => {
	replaceSnapshot(SNAPSHOT)
	editSession.token = "token"
	editSession.clear()
	editSession.savedUnread = false
	startYou.reset()
	setTestUrl("http://127.0.0.1/start/you/")
})

afterEach(() => {
	globalThis.fetch = realFetch
	answers.length = 0
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
	startYou.reset()
})

afterAll(() => snapshotLoader.replace(LOADING))

describe("step You's defaults", () => {
	test("starts on 23 this year, in June, planning to 90", () => {
		const body = page()
		expect(body).toContain('<option value="2003" selected="">2003 · turns 23 this year</option>')
		expect(body).toContain('<option value="06" selected="">June</option>')
		expect(body).toContain('<option value="90" selected="">90</option>')
	})

	test("a gender moves the life guess only while the select is untouched", () => {
		const seed = startYou.peopleOf(SNAPSHOT)
		startYou.setGender(seed, "me", "man", AS_OF)
		expect(page()).toContain('<option value="85" selected="">85</option>')
		startYou.setGender(startYou.peopleOf(SNAPSHOT), "me", "woman", AS_OF)
		expect(page()).toContain('<option value="90" selected="">90</option>')
		startYou.setLife(startYou.peopleOf(SNAPSHOT), "me", 80)
		startYou.setGender(startYou.peopleOf(SNAPSHOT), "me", "man", AS_OF)
		expect(page()).toContain('<option value="80" selected="">80</option>')
		expect(page()).not.toContain('<option value="85" selected="">85</option>')
	})

	test("a birth-year edit moves the life guess only while the select is untouched", () => {
		const seed = startYou.peopleOf(SNAPSHOT)
		startYou.setBorn(seed, "me", "1935-06", AS_OF)
		expect(startYou.peopleOf(SNAPSHOT)[0]).toMatchObject({ born: "1935-06", lifeExpectancy: 96 })
		startYou.setLife(startYou.peopleOf(SNAPSHOT), "me", 80)
		startYou.setBorn(startYou.peopleOf(SNAPSHOT), "me", "1930-06", AS_OF)
		expect(startYou.peopleOf(SNAPSHOT)[0]).toMatchObject({ born: "1930-06", lifeExpectancy: 80 })
	})

	test("hides Add partner once a partner exists, and offers Remove only on the added people", () => {
		const seed = startYou.peopleOf(SNAPSHOT)
		startYou.addPartner(seed, SNAPSHOT.params.asOf)
		const body = page()
		expect(body).not.toContain("+ Add partner")
		expect(body).toContain("+ Add someone you look after")
		expect(body.match(/aria-label="Remove /g)).toHaveLength(1)
	})

	test("draws the holder's name and the echo age on the picture", () => {
		const body = page()
		expect(body).toContain("You, turns 23 this year")
		expect(body).toContain("Who's in your plan?")
	})

	test("starts a dependent from the relation's defaults", () => {
		const seed = startYou.peopleOf(SNAPSHOT)
		startYou.addDependent(seed, "child", SNAPSHOT)
		expect(page()).toContain('<option value="2021" selected="">2021 · turns 5 this year</option>')
	})

	test("a dependent's relation moves the life guess only while the select is untouched", () => {
		const seed = startYou.peopleOf(SNAPSHOT)
		startYou.addDependent(seed, "child", SNAPSHOT)
		const child = startYou.peopleOf(SNAPSHOT).at(-1)!
		expect(child.lifeExpectancy).toBe(90)
		startYou.setRelation(startYou.peopleOf(SNAPSHOT), child.id, "parent", AS_OF)
		expect(startYou.peopleOf(SNAPSHOT).at(-1)?.lifeExpectancy).toBe(85)
		startYou.setLife(startYou.peopleOf(SNAPSHOT), child.id, 95)
		startYou.setRelation(startYou.peopleOf(SNAPSHOT), child.id, "child", AS_OF)
		expect(startYou.peopleOf(SNAPSHOT).at(-1)?.lifeExpectancy).toBe(95)
	})

	test("names the strip's button for the picture of the household", () => {
		expect(page()).toContain('aria-label="Open the picture of your household"')
	})
})

describe("step You where a page cannot write", () => {
	test("draws the form read-only, with SavingOff and no primary", () => {
		editSession.token = null
		const body = page()
		expect(body).toContain("Saving is off here. To save, run")
		const name = /<input[^>]*id="you-me-name"[^>]*>/.exec(body)?.[0] ?? ""
		expect(name).toMatch(/\sdisabled(?:=""|[\s>])/)
		expect(body).not.toContain("+ Add partner")
		expect(body).not.toContain(">Next: work<")
	})
})

describe("a save of step You", () => {
	test("forgets this tab's people once the save lands", async () => {
		server({ ok: true, snapshot: SNAPSHOT })
		const seed = startYou.peopleOf(SNAPSHOT)
		startYou.change(seed, "me", { name: "Ploy" })
		expect(startYou.people).not.toBeNull()
		await startYou.save(SNAPSHOT)
		expect(startYou.people).toBeNull()
	})

	test("keeps this tab's people when the save landed unread, so a return shows what was saved", async () => {
		server({
			ok: false,
			error: { code: "written_reread_failed", exitCode: 1, message: "Saved." },
		})
		const seed = startYou.peopleOf(SNAPSHOT)
		startYou.change(seed, "me", { name: "Ploy" })
		await startYou.save(SNAPSHOT)
		expect(editSession.savedUnread).toBe(true)
		expect(startYou.people?.[0]?.name).toBe("Ploy")
	})

	test("keeps the edits, and the refusal, when the save is refused", async () => {
		server({
			ok: false,
			error: { code: "invalid_input", exitCode: 2, message: "Nothing was saved." },
		})
		const seed = startYou.peopleOf(SNAPSHOT)
		startYou.change(seed, "me", { name: "Ploy" })
		await startYou.save(SNAPSHOT)
		expect(startYou.people?.[0]?.name).toBe("Ploy")
		expect(startYou.refusal).not.toBeNull()
	})

	test("a blur that changes nothing writes nothing", () => {
		const seed = startYou.peopleOf(SNAPSHOT)
		startYou.change(seed, "me", { name: seed[0]?.name ?? "" })
		expect(startYou.people).toBeNull()
	})
})
