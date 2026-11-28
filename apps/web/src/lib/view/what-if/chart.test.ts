import { describe, expect, test } from "bun:test"
import { NO_PEOPLE } from "../item-names"
import { baselineRun } from "./baseline"
import { whatIfSeries } from "./chart"
import { DEMO, demoLens } from "./fixtures.test-support"

describe("the chart", () => {
	test("draws the what-if solid over the baseline dashed, and names both", () => {
		const lens = demoLens()
		const series = whatIfSeries(lens.run ?? failing(), baselineRun(DEMO, "base"), "both", NO_PEOPLE)
		expect(series.map((entry) => entry.name)).toEqual([
			"What-if: Net worth in future money",
			"Baseline: Net worth in future money",
		])
		expect(series.map((entry) => entry.dashed === true)).toEqual([false, true])
	})

	test("with no baseline run it draws the what-if alone", () => {
		const lens = demoLens()
		expect(whatIfSeries(lens.run ?? failing(), null, "real", NO_PEOPLE)).toHaveLength(1)
	})

	test("with amounts hidden only the what-if series remain, none dashed and none named Baseline", () => {
		const lens = demoLens()
		const baseline = baselineRun(DEMO, "base")
		const hidden = whatIfSeries(lens.run ?? failing(), baseline, "nominal", NO_PEOPLE, true)
		expect(hidden.map((entry) => entry.name)).toEqual(["What-if: Net worth in future money"])
		expect(hidden.every((entry) => entry.dashed !== true)).toBe(true)
		expect(hidden.some((entry) => entry.name.includes("Baseline"))).toBe(false)
	})

	test("with amounts shown the series are unchanged, and hiding is off by default", () => {
		const lens = demoLens()
		const baseline = baselineRun(DEMO, "base")
		const shown = whatIfSeries(lens.run ?? failing(), baseline, "nominal", NO_PEOPLE, false)
		expect(shown.map((entry) => entry.name)).toEqual([
			"What-if: Net worth in future money",
			"Baseline: Net worth in future money",
		])
		expect(shown.map((entry) => entry.dashed === true)).toEqual([false, true])
		expect(
			whatIfSeries(lens.run ?? failing(), baseline, "nominal", NO_PEOPLE).map(
				(entry) => entry.name,
			),
		).toEqual(["What-if: Net worth in future money", "Baseline: Net worth in future money"])
	})
})
function failing(): never {
	throw new Error("the Demo has a run")
}
