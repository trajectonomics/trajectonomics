import { describe, expect, test } from "bun:test"
import { type MeterHourRow, meterHoursByPlan } from "./meter-hours"
import { HOUR_MS } from "./rules"

const TEN = Date.parse("2026-11-24T10:00:00.000Z") / HOUR_MS

/** A synthetic plan hour: one model's kinds, with its total equal to their sum. */
function row(overrides: Partial<MeterHourRow> = {}): MeterHourRow {
	return {
		plan: "claude",
		hour_utc: "2026-11-24T10:00:00.000Z",
		model: "claude-opus-5-5",
		tokens_in: 500_000,
		tokens_out: 100_000,
		cache_read: 1_000_000,
		cache_write: 0,
		tokens_total: 1_600_000,
		...overrides,
	}
}

describe("unpriced rows in a meter hour", () => {
	test("prices the priced model and marks the hour unpriced when one model has no price", () => {
		const hour = meterHoursByPlan([
			row({
				tokens_in: 1_000_000,
				tokens_out: 0,
				cache_read: 0,
				cache_write: 0,
				tokens_total: 1_000_000,
			}),
			row({
				model: "made-up-model",
				tokens_in: 1_000_000,
				tokens_out: 0,
				cache_read: 0,
				cache_write: 0,
				tokens_total: 1_000_000,
			}),
		])
			.get("claude")
			?.get(TEN)
		expect(hour?.usd).toBeCloseTo(4, 6)
		expect(hour?.unpriced).toBe(true)
		expect(hour?.processed).toBe(2_000_000)
	})

	test("counts a row with no input or output as $0 and unpriced", () => {
		const hour = meterHoursByPlan([
			row({
				tokens_in: null,
				tokens_out: null,
				cache_read: null,
				cache_write: null,
				tokens_total: 500,
			}),
		])
			.get("claude")
			?.get(TEN)
		expect(hour).toEqual({
			uncached: 500,
			processed: 500,
			usd: 0,
			unpriced: true,
			models: {
				"claude-opus-5-5": { uncached: 500, processed: 500, usd: 0, unpriced: true },
			},
		})
	})
})
