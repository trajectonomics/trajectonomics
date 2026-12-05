import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { startWork } from "../../client/start-work.svelte.js"
import { addIncome, setIncome, setJob } from "../../client/start-work-actions"
import { workChanged } from "../../client/start-work-answers"
import { planLedger, setupHousehold } from "../../lib/view/start/route-fixtures.test-support"
import { LOADING } from "../../lib/view/state"
import StartWorkPage from "../pages/StartWorkPage.svelte"

const SINGLE = planLedger({ parts: { household: setupHousehold({ work: null }) } })

/** The same holder as the plan stores them, so re-picking Teacher is no change. */
const EMPLOYED = planLedger({ parts: { household: setupHousehold() } })

/** A Snapshot with hashes the body can name, so a save reaches the local checks. */
const VALID = planLedger({
	parts: {
		contentHash: `jcs1:sha256:${"a".repeat(64)}`,
		householdHash: `jcs1:sha256:${"b".repeat(64)}`,
		household: setupHousehold({ work: null }),
	},
})

/** The same holder with a partner, both stating no job. */
const COUPLE = planLedger({
	parts: {
		household: {
			...setupHousehold({ work: null }),
			people: [
				{
					id: "me",
					displayLabel: "Ploy",
					role: "holder",
					born: "2003-06",
					lifeExpectancy: 90,
					gender: "woman",
				},
				{
					id: "partner",
					displayLabel: "Ton",
					role: "partner",
					born: "2002-03",
					lifeExpectancy: 85,
					gender: "man",
				},
			],
		},
	},
})

/** A taxed single whose job suggests no label, so a new row clears the tax. */
const TAXED = planLedger({
	parts: { household: setupHousehold({ work: "other" }), taxed: true },
})

const page = (): string => render(StartWorkPage).body
const realFetch = globalThis.fetch
let calls = 0

beforeEach(() => {
	replaceSnapshot(SINGLE)
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startWork.reset()
	calls = 0
	globalThis.fetch = (async () => {
		calls += 1
		return Response.json({ ok: true, snapshot: SINGLE })
	}) as unknown as typeof fetch
	setTestUrl("http://127.0.0.1/start/work/")
})

afterEach(() => {
	globalThis.fetch = realFetch
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
	startWork.reset()
})

afterAll(() => snapshotLoader.replace(LOADING))

describe("step Work's job chips", () => {
	test("set the person's work and add the job's pay row", () => {
		setJob(startWork, SINGLE, startWork.peopleOf(SINGLE), "me", "business")
		expect(startWork.peopleOf(SINGLE).find((person) => person.id === "me")).toMatchObject({
			work: "business",
		})
		expect(startWork.incomesOf(SINGLE)).toEqual([
			{
				id: "in-1",
				label: "Earnings",
				amount: "",
				frequency: "monthly",
				earned: true,
				owner: "me",
				kind: "pay",
			},
		])
		expect(page()).toContain('value="Earnings"')
	})

	test("relabel an existing pay row rather than adding another", () => {
		setJob(startWork, SINGLE, startWork.peopleOf(SINGLE), "me", "office")
		setJob(startWork, SINGLE, startWork.peopleOf(SINGLE), "me", "freelance")
		expect(startWork.incomesOf(SINGLE)).toHaveLength(1)
		expect(startWork.incomesOf(SINGLE)[0]?.label).toBe("Earnings")
	})

	test("re-picking the stored job is no change and adds no row", () => {
		setJob(startWork, EMPLOYED, startWork.peopleOf(EMPLOYED), "me", "teacher")
		expect(startWork.incomesOf(EMPLOYED)).toEqual([])
		expect(workChanged(startWork, EMPLOYED)).toBe(false)
	})
})

