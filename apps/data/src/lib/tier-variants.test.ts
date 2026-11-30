import { describe, expect, test } from "bun:test"
import type { PlanBar } from "./plan-bars"
import { tierBars } from "./tier-variants"
import type { UsageRow } from "./types"

function bar(overrides: Partial<PlanBar> = {}): PlanBar {
	return {
		plan: "claude",
		key: "claude:Max",
		planName: "Claude",
		tier: "Max",
		unit: "tokens",
		kind: "estimate",
		tokens: 100,
		low: 80,
		high: 120,
		rough: false,
		points: null,
		derived: false,
		scaledFrom: null,
		factor: null,

		mixScaled: false,
		model: null,
		mix: [],
		collecting: null,
		...overrides,
	}
}

function keyed(bars: readonly PlanBar[], key: string): PlanBar | undefined {
	return bars.find((entry) => entry.key === key)
}

/** One OpenCode Go row: the plan's own usage on one model. */
function usage(model: string): UsageRow {
	return {
		day: "2026-11-27",
		plan: "opencode-go",
		model,
		tokensIn: 1_000_000,
		tokensOut: null,
		cacheRead: null,
		cacheWrite: null,
		tokensTotal: 1_000_000,
		requests: 1,
		granularity: "day",
		bestEffort: false,
	}
}

