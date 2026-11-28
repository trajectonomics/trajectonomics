import { describe, expect, test } from "bun:test"
import { scenarioMilestone } from "../../contract"
import { buildMilestone } from "./build"
import { CONTEXT, DOC, HOUSEHOLD } from "./plans.test-support"
import { draftOf } from "./read"
import { milestoneSaves, sameJson } from "./saves"

const RETIRE = scenarioMilestone.parse(DOC.milestones?.[0])
const STOP_WORK = scenarioMilestone.parse(DOC.milestones?.[1])

/** The stored retire, read back and rebuilt, which states the same keys in another order. */
function rebuiltRetire() {
	const result = buildMilestone(draftOf(DOC.milestones?.[0], HOUSEHOLD), {
		...CONTEXT,
		stored: DOC.milestones?.[0],
	})
	if (!result.ok) throw new Error("the stored Milestone saves")
	return result
}

describe("which writes a save needs", () => {
	test("a stored Milestone, read back and rebuilt, changes no document and no anchor", () => {
		const saves = milestoneSaves({ doc: DOC, household: HOUSEHOLD }, RETIRE, [])
		expect(saves).toEqual({ document: null, household: null })
		const own = rebuiltRetire()
		expect(milestoneSaves({ doc: DOC, household: HOUSEHOLD }, own.milestone, own.anchors)).toEqual({
			document: null,
			household: null,
		})
	})

	test("an age moved keeps the document as it was and writes the household alone", () => {
		const anchor = { path: "milestones.stop-work.criteria.age.on", person: "me", age: 61 }
		const saves = milestoneSaves({ doc: DOC, household: HOUSEHOLD }, STOP_WORK, [anchor])
		expect(saves.document).toBeNull()
		expect(saves.household?.anchors).toContainEqual(anchor)
	})

	test("a new Milestone is appended last, and its anchor is added to the household", () => {
		const fresh = {
			id: "ready",
			displayLabel: "Ready",
			combine: "all" as const,
			criteria: [{ id: "date", kind: "date" as const, on: "2030-01-01" }],
		}
		const saves = milestoneSaves({ doc: DOC, household: HOUSEHOLD }, fresh, [
			{ path: "milestones.ready.criteria.date.on", person: "me", age: 50 },
		])
		expect(saves.document?.milestones?.at(-1)).toEqual(fresh)
		expect(saves.document?.milestones?.slice(0, -1)).toEqual(DOC.milestones)
		expect(saves.household?.anchors).toHaveLength(HOUSEHOLD.anchors.length + 1)
	})

	test("a plan with no household writes no household", () => {
		const saves = milestoneSaves({ doc: DOC, household: null }, RETIRE, [
			{ path: "milestones.retire.criteria.age.on", person: "me", age: 65 },
		])
		expect(saves.document).toBeNull()
		expect(saves.household).toBeNull()
	})
})

describe("sameJson", () => {
	test("compares values, not the order of their keys", () => {
		expect(sameJson({ a: 1, b: [2, { c: 3 }] }, { b: [2, { c: 3 }], a: 1 })).toBe(true)
		expect(sameJson({ a: 1 }, { a: 2 })).toBe(false)
		expect(sameJson([1, 2], [2, 1])).toBe(false)
		expect(sameJson({ a: 1 }, { a: 1, b: 2 })).toBe(false)
	})
})
