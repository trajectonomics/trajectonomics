import { describe, expect, test } from "bun:test"
import type { ProjectionCompare } from "../../contract"
import { statedCompare } from "./fixtures.test-support"
import { milestoneMarksOf } from "./milestone-marks"

/** The stated compare, with the what-if's Milestones changed as a test needs them. */
function compareWith(change: (data: ProjectionCompare) => void): ProjectionCompare {
	const data = statedCompare()
	change(data)
	return data
}

/** The what-if's row of one Milestone, which the fixture states. */
function whatIfRow(data: ProjectionCompare, id: string) {
	const row = data.sides.b.milestones?.find((candidate) => candidate.id === id)
	if (row === undefined) throw new Error(`the what-if states no ${id}`)
	return row
}

/** The plan's row of one Milestone, which the fixture states. */
function planRow(data: ProjectionCompare, id: string) {
	const row = data.sides.a.milestones?.find((candidate) => candidate.id === id)
	if (row === undefined) throw new Error(`the plan states no ${id}`)
	return row
}

describe("the Milestone cards' What-if marks", () => {
	test("a Milestone moved earlier shows the what-if's date with the baseline's beside it", () => {
		expect(milestoneMarksOf(statedCompare())["car-paid-off"]).toEqual({
			off: false,
			whatIf: "1 Oct 2030",
			was: "1 Jan 2031",
		})
	})

	test("a Milestone moved later shows the what-if's date with the baseline's beside it", () => {
		expect(milestoneMarksOf(statedCompare())["net-worth-ten-million"]).toEqual({
			off: false,
			whatIf: "30 Jan 2040",
			was: "30 Mar 2039",
		})
	})

	test("a Milestone reached only in the what-if reads its date beside Not reached", () => {
		expect(milestoneMarksOf(statedCompare())["sabbatical"]).toEqual({
			off: false,
			whatIf: "1 Feb 2041",
			was: "Not reached",
		})
	})

	test("a Milestone the what-if does not reach reads Not reached beside the plan's date", () => {
		const data = compareWith((compare) => {
			whatIfRow(compare, "car-paid-off").date = null
		})
		expect(milestoneMarksOf(data)["car-paid-off"]).toEqual({
			off: false,
			whatIf: "Not reached",
			was: "1 Jan 2031",
		})
	})

	test("a Milestone neither side moves has no mark, so its card stays the plan's own", () => {
		const data = compareWith((compare) => {
			whatIfRow(compare, "net-worth-ten-million").date = planRow(
				compare,
				"net-worth-ten-million",
			).date
			whatIfRow(compare, "sabbatical").date = null
			planRow(compare, "sabbatical").date = null
		})
		const marks = milestoneMarksOf(data)
		expect(marks["net-worth-ten-million"]).toBeUndefined()
		expect(marks["sabbatical"]).toBeUndefined()
	})

	test("a Milestone the what-if no longer declares is marked off", () => {
		const data = compareWith((compare) => {
			compare.sides.b.milestones = compare.sides.b.milestones?.filter(
				(row) => row.id !== "car-paid-off",
			)
			compare.deltas.milestones = compare.deltas.milestones?.filter(
				(row) => row.id !== "car-paid-off",
			)
		})
		expect(milestoneMarksOf(data)["car-paid-off"]).toEqual({ off: true })
	})

	test("with no session there are no marks", () => {
		expect(milestoneMarksOf(null)).toEqual({})
	})
})
