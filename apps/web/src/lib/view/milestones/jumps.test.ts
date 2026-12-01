import { describe, expect, test } from "bun:test"
import { type ItemNames, NO_ITEM_NAMES } from "../item-names"
import type { FocusView } from "../overview/focus"
import { setupFocus } from "../overview/focus-cases"
import { projectionRunFixture } from "../projection/fixtures.test-support"
import type { ViewingRange } from "../viewing-date/range"
import { DEMO } from "../what-if/fixtures.test-support"
import { MILESTONE_ROWS, withMilestones } from "./fixtures.test-support"
import { chartChips, type Jump, milestoneJumps, pickerJumps } from "./jumps"

/** The labels the plan's document states, which are not invented by the page (ADR 0029). */
const NAMES: ItemNames = {
	...NO_ITEM_NAMES,
	milestones: new Map([
		["first-year", "First car"],
		["second-year", "A trip"],
		["tie-a", "Tie first"],
		["tie-b", "Tie second"],
		["later", "A sabbatical"],
		["never", "Never reached"],
	]),
}

describe("milestoneJumps", () => {
	test("puts reached Milestones in date order, keeping Scenario order on a tie", () => {
		const run = withMilestones([
			{ id: "later", reached: true, date: "2040-10-31" },
			{ id: "tie-a", reached: true, date: "2031-01-01" },
			{ id: "tie-b", reached: true, date: "2031-01-01" },
			{ id: "never", reached: false, date: null },
		])
		const jumps = milestoneJumps(run, NAMES)
		expect(jumps?.reached.map((jump) => jump.id)).toEqual(["tie-a", "tie-b", "later"])
		expect(jumps?.unreached.map((jump) => jump.id)).toEqual(["never"])
	})

	test("cuts the CLI date to YYYY-MM and writes the month as a person reads it", () => {
		const jumps = milestoneJumps(withMilestones(MILESTONE_ROWS), NAMES)
		expect(jumps?.reached.map((jump) => jump.month)).toEqual(["2026-12", "2027-10"])
		expect(jumps?.reached.map((jump) => jump.monthText)).toEqual(["Dec 2026", "Oct 2027"])
		expect(
			milestoneJumps(withMilestones([{ id: "x", reached: true, date: "2040-10-31" }]), NAMES)
				?.reached[0]?.monthText,
		).toBe("Oct 2040")
	})

	test("keeps unreached Milestones apart and shows no name for an unnamed id", () => {
		const run = withMilestones([
			{ id: "named", reached: true, date: "2040-10-31" },
			{ id: "unnamed", reached: false, date: null },
		])
		const named = milestoneJumps(run, {
			...NAMES,
			milestones: new Map([["named", "A named trip"]]),
		})
		expect(named?.reached[0]).toMatchObject({ label: "A named trip", unnamed: false })
		expect(named?.unreached[0]).toMatchObject({ label: "unnamed", unnamed: true })
		const unnamed = milestoneJumps(run, NO_ITEM_NAMES)
		expect(unnamed?.reached[0]).toMatchObject({ label: "named", unnamed: true })
	})

	test("is null when the projection has no milestones table", () => {
		expect(milestoneJumps(projectionRunFixture(), NAMES)).toBeNull()
	})
})

describe("pickerJumps", () => {
	test("reads the selected plan's own projection and its labels", () => {
		const jumps = pickerJumps(DEMO, "base")
		expect(jumps?.reached.map((jump) => jump.label)).toEqual(["Car paid off", "10M net worth"])
		expect(jumps?.reached.map((jump) => jump.month)).toEqual(["2031-01", "2039-03"])
		expect(jumps?.unreached.map((jump) => jump.label)).toEqual(["Sabbatical"])
	})

	test("falls back to the first plan for an unknown plan, as chooseScenario does", () => {
		expect(pickerJumps(DEMO, "no-such-plan")).toEqual(pickerJumps(DEMO, "base"))
	})

	test("is null for a failed read, a plan with no milestones, and a Snapshot with no plans", () => {
		const failed = structuredClone(DEMO)
		failed.reads.projections["base"] = {
			argv: [],
			ok: false,
			error: { code: "x", exitCode: 1, message: "no" },
		}
		expect(pickerJumps(failed, "base")).toBeNull()

		const empty = structuredClone(DEMO)
		const base = empty.reads.projections["base"]
		if (base === undefined || !base.ok) throw new Error("the Demo has base")
		base.data.tables = base.data.tables.filter((table) => table.name !== "milestones")
		expect(pickerJumps(empty, "base")).toBeNull()

		const none = structuredClone(DEMO)
		none.params.scenarios = []
		expect(pickerJumps(none, "")).toBeNull()
	})

	test("is null when the milestones table states no Milestone at all", () => {
		const none = structuredClone(DEMO)
		const base = none.reads.projections["base"]
		if (base === undefined || !base.ok) throw new Error("the Demo has base")
		base.data.tables = [
			...base.data.tables.filter((table) => table.name !== "milestones"),
			{ name: "milestones", count: 0, rows: [] },
		]
		expect(pickerJumps(none, "base")).toBeNull()
	})
})

