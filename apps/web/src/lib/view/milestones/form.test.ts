import { describe, expect, test } from "bun:test"
import { brandHouseholdHash } from "../../contract/household-hash.test-support"
import { buildMilestone } from "./build"
import { emptyCriterion, emptyDraft } from "./draft"
import { milestoneContextOf } from "./form"
import type { MilestonePlan } from "./plan"
import { DOC, HOUSEHOLD } from "./plans.test-support"

/** An entry the contract cannot parse, whose id a new Milestone's slug must still avoid. */
const ODD = { id: "ready", combine: "all" }

const PLAN: MilestonePlan = {
	name: "base",
	doc: { ...DOC, milestones: [...(DOC.milestones ?? []), ODD] },
	household: HOUSEHOLD,
	contentHash: "content",
	householdHash: brandHouseholdHash("household"),
	asOf: "2026-10-31",
}

describe("what the Milestone form reads from a plan", () => {
	test("a new id avoids an unparsed entry's id too", () => {
		const context = milestoneContextOf(PLAN, null)
		expect(context.otherIds).toContain("ready")
		const result = buildMilestone(
			{
				...emptyDraft(),
				name: "Ready",
				criteria: [{ ...emptyCriterion(), kind: "date", date: "2030-01-01" }],
			},
			context,
		)
		expect(result).toMatchObject({ ok: true, milestone: { id: "ready-2" } })
	})

	test("the entry being edited is not among the other ids", () => {
		const entry = DOC.milestones?.[0]
		expect(milestoneContextOf(PLAN, entry).otherIds).not.toContain("retire")
	})
})
