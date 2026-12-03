import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { brandHouseholdHash } from "../../lib/contract/household-hash.test-support"
import type { MilestonePlan } from "../../lib/view/milestones/plan"
import { DOC, HOUSEHOLD } from "../../lib/view/milestones/plans.test-support"
import MilestoneCardActions from "./MilestoneCardActions.svelte"

const PLAN: MilestonePlan = {
	name: "base",
	doc: DOC,
	household: HOUSEHOLD,
	contentHash: "content",
	householdHash: brandHouseholdHash("household"),
	asOf: "2026-10-31",
}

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
		expect(body).toContain("openretire scenario apply")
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
