import { describe, expect, test } from "bun:test"
import { estimateLimit, type QuotaReading } from "./limits"
import { sumsBetween } from "./limits-measures"
import type { MeterHour } from "./meter-hours"
import { HOUR_MS } from "./rules"

const RESET = "2026-11-26T00:00:00.000Z"

/** A reading at a UTC instant; the default reset is later than every reading in a test. */
function reading(
	sampledAt: string,
	usedPct: number,
	resetsAt: string | null = RESET,
): QuotaReading {
	return { sampledAt, usedPct, resetsAt }
}

/**
 * Hourly measures keyed by epoch hour. A test that does not price anything leaves `usd` null, and
 * one that does not count cache reads leaves `processed` equal to `uncached`.
 */
function hours(
	entries: readonly (readonly [string, number, Partial<MeterHour>?])[],
): Map<number, MeterHour> {
	return new Map(
		entries.map(([at, uncached, overrides]) => [
			Date.parse(at) / HOUR_MS,
			{ uncached, processed: uncached, usd: 0, unpriced: true, models: {}, ...overrides },
		]),
	)
}

describe("sumsBetween", () => {
	const TEN = Date.parse("2026-11-24T10:00:00.000Z") / HOUR_MS
	const ELEVEN = Date.parse("2026-11-24T11:00:00.000Z") / HOUR_MS

	test("sums each model's dollars and marks the segment unpriced when one hour was unpriced", () => {
		const meterHours = new Map<number, MeterHour>([
			[
				TEN,
				{
					uncached: 200,
					processed: 400,
					usd: 5,
					unpriced: false,
					models: {
						opus: { uncached: 180, processed: 360, usd: 4, unpriced: false },
						sonnet: { uncached: 20, processed: 40, usd: 1, unpriced: false },
					},
				},
			],
			[
				ELEVEN,
				{
					uncached: 100,
					processed: 100,
					usd: 0,
					unpriced: true,
					models: { opus: { uncached: 100, processed: 100, usd: 0, unpriced: true } },
				},
			],
		])
		const sums = sumsBetween(meterHours, "2026-11-24T10:00:00.000Z", "2026-11-24T12:00:00.000Z")
		expect(sums.uncached).toBe(300)
		expect(sums.processed).toBe(500)
		expect(sums.usd).toBe(5)
		expect(sums.unpriced).toBe(true)
		expect(sums.models["opus"]).toEqual({
			uncached: 280,
			processed: 460,
			usd: 4,
			unpriced: true,
		})
		expect(sums.models["sonnet"]).toEqual({
			uncached: 20,
			processed: 40,
			usd: 1,
			unpriced: false,
		})
	})
})

describe("estimateLimit measures", () => {
	test("counts cache reads in processed but not in uncached", () => {
		const estimate = estimateLimit(
			[reading("2026-11-24T10:00:00.000Z", 20), reading("2026-11-25T10:00:00.000Z", 50)],
			hours([["2026-11-24T10:00:00.000Z", 600_000, { processed: 1_000_000 }]]),
		)
		expect(estimate?.tokens).toBe(2_000_000)
		expect(estimate?.processed).toEqual({
			value: 3_333_333,
			low: 3_225_806,
			high: 3_448_276,
		})
	})

	test("pools the hours' list prices into dollars", () => {
		const estimate = estimateLimit(
			[reading("2026-11-24T10:00:00.000Z", 20), reading("2026-11-25T10:00:00.000Z", 50)],
			hours([
				["2026-11-24T10:00:00.000Z", 600_000, { usd: 1.5, unpriced: false }],
				["2026-11-25T09:00:00.000Z", 600_000, { usd: 2.5, unpriced: false }],
			]),
		)
		expect(estimate?.usd).toEqual({ value: 13.33, low: 12.9, high: 13.79 })
	})

	test("keeps the dollar figure when only one hour in the segment was unpriced", () => {
		const estimate = estimateLimit(
			[reading("2026-11-24T10:00:00.000Z", 20), reading("2026-11-25T10:00:00.000Z", 50)],
			hours([
				["2026-11-24T10:00:00.000Z", 600_000, { usd: 1.5, unpriced: false }],
				["2026-11-25T09:00:00.000Z", 600_000, { usd: 0, unpriced: true }],
			]),
		)
		expect(estimate?.usd).toEqual({ value: 5, low: 4.84, high: 5.17 })
		expect(estimate?.processed.value).toBeGreaterThan(0)
	})

	test("has no dollar figure when nothing in the window was priced", () => {
		const estimate = estimateLimit(
			[reading("2026-11-24T10:00:00.000Z", 20), reading("2026-11-25T10:00:00.000Z", 50)],
			hours([
				["2026-11-24T10:00:00.000Z", 600_000, { usd: 0, unpriced: true }],
				["2026-11-25T09:00:00.000Z", 600_000, { usd: 0, unpriced: true }],
			]),
		)
		expect(estimate?.usd).toBeNull()
	})

	test("is rough below a day even with three points of movement", () => {
		const estimate = estimateLimit(
			[
				reading("2026-11-24T10:00:00.000Z", 10),
				reading("2026-11-24T11:00:00.000Z", 20),
				reading("2026-11-24T12:00:00.000Z", 40),
			],
			hours([
				["2026-11-24T10:00:00.000Z", 1_000],
				["2026-11-24T11:00:00.000Z", 1_000],
			]),
		)
		expect(estimate?.rough).toBe(true)
		expect(estimate?.points).toBe(30)
	})

	test("is solid at exactly a day with three points", () => {
		const estimate = estimateLimit(
			[reading("2026-11-24T10:00:00.000Z", 10), reading("2026-11-25T10:00:00.000Z", 40)],
			hours([["2026-11-24T10:00:00.000Z", 1_000]]),
		)
		expect(estimate?.rough).toBe(false)
	})
})