describe("tierBars", () => {
	test("scales Claude Max's week to Pro and Ultra by the stated multipliers", () => {
		const bars = tierBars([bar()], "sevenDays")
		const pro = keyed(bars, "claude:Pro")
		expect(pro).toMatchObject({
			plan: "claude",
			planName: "Claude",
			tier: "Pro",
			kind: "estimate",
			derived: true,
			scaledFrom: "Max",
			factor: 0.2,
			collecting: null,
		})
		expect(pro?.tokens).toBeCloseTo(20, 6)
		expect(pro?.low).toBeCloseTo(16, 6)
		expect(pro?.high).toBeCloseTo(24, 6)

		const ultra = keyed(bars, "claude:Ultra")
		expect(ultra).toMatchObject({ tier: "Ultra", scaledFrom: "Max", factor: 2 })
		expect(ultra?.tokens).toBeCloseTo(200, 6)
		expect(ultra?.low).toBeCloseTo(160, 6)
		expect(ultra?.high).toBeCloseTo(240, 6)
	})

	test("scales only the tiers whose vendor states a multiplier for the window", () => {
		const bars = tierBars([bar()], "fiveHours")
		expect(keyed(bars, "claude:Pro")?.tokens).toBeCloseTo(20, 6)
		expect(keyed(bars, "claude:Ultra")).toBeUndefined()
	})

	test("keeps a scaled variant of a rough bar rough, with its meter points", () => {
		const rough = bar({ rough: true, points: 2 })
		const pro = keyed(tierBars([rough], "sevenDays"), "claude:Pro")
		expect(pro).toMatchObject({ rough: true, points: 2, scaledFrom: "Max", factor: 0.2 })
	})

	test("keeps a scaled lower bound a lower bound", () => {
		const fallback = bar({ kind: "fallback", low: null, high: null })
		const bars = tierBars([fallback], "sevenDays")
		expect(keyed(bars, "claude:Pro")).toMatchObject({
			kind: "fallback",
			scaledFrom: "Max",
			low: null,
			high: null,
		})
	})

	test("does not duplicate a tier we already measured", () => {
		const measured = bar({ tier: "Pro", key: "claude:Pro", tokens: 25 })
		const bars = tierBars([bar(), measured], "sevenDays")
		const pros = bars.filter((entry) => entry.key === "claude:Pro")
		expect(pros).toHaveLength(1)
		expect(pros[0]?.tokens).toBe(25)
		expect(pros[0]?.scaledFrom).toBeNull()
	})

	test("passes a plan with no catalogue through untouched", () => {
		const meta = bar({ plan: "meta", key: "meta:Muse", planName: "Meta (Muse)", tier: "Muse" })
		const bars = tierBars([meta], "sevenDays")
		expect(bars).toHaveLength(1)
		expect(bars[0]).toEqual(meta)
	})

	test("scales Cursor Premium to its other weekly tiers, and to none in five hours", () => {
		const premium = bar({
			plan: "cursor",
			key: "cursor:Premium",
			planName: "Cursor",
			tier: "Premium",
			tokens: 400,
			low: 360,
			high: 440,
		})
		const week = tierBars([premium], "sevenDays")
		expect(keyed(week, "cursor:Plus")?.tokens).toBeCloseTo(100, 6)
		expect(keyed(week, "cursor:Super")?.tokens).toBeCloseTo(1_500, 6)
		expect(keyed(week, "cursor:Ultra")?.tokens).toBeCloseTo(5_000, 6)
		expect(tierBars([premium], "fiveHours")).toHaveLength(1)
	})

	test("scales OpenCode Go to Go Plus by our own model mix", () => {
		const go = bar({
			plan: "opencode-go",
			key: "opencode-go:Go",
			planName: "OpenCode Go",
			tier: "Go",
			tokens: 100,
			low: 80,
			high: 120,
		})
		const rows = [usage("deepseek-v4.1-flash")]
		const plus = keyed(tierBars([go], "sevenDays", rows), "opencode-go:Go Plus")
		expect(plus).toMatchObject({
			tier: "Go Plus",
			kind: "estimate",
			derived: true,
			scaledFrom: "Go",
			factor: 2,
			mixScaled: true,
			collecting: null,
		})
		expect(plus?.tokens).toBeCloseTo(200, 6)
		expect(plus?.low).toBeCloseTo(160, 6)
		expect(plus?.high).toBeCloseTo(240, 6)
	})

	test("emits no Go Plus variant without the rows its mix needs", () => {
		const go = bar({ plan: "opencode-go", key: "opencode-go:Go", tier: "Go", tokens: 100 })
		expect(tierBars([go], "sevenDays")).toHaveLength(1)
	})

	test("emits nothing for a bar that is still collecting", () => {
		const collecting = bar({
			kind: "collecting",
			tokens: null,
			collecting: { seen: 3, of: 7 },
		})
		expect(tierBars([collecting], "sevenDays")).toEqual([collecting])
	})

	test("ranks the measured bar and its variants largest first", () => {
		const bars = tierBars([bar()], "sevenDays")
		expect(bars.map((entry) => entry.key)).toEqual(["claude:Ultra", "claude:Max", "claude:Pro"])
	})

	test("scales a model's bar by vendor-stated multipliers, never by a mixed-usage ratio", () => {
		const own = bar({
			key: "claude:Max@claude-opus-5-5",
			model: "claude-opus-5-5",
			mix: [{ model: "claude-opus-5-5", share: 1 }],
		})
		const scaled = tierBars([own], "sevenDays")
		expect(scaled.map((entry) => entry.key)).toEqual([
			"claude:Ultra@claude-opus-5-5",
			"claude:Max@claude-opus-5-5",
			"claude:Pro@claude-opus-5-5",
		])
		expect(keyed(scaled, "claude:Pro@claude-opus-5-5")).toMatchObject({
			model: "claude-opus-5-5",
			tier: "Pro",
			scaledFrom: "Max",
			factor: 0.2,
		})

		const goModel = bar({
			plan: "opencode-go",
			key: "opencode-go:Go@deepseek-v4.1-flash",
			planName: "OpenCode Go",
			tier: "Go",
			model: "deepseek-v4.1-flash",
			mix: [{ model: "deepseek-v4.1-flash", share: 1 }],
		})
		expect(tierBars([goModel], "sevenDays", [usage("deepseek-v4.1-flash")])).toEqual([goModel])
	})
})
