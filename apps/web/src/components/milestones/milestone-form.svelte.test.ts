import { afterEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { editSession } from "../../client/edit.svelte.js"
import { brandHouseholdHash } from "../../lib/contract/household-hash.test-support"
import type { MilestonePlan } from "../../lib/view/milestones/plan"
import { DOC, HOUSEHOLD } from "../../lib/view/milestones/plans.test-support"
import MilestoneCardActions from "./MilestoneCardActions.svelte"
import MilestoneDelete from "./MilestoneDelete.svelte"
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
})

describe("the Milestone drawer's delete", () => {
	test("a Milestone an item names says what names it, and offers no delete", () => {
		const body = render(MilestoneDelete, {
			props: { id: "retire", plan: PLAN, onDone: () => {} },
		}).body
		expect(body).toContain("Delete retire? It cannot be deleted while these name it:")
		expect(body).toContain("salary stops at it")
		expect(body).toContain("fund stops paying at it")
		expect(body).toContain("Change those first, then delete it.")
		expect(body).not.toContain("Delete retire from this plan?")
	})

	test("a Milestone nothing names asks before it is deleted", () => {
		const body = render(MilestoneDelete, {
			props: { id: "ten-million", plan: PLAN, onDone: () => {} },
		}).body
		expect(body).toContain("Delete ten-million from this plan?")
		expect(body).toContain("its conditions is dropped")
		expect(body).not.toContain("cannot be deleted while")
	})
})

describe("a Milestone card's controls", () => {
	test("an entry the form cannot show keeps Delete and says to change it with traj", () => {
		const double = DOC.milestones?.[3] as { criteria: { den: number }[] }
		const doc = {
			...DOC,
			milestones: (DOC.milestones ?? []).map((one) =>
				one === DOC.milestones?.[3]
					? { ...double, criteria: [{ ...double.criteria[0]!, den: 3 }] }
					: one,
			),
		}
		const body = render(MilestoneCardActions, {
			props: {
				id: "double",
				plan: { ...PLAN, doc },
				editable: true,
				onEdit: () => {},
				onDelete: () => {},
			},
		}).body
		expect(body).toContain("Delete double")
		expect(body).not.toContain("Edit double")
		expect(body).toContain("cannot be shown in the form")
		expect(body).toContain("traj scenario apply")
	})

	test("an entry the contract cannot parse offers Delete, and the same note", () => {
		const doc = {
			...DOC,
			milestones: [
				...(DOC.milestones ?? []),
				{ id: "odd", combine: "all", criteria: [{ id: "x", kind: "weird" }] },
			],
		}
		const body = render(MilestoneCardActions, {
			props: {
				id: "odd",
				plan: { ...PLAN, doc },
				editable: true,
				onEdit: () => {},
				onDelete: () => {},
			},
		}).body
		expect(body).toContain("Delete odd")
		expect(body).not.toContain("Edit odd")
		expect(body).toContain("cannot be shown in the form")
	})

	test("an entry the form can show offers Edit and Delete", () => {
		const body = render(MilestoneCardActions, {
			props: { id: "retire", plan: PLAN, editable: true, onEdit: () => {}, onDelete: () => {} },
		}).body
		expect(body).toContain("Edit retire")
		expect(body).toContain("Delete retire")
		expect(body).not.toContain("cannot be shown")
	})

	test("without an edit session, or for an entry the document lost, no control shows", () => {
		const hidden = render(MilestoneCardActions, {
			props: { id: "retire", plan: PLAN, editable: false, onEdit: () => {}, onDelete: () => {} },
		}).body
		expect(hidden).not.toContain("Delete retire")
		const lost = render(MilestoneCardActions, {
			props: { id: "nowhere", plan: PLAN, editable: true, onEdit: () => {}, onDelete: () => {} },
		}).body
		expect(lost).not.toContain("Delete nowhere")
	})
})
