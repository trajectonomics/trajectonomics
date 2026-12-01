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

beforeEach(() => {
	replaceSnapshot(SNAPSHOT)
	editSession.token = "token"
	editSession.clear()
	startYou.reset()
	setTestUrl("http://127.0.0.1/start/you/")
})

afterEach(() => {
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
		startYou.setGender(seed, "me", "man")
		expect(page()).toContain('<option value="85" selected="">85</option>')
		startYou.setGender(startYou.peopleOf(SNAPSHOT), "me", "woman")
		expect(page()).toContain('<option value="90" selected="">90</option>')
		startYou.setLife(startYou.peopleOf(SNAPSHOT), "me", 80)
		startYou.setGender(startYou.peopleOf(SNAPSHOT), "me", "man")
		expect(page()).toContain('<option value="80" selected="">80</option>')
		expect(page()).not.toContain('<option value="85" selected="">85</option>')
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
		startYou.addDependent(seed, "child", AS_OF)
		expect(page()).toContain('<option value="2021" selected="">2021 · turns 5 this year</option>')
	})
})

describe("step You where a page cannot write", () => {
	test("draws the form read-only, with SavingOff and no primary", () => {
		editSession.token = null
		const body = page()
		expect(body).toContain("Saving is off here. To save, run")
		expect(body).toContain('id="you-me-name" class=')
		expect(body).toContain("disabled")
		expect(body).not.toContain("+ Add partner")
		expect(body).not.toContain(">Next: work<")
	})
})
