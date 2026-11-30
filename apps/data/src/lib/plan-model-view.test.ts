import { describe, expect, test } from "bun:test"
import { planBars } from "./plan-bars"
import { barsForView, defaultTierBars, missingModelPlans } from "./plan-model-bars"
import { ALL } from "./plan-selection"
import { tierBars } from "./tier-variants"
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

/** A synthetic model estimate, optionally in the old API's projected shape. */
function own(model: string, tokens: number, oldShape = false): ModelLimit {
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
		...(oldShape ? { projected: true } : {}),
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

/** One plan whose mix and model estimate both name the same model. */
function withOwn(byModel: ModelLimit[], points = 10): PlanPeak {
	return plan({
		limits: {
			fiveHours: null,
			sevenDays: limit(1_000, {
				points,
				mix: [{ model: "claude-opus-5-5", tokens: 1, processed: 1, usd: 1 }],
				byModel,
			}),
			thirtyDays: null,
		},
	})
}

const barsOf = (plans: PlanPeak[]) =>
	planBars(plans, { day: DAY, planSince: OLD, window: "sevenDays" })

describe("Limits views", () => {
	test("separates By model and My real mix views and names plans missing from By model", () => {
		const bars = barsOf([
			withOwn([own("claude-opus-5-5", 900)]),
			plan({ plan: "cursor", tier: "Premium", sevenDays: peak(1_200) }),
		])
		const modelView = barsForView(bars, "model")
		const mixView = barsForView(bars, "mix")
		expect(modelView.map((bar) => bar.key)).toEqual(["claude:Max@claude-opus-5-5"])
		expect(mixView.map((bar) => bar.key)).toEqual(["cursor:Premium", "claude:Max"])
		expect(missingModelPlans(bars, modelView)).toEqual(["Cursor"])
	})

	test("never draws a cached projected entry", () => {
		const bars = barsOf([withOwn([own("claude-opus-5-5", 900, true)])])
		expect(bars.map((bar) => bar.key)).toEqual(["claude:Max"])
		expect(barsForView(bars, "model")).toEqual([])
	})

	test("barsForView keeps each measured model bar's scaled tier variants when given them", () => {
		const bars = tierBars(barsOf([withOwn([own("claude-opus-5-5", 900)])]), "sevenDays")
		const modelView = barsForView(bars, "model")
		expect(modelView.map((bar) => bar.key)).toEqual([
			"claude:Ultra@claude-opus-5-5",
			"claude:Max@claude-opus-5-5",
			"claude:Pro@claude-opus-5-5",
		])
		expect(modelView.find((bar) => bar.tier === "Pro")).toMatchObject({
			scaledFrom: "Max",
			factor: 0.2,
		})
		expect(modelView.find((bar) => bar.tier === "Ultra")).toMatchObject({
			scaledFrom: "Max",
			factor: 2,
		})
	})

	test("a barely-used model bar carries its meter points into the chart", () => {
		const rough = own("claude-opus-5-5", 900)
		rough.points = 2
		rough.rough = true
		rough.high = null
		const bars = barsOf([withOwn([rough])])
		expect(barsForView(bars, "model")[0]).toMatchObject({
			rough: true,
			points: 2,
			high: null,
		})
	})

	test("the default draws only measured model bars and counts the scaled ones it hid", () => {
		const all = barsForView(
			tierBars(barsOf([withOwn([own("claude-opus-5-5", 900)])]), "sevenDays"),
			"model",
		)
		const result = defaultTierBars(all, null, "model", null)
		expect(result.drawn.map((bar) => bar.key)).toEqual(["claude:Max@claude-opus-5-5"])
		expect(result.hidden).toBe(2)
	})

	test("all tiers and the mix view draw every bar and hide nothing", () => {
		const all = barsForView(
			tierBars(barsOf([withOwn([own("claude-opus-5-5", 900)])]), "sevenDays"),
			"model",
		)
		expect(defaultTierBars(all, ALL, "model", null).drawn).toHaveLength(all.length)
		expect(defaultTierBars(all, ALL, "model", null).hidden).toBe(0)
		expect(defaultTierBars(all, null, "mix", null).hidden).toBe(0)
	})
})
