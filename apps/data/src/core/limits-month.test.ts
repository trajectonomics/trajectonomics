import { describe, expect, test } from "bun:test"
import type { LimitEstimate } from "./limits"
import { monthFromWeek } from "./limits-month"

/** A synthetic week with one model measured on its own windows and a two-model mix. */
const week: LimitEstimate = {
	tokens: 100,
	low: 90,
	high: 110,
	processed: { value: 200, low: 180, high: 220 },
	usd: { value: 5, low: 4, high: 6 },
	points: 20,
	readings: 3,
	rough: false,
	mix: [
		{ model: "opus", tokens: 0.7, processed: 0.65, usd: 0.6 },
		{ model: "sonnet", tokens: 0.3, processed: 0.35, usd: 0.4 },
	],
	byModel: [
		{
			model: "opus",
			tokens: 70,
			low: 63,
			high: 77,
			processed: { value: 130, low: 117, high: 143 },
			usd: { value: 3, low: 2.4, high: 3.6 },
			points: 20,
			readings: 3,
			rough: false,
		},
	],
}

describe("monthFromWeek", () => {
	test("scales every model's estimate with the week and leaves the mix alone", () => {
		const month = monthFromWeek(week)
		expect(month?.mix).toBe(week.mix)
		expect(month).toMatchObject({
			tokens: 428,
			low: 385,
			high: 471,
			processed: { value: 857, low: 771, high: 942 },
			usd: { value: 21.43, low: 17.14, high: 25.71 },
			points: 20,
			readings: 3,
			rough: false,
			derived: true,
		})
		expect(month?.byModel).toEqual([
			{
				model: "opus",
				tokens: 300,
				low: 270,
				high: 330,
				processed: { value: 557, low: 501, high: 612 },
				usd: { value: 12.86, low: 10.29, high: 15.43 },
				points: 20,
				readings: 3,
				rough: false,
				derived: true,
			},
		])
	})

	test("keeps no estimate when the week has none", () => {
		expect(monthFromWeek(null)).toBeNull()
	})
})
