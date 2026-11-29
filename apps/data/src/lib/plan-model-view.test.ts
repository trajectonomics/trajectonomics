import { describe, expect, test } from "bun:test"
import { planBars } from "./plan-bars"
import { barsForView, missingModelPlans } from "./plan-model-bars"
import type { Limit, ModelLimit, Peak, PlanPeak } from "./types"

const DAY = "2026-11-27"
const OLD = { claude: "2026-11-01" }

function peak(tokens: number): Peak {
	return { tokens, fromDay: "2026-11-20", cacheRead: 0 }
}

function limit(tokens: number, overrides: Partial<Limit> = {}): Limit {
	return {
		tokens,
		low: Math.round(tokens * 0.9),
		high: Math.round(tokens * 1.1),
		points: 10,
		readings: 3,
		rough: false,
		...overrides,
	}
}

function own(model: string, tokens: number, projected = false): ModelLimit {
	const low = Math.round(tokens * 0.9)
	const high = Math.round(tokens * 1.1)
	return {
		model,
		tokens,
		low,
		high,
		processed: { value: tokens, low, high },
		usd: { value: tokens / 1000, low: low / 1000, high: high / 1000 },
		points: 10,
		readings: 3,
		rough: false,
		...(projected ? { projected: true } : {}),
	}
}

function plan(overrides: Partial<PlanPeak> = {}): PlanPeak {
	return {
		plan: "claude",
		tier: "Max",
		fiveHours: peak(100),
		sevenDays: peak(1_000),
		thirtyDays: peak(5_000),
		limits: null,
		measured: [],
		...overrides,
	}
}

describe("Limits views", () => {
	test("separates By model and My real mix views and names plans missing from By model", () => {
		const bars = planBars(
			[
				plan({
					limits: {
						fiveHours: null,
						sevenDays: limit(1_000, {
							mix: [{ model: "claude-opus-5-5", tokens: 1, processed: 1, usd: 1 }],
							byModel: [own("claude-opus-5-5", 900, true)],
						}),
						thirtyDays: null,
					},
				}),
				plan({ plan: "cursor", tier: "Premium", sevenDays: peak(1_200) }),
			],
			{ day: DAY, planSince: OLD, window: "sevenDays" },
		)
		const modelView = barsForView(bars, "model")
		const mixView = barsForView(bars, "mix")
		expect(modelView.map((bar) => [bar.key, bar.projected])).toEqual([
			["claude:Max@claude-opus-5-5", true],
		])
		expect(mixView.map((bar) => bar.key)).toEqual(["cursor:Premium", "claude:Max"])
		expect(missingModelPlans(bars, modelView)).toEqual(["Cursor"])
	})
})
