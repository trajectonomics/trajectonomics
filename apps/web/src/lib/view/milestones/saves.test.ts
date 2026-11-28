import { describe, expect, test } from "bun:test"
import { scenarioMilestone } from "../../contract"
import { buildMilestone } from "./build"
import { CONTEXT, DOC, HOUSEHOLD, STOP_WORK_ENTRY } from "./plans.test-support"
import { draftOf } from "./read"
import { householdToSend, milestoneSaves, sameJson } from "./saves"

const RETIRE = scenarioMilestone.parse(DOC.milestones?.[0])
const STOP_WORK = scenarioMilestone.parse(DOC.milestones?.[1])
const STOP_WORK_ANCHOR = { path: "milestones.stop-work.criteria.age.on", person: "me", age: 60 }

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

	test("a renamed Milestone whose anchor is not last sends no household write", () => {
		const built = buildMilestone(
			{ ...draftOf(STOP_WORK_ENTRY, HOUSEHOLD), name: "Retire early" },
			{ ...CONTEXT, stored: STOP_WORK_ENTRY },
		)
		if (!built.ok) throw new Error("the stored Milestone saves")
		const saves = milestoneSaves({ doc: DOC, household: HOUSEHOLD }, built.milestone, built.anchors)
		// The household's first anchor is stop-work's: the old order comparison moved it last and wrote it again.
		expect(HOUSEHOLD.anchors[0]).toEqual(STOP_WORK_ANCHOR)
		expect(saves.document).not.toBeNull()
		expect(saves.household).toBeNull()
	})

	test("an unlabelled Milestone whose name stays its id sends no plan write", () => {
		const entry = {
			id: "quiet",
			combine: "all" as const,
			criteria: [{ id: "age", kind: "date" as const, on: "2030-01-01" }],
		}
		const shaped = {
			...HOUSEHOLD,
			anchors: [{ ...STOP_WORK_ANCHOR, path: "milestones.quiet.criteria.age.on" }],
		}
		const built = buildMilestone(draftOf(entry, shaped), {
			...CONTEXT,
			stored: entry,
			household: shaped,
		})
		if (!built.ok) throw new Error("the unlabelled Milestone saves")
		expect("displayLabel" in built.milestone).toBe(false)
		const saves = milestoneSaves(
			{ doc: { ...DOC, milestones: [entry] }, household: shaped },
			built.milestone,
			built.anchors,
		)
		expect(saves).toEqual({ document: null, household: null })
	})
})

describe("the household a save sends", () => {
	test("nothing is sent without a household or without an anchor", () => {
		expect(householdToSend(null, [STOP_WORK_ANCHOR])).toBeNull()
		expect(householdToSend(HOUSEHOLD, [])).toBeNull()
	})

	test("an anchor its household already states at its path is no write, wherever it sits", () => {
		expect(householdToSend(HOUSEHOLD, [STOP_WORK_ANCHOR])).toBeNull()
		expect(householdToSend(HOUSEHOLD, [HOUSEHOLD.anchors[1]!])).toBeNull()
	})

	test("a changed age writes the whole household, with the anchor last as householdWithAnchor puts it", () => {
		const moved = { ...STOP_WORK_ANCHOR, age: 61 }
		const sent = householdToSend(HOUSEHOLD, [moved])
		expect(sent?.anchors.at(-1)).toEqual(moved)
		expect(sent?.people).toEqual(HOUSEHOLD.people)
	})

	test("an anchor the household does not hold is added", () => {
		const fresh = { path: "milestones.quiet.criteria.age.on", person: "me", age: 55 }
		const sent = householdToSend(HOUSEHOLD, [fresh])
		expect(sent?.anchors).toHaveLength(HOUSEHOLD.anchors.length + 1)
		expect(sent?.anchors).toContainEqual(fresh)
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
