import { describe, expect, test } from "bun:test"
import { limitModelKey, type MeterHourRow, meterHoursByPlan } from "./meter-hours"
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

describe("limitModelKey", () => {
	test("strips one effort suffix, reducing a tiered variant to -tiered", () => {
		expect(limitModelKey("gemini-4-neon-high")).toBe("gemini-4-neon")
		expect(limitModelKey("gemini-4-neon-medium")).toBe("gemini-4-neon")
		expect(limitModelKey("gemini-4-neon-low")).toBe("gemini-4-neon")
		expect(limitModelKey("gemini-4-neon-xhigh")).toBe("gemini-4-neon")
		expect(limitModelKey("gemini-4-neon-minimal")).toBe("gemini-4-neon")
		expect(limitModelKey("gemini-4-hydrogen-tiered-high")).toBe("gemini-4-hydrogen-tiered")
		expect(limitModelKey("gemini-4-hydrogen-tiered-medium")).toBe("gemini-4-hydrogen-tiered")
		expect(limitModelKey("gemini-4-hydrogen-tiered-low")).toBe("gemini-4-hydrogen-tiered")
		expect(limitModelKey("opencode/gemini/gemini-4-neon-high")).toBe("gemini-4-neon")
	})

	test("leaves provider prefixes and non-effort ids as they are", () => {
		expect(limitModelKey("muse-spark-1.3")).toBe("muse-spark-1.3")
		expect(limitModelKey("deepseek-v4.1-flash")).toBe("deepseek-v4.1-flash")
		expect(limitModelKey("hy4-flash-free")).toBe("hy4-flash-free")
		expect(limitModelKey("unknown-gemini")).toBe("unknown-gemini")
		expect(limitModelKey("opencode-go/hy4-flash-free")).toBe("hy4-flash-free")
	})

	test("keeps a name that only ends in an effort word when its base has no price", () => {
		expect(limitModelKey("mistral-medium")).toBe("mistral-medium")
		expect(limitModelKey("devstral-medium")).toBe("devstral-medium")
	})

	test("pools effort variants of one model into one entry with summed tokens", () => {
		const hour = meterHoursByPlan([
			row({
				model: "gemini-4-neon-high",
				tokens_in: 300,
				tokens_out: 0,
				cache_read: 0,
				cache_write: 0,
				tokens_total: 300,
			}),
			row({
				model: "gemini-4-neon-medium",
				tokens_in: 500,
				tokens_out: 0,
				cache_read: 0,
				cache_write: 0,
				tokens_total: 500,
			}),
		])
			.get("claude")
			?.get(TEN)
		expect(Object.keys(hour?.models ?? {})).toEqual(["gemini-4-neon"])
		expect(hour?.models["gemini-4-neon"]).toMatchObject({ uncached: 800, processed: 800 })
		expect(hour?.models["gemini-4-neon-high"]).toBeUndefined()
	})

	test("keeps a tiered variant separate from its base model", () => {
		const hour = meterHoursByPlan([
			row({
				model: "gemini-4-hydrogen",
				tokens_in: 300,
				tokens_out: 0,
				cache_read: 0,
				cache_write: 0,
				tokens_total: 300,
			}),
			row({
				model: "gemini-4-hydrogen-tiered-high",
				tokens_in: 500,
				tokens_out: 0,
				cache_read: 0,
				cache_write: 0,
				tokens_total: 500,
			}),
		])
			.get("claude")
			?.get(TEN)
		expect(Object.keys(hour?.models ?? {})).toEqual([
			"gemini-4-hydrogen",
			"gemini-4-hydrogen-tiered",
		])
	})
})
