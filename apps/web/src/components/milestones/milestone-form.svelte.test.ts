import { afterEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { editSession } from "../../client/edit.svelte.js"
import { brandHouseholdHash } from "../../lib/contract/household-hash.test-support"
import type { MilestonePlan } from "../../lib/view/milestones/plan"
import { DOC, HOUSEHOLD } from "../../lib/view/milestones/plans.test-support"
import MilestoneDrawer from "./MilestoneDrawer.svelte"
import MilestoneForm from "./MilestoneForm.svelte"

const PLAN: MilestonePlan = {
	name: "base",
	doc: DOC,
	household: HOUSEHOLD,
	contentHash: "content",
	householdHash: brandHouseholdHash("household"),
	asOf: "2026-10-31",
}

const form = (entry: unknown = null, plan = PLAN) =>
	render(MilestoneForm, { props: { plan, entry, onDone: () => {} } }).body

afterEach(() => {
	editSession.busy = false
})

const DATE = {
	id: "plain",
	displayLabel: "Plain",
	combine: "all",
	criteria: [{ id: "date", kind: "date", on: "2031-01-01" }],
}

describe("the Milestone form", () => {
	test("a new Milestone fills nothing in: no kind, no fields, and no combine until a second condition", () => {
		const body = form()
		expect(body).toContain("What you call this milestone")
		expect(body).toContain("Every condition is your own: nothing is filled in for you.")
		expect(body).toContain("Choose what the condition waits for")
		expect(body).toContain("Add a condition")
		expect(body).not.toContain('id="criteria.0-date"')
		expect(body).not.toContain('id="criteria.0-amount"')
		expect(body).not.toContain('id="criteria.0-times"')
		expect(body).not.toContain("It is reached when")
	})

	test("a stored date shows its name and date, and a single condition writes no combine", () => {
		const body = form(DATE)
		expect(body).toMatch(/id="milestone-name"[^>]*value="Plain"/)
		expect(body).toMatch(/id="criteria.0-date"[^>]*value="2031-01-01"/)
		expect(body).not.toContain("It is reached when")
	})

	test("two conditions show the combine word, an age shows its person and age, and months show their direction", () => {
		const body = form(DOC.milestones?.[0])
		expect(body).toContain("It is reached when")
		expect(body).toMatch(/id="milestone-combine"[^>]*/)
		expect(body).toContain("All of these")
		expect(body).toContain("Any of these")
		expect(body).toMatch(/id="criteria.0-person"[^>]*/)
		expect(body).toMatch(/id="criteria.0-age"[^>]*value="65"/)
		expect(body).toMatch(/id="criteria.1-months"[^>]*value="6"/)
		expect(body).toContain("Before it")
		// Both selects start with a blank choice, as the kind, figure, comparison and terms selects do.
		expect(body).toContain("Choose whose age it is")
		expect(body).toContain("Choose another milestone")
	})

	test("a figure reaching an amount shows the figure, comparison, amount and terms", () => {
		const body = form(DOC.milestones?.[2])
		expect(body).toMatch(/id="criteria.0-figure"[^>]*/)
		expect(body).toContain("Net worth")
		expect(body).toMatch(/id="criteria.0-amount"[^>]*value="10000000.00"/)
		expect(body).toMatch(/id="criteria.0-comparison"[^>]*/)
		expect(body).toContain("At least")
		expect(body).toMatch(/id="criteria.0-terms"[^>]*/)
	})

	test("a multiple shows its typed times and its other figure", () => {
		const body = form(DOC.milestones?.[3])
		expect(body).toMatch(/id="criteria.0-times"[^>]*value="2.5"/)
		expect(body).toContain("The last 12 months of spending")
		expect(body).toContain("The Accounts you choose")
	})

	test("with no person in the household, At an age is explained with a link to the household", () => {
		const body = form(null, { ...PLAN, household: null })
		expect(body).toContain("At an age needs a person in the household.")
		expect(body).toContain('href="/household/"')
	})

	test("the drawer is titled for the Milestone it opens on", () => {
		const add = render(MilestoneDrawer, {
			props: { open: true, plan: PLAN, id: null, onClose: () => {} },
		}).body
		expect(add).toContain("Add a milestone")
		const edit = render(MilestoneDrawer, {
			props: { open: true, plan: PLAN, id: "retire", onClose: () => {} },
		}).body
		expect(edit).toContain("Edit retire")
	})

	test("the drawer holds no form while it is shut, so New milestone opened again starts empty", () => {
		const shut = render(MilestoneDrawer, {
			props: { open: false, plan: PLAN, id: null, onClose: () => {} },
		}).body
		expect(shut).not.toContain('aria-label="Set the milestone"')
		const again = render(MilestoneDrawer, {
			props: { open: true, plan: PLAN, id: null, onClose: () => {} },
		}).body
		expect(again).toContain('aria-label="Set the milestone"')
		expect(again).toMatch(/id="milestone-name"[^>]*value=""/)
	})
})
