import { describe, expect, test } from "bun:test"
import { projectionRunFixture } from "../projection/fixtures.test-support"
import { DEMO } from "../what-if/fixtures.test-support"
import { rollupsOf } from "./cashflow"
import { cashflowRunFixture } from "./fixtures.test-support"
import { cashflowYearAt } from "./year"

const RUN = cashflowRunFixture()

/** One plan's projection run from the Demo Snapshot. */
function demoRun(plan: string) {
	const read = DEMO.reads.projections[plan]
	if (read === undefined || !read.ok) throw new Error(`the Demo projects ${plan}`)
	return read.data
}

describe("cashflowYearAt", () => {
	test("shows the roll-up that holds a month, with the span that holds it", () => {
		const year = cashflowYearAt(RUN, "2027-10")
		expect(year.rollup?.index).toBe(1)
		expect(year.sentence).toBe("Oct 2027 is in the year from 31 Oct 2027 to 30 Oct 2028.")
	})

	test("the As-of month is in the first roll-up", () => {
		const year = cashflowYearAt(RUN, "2026-10")
		expect(year.rollup?.index).toBe(0)
		expect(year.sentence).toBe("Oct 2026 is in the year from 31 Oct 2026 to 30 Oct 2027.")
	})

	test("a month before the plan starts shows the first roll-up and says so", () => {
		const year = cashflowYearAt(RUN, "2025-03")
		expect(year.rollup?.index).toBe(0)
		expect(year.sentence).toBe("Mar 2025 is before the plan starts, so this is its first year.")
	})

	test("a month after the plan ran out shows the last roll-up with the run-out sentence", () => {
		const run = demoRun("retire-early")
		const last = rollupsOf(run).at(-1)
		if (last === undefined) throw new Error("the Demo has a roll-up")
		const year = cashflowYearAt(run, "2053-03")
		expect(year.rollup).toEqual(last)
		expect(year.sentence).toBe("The plan runs out on 1 Feb 2053, so this is its last year.")
	})

	test("a run with no roll-up shows none", () => {
		expect(cashflowYearAt(projectionRunFixture({ tables: [] }), "2026-10")).toEqual({
			rollup: null,
			sentence: null,
		})
	})
})
