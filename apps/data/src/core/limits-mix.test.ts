import { describe, expect, test } from "bun:test"
import { estimateLimit, type QuotaReading } from "./limits"
import type { MeterHour, MeterSums } from "./meter-hours"
import { HOUR_MS } from "./rules"

const RESET = "2026-11-26T00:00:00.000Z"

/** A reading at a UTC instant; the default reset is later than every reading here. */
function reading(
	sampledAt: string,
	usedPct: number,
	resetsAt: string | null = RESET,
): QuotaReading {
	return { sampledAt, usedPct, resetsAt }
}

/** A one-day segment whose single hour splits its measures between models. */
function modelHours(models: Record<string, MeterSums>): Map<number, MeterHour> {
	const sums = Object.values(models)
	return new Map([
		[
			Date.parse("2026-11-24T10:00:00.000Z") / HOUR_MS,
			{
				uncached: sums.reduce((total, sum) => total + sum.uncached, 0),
				processed: sums.reduce((total, sum) => total + sum.processed, 0),
				usd: sums.some((sum) => sum.usd === null)
					? null
					: sums.reduce((total, sum) => total + (sum.usd ?? 0), 0),
				models,
			},
		],
	])
}

const ONE_DAY = [reading("2026-11-24T10:00:00.000Z", 20), reading("2026-11-25T10:00:00.000Z", 50)]

describe("estimateLimit models", () => {
	test("attributes a 95% model by dollars and projects the minority priced model from API $", () => {
		const estimate = estimateLimit(
			ONE_DAY,
			modelHours({
				opus: { uncached: 95, processed: 95, usd: 9.5 },
				sonnet: { uncached: 5, processed: 5, usd: 0.5 },
			}),
		)
		const opus = estimate?.byModel.find((entry) => entry.model === "opus")
		const sonnet = estimate?.byModel.find((entry) => entry.model === "sonnet")
		expect(opus).toMatchObject({
			model: "opus",
			tokens: 333,
			points: 30,
			readings: 2,
			rough: false,
		})
		expect(opus?.projected).toBeUndefined()
		expect(opus?.usd).toEqual({ value: 33.33, low: 32.26, high: 34.48 })
		expect(sonnet).toMatchObject({
			model: "sonnet",
			tokens: 333,
			projected: true,
			rough: false,
		})
		expect(estimate?.mix).toEqual([
			{ model: "opus", tokens: 0.95, processed: 0.95, usd: 0.95 },
			{ model: "sonnet", tokens: 0.05, processed: 0.05, usd: 0.05 },
		])
	})

	test("projects each priced model from API $ when a segment is 60/40 mixed", () => {
		const estimate = estimateLimit(
			ONE_DAY,
			modelHours({
				opus: { uncached: 60, processed: 60, usd: 6 },
				sonnet: { uncached: 40, processed: 80, usd: 4 },
			}),
		)
		expect(estimate?.byModel).toHaveLength(2)
		const sonnet = estimate?.byModel.find((entry) => entry.model === "sonnet")
		const opus = estimate?.byModel.find((entry) => entry.model === "opus")
		// Plan API $ capacity is $10 / 30 * 100 = $33.33. Sonnet gets 20 processed/$, Opus gets 10.
		expect(sonnet).toMatchObject({
			model: "sonnet",
			tokens: 333,
			processed: { value: 667, low: 645, high: 690 },
			projected: true,
		})
		expect(opus).toMatchObject({
			model: "opus",
			tokens: 333,
			processed: { value: 333, low: 323, high: 345 },
			projected: true,
		})
		expect(estimate?.mix).toEqual([
			{ model: "sonnet", tokens: 0.4, processed: 0.571, usd: 0.4 },
			{ model: "opus", tokens: 0.6, processed: 0.429, usd: 0.6 },
		])
	})

	test("leaves an unpriced 60/40 segment in the mixed pool only", () => {
		const estimate = estimateLimit(
			ONE_DAY,
			modelHours({
				opus: { uncached: 60, processed: 60, usd: null },
				sonnet: { uncached: 40, processed: 40, usd: null },
			}),
		)
		expect(estimate?.byModel).toEqual([])
	})

	test("measures sub-period solo runs inside a mixed reset period", () => {
		const readings = [
			reading("2026-11-24T10:00:00.000Z", 10),
			reading("2026-11-24T11:00:00.000Z", 20),
			reading("2026-11-24T12:00:00.000Z", 30),
			reading("2026-11-24T13:00:00.000Z", 50),
		]
		const hours = new Map<number, MeterHour>([
			[
				Date.parse("2026-11-24T10:00:00.000Z") / HOUR_MS,
				{
					uncached: 100,
					processed: 100,
					usd: null,
					models: { opus: { uncached: 100, processed: 100, usd: null } },
				},
			],
			[
				Date.parse("2026-11-24T11:00:00.000Z") / HOUR_MS,
				{
					uncached: 100,
					processed: 100,
					usd: null,
					models: { opus: { uncached: 100, processed: 100, usd: null } },
				},
			],
			[
				Date.parse("2026-11-24T12:00:00.000Z") / HOUR_MS,
				{
					uncached: 400,
					processed: 400,
					usd: null,
					models: { sonnet: { uncached: 400, processed: 400, usd: null } },
				},
			],
		])
		const estimate = estimateLimit(readings, hours)
		const opus = estimate?.byModel.find((entry) => entry.model === "opus")
		const sonnet = estimate?.byModel.find((entry) => entry.model === "sonnet")
		// Opus ran 10% -> 30% (20 pts, merged into 1 run of 3 readings) for 200 tokens -> 1000 at 100%.
		expect(opus).toMatchObject({ model: "opus", tokens: 1000, points: 20, readings: 3 })
		expect(opus?.projected).toBeUndefined()
		// Sonnet ran 30% -> 50% (20 pts) for 400 tokens -> 2000 at 100%.
		expect(sonnet).toMatchObject({ model: "sonnet", tokens: 2000, points: 20, readings: 2 })
		expect(sonnet?.projected).toBeUndefined()
	})

	test("falls back to token share when the segment has no price", () => {
		const estimate = estimateLimit(
			ONE_DAY,
			modelHours({
				opus: { uncached: 95, processed: 95, usd: null },
				sonnet: { uncached: 5, processed: 5, usd: null },
			}),
		)
		expect(estimate?.byModel).toHaveLength(1)
		expect(estimate?.byModel[0]?.model).toBe("opus")
		expect(estimate?.byModel[0]?.usd).toBeNull()
		expect(estimate?.mix).toEqual([
			{ model: "opus", tokens: 0.95, processed: 0.95, usd: null },
			{ model: "sonnet", tokens: 0.05, processed: 0.05, usd: null },
		])
	})

	test("mix shares sum to about one, largest processed share first", () => {
		const estimate = estimateLimit(
			ONE_DAY,
			modelHours({
				haiku: { uncached: 6, processed: 6, usd: 6 },
				opus: { uncached: 3, processed: 63, usd: 3 },
				sonnet: { uncached: 1, processed: 31, usd: 1 },
			}),
		)
		expect(estimate?.mix.map((entry) => entry.model)).toEqual(["opus", "sonnet", "haiku"])
		for (const measure of ["tokens", "processed", "usd"] as const) {
			const total = estimate?.mix.reduce((sum, entry) => sum + (entry[measure] ?? 0), 0) ?? 0
			expect(total).toBeCloseTo(1, 2)
		}
	})
})
