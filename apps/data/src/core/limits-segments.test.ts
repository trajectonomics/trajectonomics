import { describe, expect, test } from "bun:test"
import { estimateLimit, type QuotaReading } from "./limits"
import type { MeterHour } from "./meter-hours"
import { HOUR_MS } from "./rules"

/** A reading at an hour of 2026-11-24 with a shared 15:00 reset unless a test says otherwise. */
function reading(
	sampledAt: string,
	usedPct: number,
	resetsAt: string | null = "2026-11-24T15:00:00.000Z",
): QuotaReading {
	return { sampledAt: `2026-11-24T${sampledAt}:00.000Z`, usedPct, resetsAt }
}

/** Hourly measures keyed by epoch hour; nothing here is priced and no cache read is counted. */
function hours(entries: readonly (readonly [string, number])[]): Map<number, MeterHour> {
	return new Map(
		entries.map(([hour, tokens]) => [
			Date.parse(`2026-11-24T${hour}:00.000Z`) / HOUR_MS,
			{ uncached: tokens, processed: tokens, usd: 0, unpriced: true, models: {} },
		]),
	)
}

describe("estimateLimit segments", () => {
	test("keeps one segment when the reset jitters across a minute boundary", () => {
		const estimate = estimateLimit(
			[
				reading("10:00", 10, "2026-11-24T13:59:59.900Z"),
				reading("12:00", 30, "2026-11-24T14:00:00.100Z"),
			],
			hours([
				["10:00", 1_000],
				["11:00", 1_000],
			]),
		)
		expect(estimate?.points).toBe(20)
		expect(estimate?.tokens).toBe(10_000)
	})

	test("skips a segment with no hourly tokens behind it", () => {
		const estimate = estimateLimit(
			[
				reading("08:00", 0, "2026-11-24T09:30:00.000Z"),
				reading("09:00", 20, "2026-11-24T09:30:00.000Z"),
				reading("10:00", 10),
				reading("12:00", 30),
			],
			hours([
				["10:00", 1_000],
				["11:00", 1_000],
			]),
		)
		expect(estimate?.points).toBe(20)
		expect(estimate?.tokens).toBe(10_000)
	})

	test("joins a 0% reading to the next hour whose rolling reset has moved", () => {
		const estimate = estimateLimit(
			[
				reading("17:00", 0, "2026-11-24T22:02:00.000Z"),
				reading("18:00", 13.12, "2026-11-24T22:23:00.000Z"),
			],
			hours([["17:00", 1_000]]),
		)
		expect(estimate?.points).toBeCloseTo(13.12)
		expect(estimate?.readings).toBe(2)
		expect(estimate?.tokens).toBe(7_622)
	})

	test("starts the segment at the last of a run of 0% readings", () => {
		const estimate = estimateLimit(
			[
				reading("10:00", 0, "2026-11-24T15:00:00.000Z"),
				reading("11:00", 0, "2026-11-24T16:00:00.000Z"),
				reading("17:00", 0, "2026-11-24T22:02:00.000Z"),
				reading("18:00", 13.12, "2026-11-24T22:23:00.000Z"),
			],
			hours([["17:00", 1_000]]),
		)
		expect(estimate?.points).toBeCloseTo(13.12)
		expect(estimate?.readings).toBe(2)
		expect(estimate?.rough).toBe(true)
	})

	test("does not join a 0% reading with no reset to a later reading with one", () => {
		const estimate = estimateLimit(
			[reading("10:00", 0, null), reading("18:00", 5, "2026-11-24T22:00:00.000Z")],
			hours([
				["10:00", 1_000],
				["17:00", 1_000],
			]),
		)
		expect(estimate).toBeNull()
	})

	test("does not join a 0% reading to a sample taken after its reset", () => {
		const estimate = estimateLimit(
			[
				reading("17:00", 0, "2026-11-24T18:30:00.000Z"),
				reading("19:00", 13, "2026-11-24T18:30:00.000Z"),
			],
			hours([
				["17:00", 1_000],
				["19:00", 2_000],
			]),
		)
		expect(estimate).toBeNull()
	})

	test("still splits non-zero readings whose resets differ", () => {
		const estimate = estimateLimit(
			[
				reading("17:00", 5, "2026-11-24T22:02:00.000Z"),
				reading("18:00", 20, "2026-11-24T22:23:00.000Z"),
			],
			hours([["17:00", 1_000]]),
		)
		expect(estimate).toBeNull()
	})
})
