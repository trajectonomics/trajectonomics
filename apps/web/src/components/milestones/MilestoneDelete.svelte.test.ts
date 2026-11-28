import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { brandHouseholdHash } from "../../lib/contract/household-hash.test-support"
import type { MilestonePlan } from "../../lib/view/milestones/plan"
import { DOC, HOUSEHOLD } from "../../lib/view/milestones/plans.test-support"
import MilestoneDelete from "./MilestoneDelete.svelte"

const PLAN: MilestonePlan = {
	name: "base",
	doc: DOC,
	household: HOUSEHOLD,
	contentHash: "content",
	householdHash: brandHouseholdHash("household"),
	asOf: "2026-10-31",
}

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

	test("two conditions naming the same Milestone are both listed, without a duplicated key", () => {
		const doc = {
			...DOC,
			milestones: [
				...(DOC.milestones ?? []),
				{
					id: "twice",
					displayLabel: "Twice",
					combine: "all",
					criteria: [
						{ id: "a", kind: "milestone", milestone: "retire", months: 2 },
						{ id: "b", kind: "milestone", milestone: "retire", months: 3 },
					],
				},
			],
		}
		const body = render(MilestoneDelete, {
			props: { id: "retire", plan: { ...PLAN, doc }, onDone: () => {} },
		}).body
		expect(body).toContain("twice fires 2 months after it")
		expect(body).toContain("twice fires 3 months after it")
	})
})
