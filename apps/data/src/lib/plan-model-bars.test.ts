import { describe, expect, test } from "bun:test"
import { planBars } from "./plan-bars"
import { drawnBars } from "./plan-model-bars"
import type { Limit, ModelLimit, Peak, PlanPeak, UsageRow } from "./types"

const DAY = "2026-11-27"
const OLD = { claude: "2026-11-01" }

function peak(tokens: number, overrides: Partial<Peak> = {}): Peak {
	return { tokens, fromDay: "2026-11-20", cacheRead: 0, ...overrides }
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

describe("planBars models", () => {
	/** A synthetic model's own estimate for a measured window. */
	function own(model: string, tokens: number): ModelLimit {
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
		}
	}

	/** One usage row for a fallback bar's mix. */
	function usage(model: string, tokensTotal: number): UsageRow {
		return {
			day: DAY,
			plan: "claude",
			model,
			tokensIn: tokensTotal,
			tokensOut: 0,
			cacheRead: 0,
			cacheWrite: 0,
			tokensTotal,
			requests: 1,
			granularity: "day",
			bestEffort: false,
		}
	}

	function planWithModel(mix: NonNullable<Limit["mix"]>, byModel: ModelLimit[]): PlanPeak {
		return plan({
			limits: {
				fiveHours: null,
				sevenDays: limit(1_000, { mix, byModel }),
				thirtyDays: null,
			},
		})
	}

	test("gives a model its own keyed bar when it covers the plan's use", () => {
		const bars = planBars(
			[
				planWithModel(
					[{ model: "claude-opus-5-5", tokens: 1, processed: 1, usd: 1 }],
					[own("claude-opus-5-5", 2_000)],
				),
			],
			{ day: DAY, planSince: OLD, window: "sevenDays" },
		)
		// The covered mixed bar stays in the data for Value and the selector; the chart leaves it out.
		expect(bars.map((bar) => [bar.key, bar.covered === true])).toEqual([
			["claude:Max@claude-opus-5-5", false],
			["claude:Max", true],
		])
		const drawn = drawnBars(bars)
		expect(drawn).toHaveLength(1)
		expect(drawn[0]).toMatchObject({
			key: "claude:Max@claude-opus-5-5",
			plan: "claude",
			tier: "Max",
			model: "claude-opus-5-5",
			kind: "estimate",
			tokens: 2_000,
			mix: [{ model: "claude-opus-5-5", share: 1 }],
		})
	})

	test("keeps the mixed bar when the model bars hold less than 90% of the use", () => {
		const bars = planBars(
			[
				planWithModel(
					[
						{ model: "claude-opus-5-5", tokens: 0.6, processed: 0.6, usd: 0.6 },
						{ model: "claude-sonnet-5-5", tokens: 0.4, processed: 0.4, usd: 0.4 },
					],
					[own("claude-opus-5-5", 2_000)],
				),
			],
			{ day: DAY, planSince: OLD, window: "sevenDays" },
		)
		expect(bars.map((bar) => bar.model)).toEqual(["claude-opus-5-5", null])
		expect(bars[1]).toMatchObject({
			key: "claude:Max",
			tokens: 1_000,
			mix: [
				{ model: "claude-opus-5-5", share: 0.6 },
				{ model: "claude-sonnet-5-5", share: 0.4 },
			],
		})
	})

	test("reads a model's share in the selected unit, falling back from dollars", () => {
		const bars = planBars(
			[
				planWithModel(
					[
						{ model: "claude-opus-5-5", tokens: 0.4, processed: 0.7, usd: null },
						{ model: "claude-sonnet-5-5", tokens: 0.6, processed: 0.3, usd: null },
					],
					[own("claude-opus-5-5", 2_000)],
				),
			],
			{ day: DAY, planSince: OLD, window: "sevenDays", unit: "usd" },
		)
		expect(bars[1]?.mix).toEqual([
			{ model: "claude-opus-5-5", share: 0.7 },
			{ model: "claude-sonnet-5-5", share: 0.3 },
		])
	})

	test("gives a body cached before shape 6 one mixed bar with an empty mix", () => {
		const bars = planBars(
			[plan({ limits: { fiveHours: null, sevenDays: limit(1_000), thirtyDays: null } })],
			{ day: DAY, planSince: OLD, window: "sevenDays" },
		)
		expect(bars).toHaveLength(1)
		expect(bars[0]).toMatchObject({ model: null, mix: [] })
	})

	test("takes a most-we-used bar's mix from the usage rows", () => {
		const bars = planBars([plan()], { day: DAY, planSince: OLD, window: "sevenDays" }, [
			usage("claude-opus-5-5", 700),
			usage("claude-sonnet-5-5", 300),
		])
		expect(bars[0]).toMatchObject({
			kind: "fallback",
			mix: [
				{ model: "claude-opus-5-5", share: 0.7 },
				{ model: "claude-sonnet-5-5", share: 0.3 },
			],
		})
	})

	test("keeps a plan's bars together and orders plans by their largest bar", () => {
		const bars = planBars(
			[
				planWithModel(
					[
						{ model: "claude-opus-5-5", tokens: 0.5, processed: 0.5, usd: 0.5 },
						{ model: "claude-sonnet-5-5", tokens: 0.5, processed: 0.5, usd: 0.5 },
					],
					[own("claude-opus-5-5", 400), own("claude-sonnet-5-5", 900)],
				),
				plan({
					plan: "cursor",
					tier: "Premium",
					sevenDays: peak(1_200),
				}),
			],
			{ day: DAY, planSince: OLD, window: "sevenDays" },
		)
		expect(drawnBars(bars).map((bar) => bar.key)).toEqual([
			"cursor:Premium",
			"claude:Max@claude-sonnet-5-5",
			"claude:Max@claude-opus-5-5",
		])
	})
})