describe("step Work's income rows", () => {
	test("Add other income adds an unearned monthly row with an empty amount", () => {
		addIncome(startWork, SINGLE, [], "me", "other")
		const [row] = startWork.incomesOf(SINGLE)
		expect(row).toMatchObject({ label: "", amount: "", frequency: "monthly", earned: false })
		const body = page()
		expect(body).toContain('<option value="monthly" selected="">a month</option>')
		expect(body).toContain('<option value="no" selected="">No</option>')
	})

	test("+ Bonus adds a yearly earned row named Bonus", () => {
		addIncome(startWork, SINGLE, [], "me", "bonus")
		const [row] = startWork.incomesOf(SINGLE)
		expect(row).toMatchObject({
			label: "Bonus",
			amount: "",
			frequency: "annual",
			earned: true,
		})
		const body = page()
		expect(body).toContain('<option value="annual" selected="">a year</option>')
		expect(body).toContain('<option value="yes" selected="">Yes</option>')
	})

	test("two identical Bonus rows draw two lines instead of crashing", () => {
		for (let count = 0; count < 2; count += 1)
			addIncome(startWork, SINGLE, startWork.incomesOf(SINGLE), "me", "bonus")
		for (const row of startWork.incomesOf(SINGLE))
			setIncome(startWork, SINGLE, startWork.incomesOf(SINGLE), row.id, { amount: "5000" })
		const lines = page().split("Bonus ฿5,000/yr").length - 1
		expect(lines).toBeGreaterThanOrEqual(2)
	})

	test("a blank name shows its plain words on that row", async () => {
		replaceSnapshot(VALID)
		addIncome(startWork, VALID, [], "me", "other")
		const [row] = startWork.incomesOf(VALID)
		setIncome(startWork, VALID, startWork.incomesOf(VALID), row!.id, { amount: "1000" })
		await startWork.save(VALID)
		const body = page()
		expect(calls).toBe(0)
		expect(body).toContain('id="work-in-1-problem"')
		expect(body).toContain("Name this income, or remove this row.")
		expect(body).not.toContain("Too small")
	})
})

describe("step Work with and without a partner", () => {
	test("asks Whose, and how the two share money, only with a partner", () => {
		addIncome(startWork, SINGLE, [], "me", "other")
		expect(page()).not.toContain("Whose?")
		expect(page()).not.toContain("How do you two share money?")
		replaceSnapshot(COUPLE)
		addIncome(startWork, COUPLE, [], "me", "other")
		expect(page()).toContain("Whose?")
		expect(page()).toContain("How do you two share money?")
	})

	test("draws one block per adult, headed with the person's name", () => {
		replaceSnapshot(COUPLE)
		expect(page()).toContain(">Ploy</legend>")
		expect(page()).toContain(">Ton</legend>")
	})
})

describe("step Work's Next", () => {
	test("stays on the page with the message on a row whose amount is empty", async () => {
		addIncome(startWork, SINGLE, [], "me", "bonus")
		await startWork.save(SINGLE)
		expect(calls).toBe(0)
		expect(page()).toContain("Enter an amount, or remove this row.")
		expect(page()).toContain('id="work-in-1-problem"')
	})

	test("refuses a decimal comma on the row and sends no request", async () => {
		addIncome(startWork, SINGLE, [], "me", "bonus")
		const [row] = startWork.incomesOf(SINGLE)
		setIncome(startWork, SINGLE, startWork.incomesOf(SINGLE), row!.id, { amount: "9000,50" })
		await startWork.save(SINGLE)
		expect(calls).toBe(0)
		expect(page()).toContain("Enter an amount, or remove this row.")
		expect(page()).toContain('id="work-in-1-problem"')
	})

	test("says above Next when the new income makes the Tax step ask again", () => {
		replaceSnapshot(TAXED)
		addIncome(startWork, TAXED, [], "me", "other")
		expect(page()).toContain("You changed your income, so the Tax step will ask again.")
	})
})

describe("step Work where a page cannot write", () => {
	test("draws the form read-only, with SavingOff and no primary", () => {
		editSession.token = null
		const body = page()
		expect(body).toContain("Saving is off here. To save, run")
		expect(body).not.toContain("+ Add other income")
		expect(body).not.toContain(">Next: spending<")
	})
})
