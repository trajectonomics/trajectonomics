import { describe, expect, test } from "bun:test"
import type { SegmentSums } from "./limits-measures"
import { soloModel } from "./limits-solo"

/** A synthetic segment that splits 100 uncached tokens between two models. */
function segment(models: SegmentSums["models"], usd: number, unpriced: boolean): SegmentSums {
	return { uncached: 100, processed: 100, usd, unpriced, models }
}

describe("soloModel", () => {
	test("uses uncached tokens when a row was unpriced, so a 60% priced model is not solo", () => {
		const sums = segment(
			{
				"deepseek-v4.1-flash": { uncached: 60, processed: 60, usd: 6, unpriced: false },
				"made-up-model": { uncached: 40, processed: 40, usd: 0, unpriced: true },
			},
			6,
			true,
		)
		expect(soloModel(sums)).toBeNull()
	})

	test("still finds a 95% priced model solo alongside a small unpriced model", () => {
		const sums = segment(
			{
				"deepseek-v4.1-flash": { uncached: 95, processed: 95, usd: 6, unpriced: false },
				"made-up-model": { uncached: 5, processed: 5, usd: 0, unpriced: true },
			},
			6,
			true,
		)
		expect(soloModel(sums)).toBe("deepseek-v4.1-flash")
	})

	test("decides by dollars only when every row was priced", () => {
		const sums = segment(
			{
				"deepseek-v4.1-flash": { uncached: 60, processed: 60, usd: 9.5, unpriced: false },
				"claude-sonnet-5-5": { uncached: 40, processed: 40, usd: 0.5, unpriced: false },
			},
			10,
			false,
		)
		expect(soloModel(sums)).toBe("deepseek-v4.1-flash")
	})
})