describe("chartChips", () => {
	const RANGE: ViewingRange = { first: "2026-10", asOf: "2026-10", last: "2060-12" }
	const CAR: Jump = {
		id: "car",
		label: "Car paid off",
		unnamed: false,
		month: "2031-01",
		monthText: "Jan 2031",
	}
	/** An answer with the stop point under test; the rest is the setup answer. */
	function withStop(kind: FocusView["kind"], stopDate: string | null): FocusView {
		return { ...setupFocus("plan"), kind, stopDate }
	}

	test("adds Stop work at the stop and Plan ends at the horizon, in date order", () => {
		const chips = chartChips([CAR], withStop("reachable", "2040-10-01"), "2060-12-31", RANGE)
		expect(chips.map((chip) => chip.id)).toEqual(["car", "flag:stop", "flag:end"])
		expect(chips[1]).toEqual({
			id: "flag:stop",
			label: "Stop work",
			unnamed: false,
			month: "2040-10",
			monthText: "Oct 2040",
		})
		expect(chips[2]).toEqual({
			id: "flag:end",
			label: "Plan ends",
			unnamed: false,
			month: "2060-12",
			monthText: "Dec 2060",
		})
	})

	test("says Runs out when the plan runs out, and has no stop chip when the chart has no stop", () => {
		const runsOut = chartChips([], withStop("runsOut", "2053-02-01"), "2060-12-31", RANGE)
		expect(runsOut.map((chip) => [chip.id, chip.label])).toEqual([
			["flag:stop", "Runs out"],
			["flag:end", "Plan ends"],
		])
		const unreachable = chartChips([], withStop("unreachable", null), "2060-12-31", RANGE)
		expect(unreachable.map((chip) => chip.id)).toEqual(["flag:end"])
	})

	test("has no end chip when the run states no horizon", () => {
		const chips = chartChips([], withStop("reachable", "2040-10-01"), null, RANGE)
		expect(chips.map((chip) => chip.id)).toEqual(["flag:stop"])
	})

	test("leaves out a flag whose month is outside the viewing range", () => {
		const stopOnly = chartChips([], withStop("reachable", "2040-10-01"), "2060-12-31", {
			first: "2026-10",
			asOf: "2026-10",
			last: "2053-12",
		})
		expect(stopOnly.map((chip) => chip.id)).toEqual(["flag:stop"])
		const endOnly = chartChips([], withStop("reachable", "2040-10-01"), "2060-12-31", {
			first: "2026-10",
			asOf: "2026-10",
			last: "2039-12",
		})
		expect(endOnly).toEqual([])
	})

	test("leaves out a flag a reached Milestone already states with the same label and month", () => {
		const stop: Jump = {
			id: "stop",
			label: "Stop work",
			unnamed: false,
			month: "2040-10",
			monthText: "Oct 2040",
		}
		const ends: Jump = {
			id: "end",
			label: "Plan ends",
			unnamed: false,
			month: "2060-12",
			monthText: "Dec 2060",
		}
		const chips = chartChips([stop, ends], withStop("reachable", "2040-10-01"), "2060-12-31", RANGE)
		expect(chips.map((chip) => chip.id)).toEqual(["stop", "end"])
	})

	test("sorts by month and keeps Milestones before flags in the same month", () => {
		const later: Jump = {
			...CAR,
			id: "later",
			label: "A trip",
			month: "2040-10",
			monthText: "Oct 2040",
		}
		const chips = chartChips([later, CAR], withStop("reachable", "2040-10-01"), "2040-10-31", RANGE)
		expect(chips.map((chip) => chip.id)).toEqual(["car", "later", "flag:stop", "flag:end"])
	})
})
