import { describe, expect, test } from "bun:test"
import { scenarioMilestone } from "../../contract"
import { withMilestone, withoutMilestone } from "./document"
import { DOC } from "./plans.test-support"

const RETIRE = scenarioMilestone.parse(DOC.milestones?.[0])

describe("the document with a Milestone put in or taken out", () => {
	test("a Milestone takes the place its id holds, and a new one goes last", () => {
		const replaced = { ...RETIRE, displayLabel: "Gone" }
		const kept = withMilestone(DOC, replaced)
		expect(kept.milestones?.[0]).toEqual(replaced)
		expect(kept.milestones).toHaveLength(DOC.milestones?.length ?? 0)
		const added = withMilestone(
			{ ...DOC, milestones: [] },
			{
				id: "new",
				displayLabel: "New",
				combine: "all",
				criteria: [{ id: "date", kind: "date", on: "2030-01-01" }],
			},
		)
		expect(added.milestones?.at(-1)).toMatchObject({ id: "new" })
	})

	test("taking one out keeps the others in order", () => {
		const removed = withoutMilestone(DOC, "ten-million")
		expect(removed.milestones?.map((entry) => (entry as { id: string }).id)).toEqual([
			"retire",
			"stop-work",
			"double",
		])
	})

	test("taking out the last one leaves the milestones key out, because openretire refuses an empty list", () => {
		const only = { ...DOC, milestones: [RETIRE] }
		const removed = withoutMilestone(only, "retire")
		expect("milestones" in removed).toBe(false)
		expect(removed.flows).toEqual(DOC.flows)
	})

	test("a document that does not hold the Milestone is returned as it is", () => {
		expect(withoutMilestone(DOC, "nowhere")).toBe(DOC)
	})
})
