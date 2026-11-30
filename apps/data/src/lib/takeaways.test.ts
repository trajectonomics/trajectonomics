import { describe, expect, test } from "bun:test"
import type { CachePlanRow } from "./cache-rate"
import type { PlanBar } from "./plan-bars"
import { cacheTakeaway, planTakeaway, valueTakeaway } from "./takeaways"
import type { ValuePoint } from "./value-points"

function bar(overrides: Partial<PlanBar> = {}): PlanBar {
	return {
		plan: "opencode-go",
		key: "opencode-go:Go",
		planName: "OpenCode Go",
		tier: "Go",
		unit: "tokens",
		kind: "estimate",
		tokens: 86_000_000,
		low: 80_000_000,
		high: 92_000_000,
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

function point(overrides: Partial<ValuePoint> = {}): ValuePoint {
	return {
		key: "claude",
		label: "Claude",
		plan: "claude",
		x: 2.1,
		y: 100,
		hollow: false,
		scaledFrom: null,
		mixScaled: false,
		weekly: 1,
		price: null,
		tokensPerDollar: 100,
		apiValuePerDollar: 2.1,
		...overrides,
	}
}

function cacheRow(overrides: Partial<CachePlanRow> = {}): CachePlanRow {
	return {
		plan: "claude",
		planName: "Claude",
		tokensIn: 1,
		tokensOut: 1,
		cacheRead: 9,
		cacheWrite: 0,
		tokensTotal: 11,
		rate: 0.9,
		models: [],
		...overrides,
	}
}

describe("planTakeaway", () => {
	test("names the leader of the week with its estimated 100%", () => {
		expect(
			planTakeaway(
				[bar(), bar({ plan: "claude", planName: "Claude", tokens: 50 })],
				"sevenDays",
				"tokens",
			),
		).toBe("OpenCode Go: ≈ 86M a week at 100%")
	})

	test("names a scaled leader with its tier and the tier it came from", () => {
		expect(
			planTakeaway(
				[bar({ tier: "Plus", scaledFrom: "Go", factor: 0.25, tokens: 21_500_000 })],
				"sevenDays",
				"tokens",
			),
		).toBe("OpenCode Go Plus: ≈ 21.5M a week at 100%, estimated from Go ÷4")
	})

	test("calls a scaled lower bound at least, never the most we used", () => {
		const sentence = planTakeaway(
			[bar({ kind: "fallback", high: null, tier: "Plus", scaledFrom: "Go", factor: 2 })],
			"sevenDays",
			"tokens",
		)
		expect(sentence).toBe("OpenCode Go Plus: at least 86M a week, estimated from Go ×2")
	})

	test("says when our own usage mix, not the vendor, gave the factor", () => {
		const sentence = planTakeaway(
			[
				bar({
					kind: "fallback",
					high: null,
					tier: "Plus",
					scaledFrom: "Go",
					factor: 2,
					mixScaled: true,
				}),
			],
			"sevenDays",
			"tokens",
		)
		expect(sentence).toBe(
			"OpenCode Go Plus: at least 86M a week, estimated from Go ×2 for our model mix",
		)
	})

	test("defaults to the with-cache unit", () => {
		expect(planTakeaway([bar({ unit: "processed" })], "sevenDays")).toBe(
			"OpenCode Go: ≈ 86M a week with cache at 100%",
		)
	})

	test("names the API $ unit in dollars", () => {
		expect(planTakeaway([bar({ unit: "usd", tokens: 1_300 })], "sevenDays", "usd")).toBe(
			"OpenCode Go: ≈ $1.3K API a week at 100%",
		)
	})

	test("calls a most-we-used figure what it is", () => {
		expect(planTakeaway([bar({ kind: "fallback", high: null })], "sevenDays", "tokens")).toBe(
			"OpenCode Go: 86M a week, most we used",
		)
	})

	test("marks a rough estimate", () => {
		expect(planTakeaway([bar({ rough: true })], "fiveHours", "tokens")).toContain("(rough)")
	})

	test("names the selected window", () => {
		expect(planTakeaway([bar()], "thirtyDays", "tokens")).toContain("in 30 days")
	})

	test("says so when nothing has a figure", () => {
		expect(planTakeaway([bar({ kind: "collecting", tokens: null })], "sevenDays", "tokens")).toBe(
			"No plan has a full window yet.",
		)
		expect(planTakeaway([bar({ kind: "none", tokens: null })], "sevenDays", "usd")).toBe(
			"No plan has an API $ figure yet.",
		)
	})

	test("names the plan's mixed bar, never a model's own", () => {
		expect(
			planTakeaway(
				[
					bar({ key: "claude:Max@opus", model: "claude-opus-5-5", tokens: 9_000_000 }),
					bar({ tokens: 1_000 }),
				],
				"sevenDays",
				"tokens",
			),
		).toBe("OpenCode Go: ≈ 1K a week at 100%")
	})

	test("names a model's own bar when its plan draws no mixed bar", () => {
		expect(
			planTakeaway(
				[
					bar({ key: "opencode-go:Go@hy4", model: "hy4-flash-free", tokens: 2_000 }),
					bar({ key: "opencode-go:Go@ds", model: "deepseek-v4.1-flash", tokens: 1_000 }),
				],
				"sevenDays",
				"tokens",
			),
		).toBe("Hy4 Flash on OpenCode Go: ≈ 2K a week at 100%")
	})

	test("names a model's own bar when its plan's mixed bar has no figure", () => {
		expect(
			planTakeaway(
				[
					bar({ kind: "none", tokens: null }),
					bar({ key: "opencode-go:Go@hy4", model: "hy4-flash-free", tokens: 2_000 }),
				],
				"sevenDays",
				"tokens",
			),
		).toBe("Hy4 Flash on OpenCode Go: ≈ 2K a week at 100%")
	})
})

describe("valueTakeaway", () => {
	test("names the plan with the most API value per dollar", () => {
		expect(valueTakeaway([point(), point({ key: "cursor", label: "Cursor", x: 0.8 })])).toBe(
			"Claude: $2.10 API value per $1",
		)
	})

	test("says when the leader's figure is only the most we used", () => {
		expect(valueTakeaway([point({ hollow: true })])).toBe(
			"Claude: $2.10 API value per $1, most we used",
		)
	})

	test("says when the leader's figure is scaled, so estimated", () => {
		expect(valueTakeaway([point({ label: "Claude Max", estimated: true })])).toBe(
			"Claude Max (estimated): $2.10 API value per $1",
		)
	})

	test("says so when no plan has a dot", () => {
		expect(valueTakeaway([])).toBe("No plan has both a weekly figure and a price yet.")
	})
})

describe("cacheTakeaway", () => {
	test("names the highest cache rate", () => {
		const rows = [cacheRow({ rate: 0.94 }), cacheRow({ plan: "cursor", planName: "Cursor" })]
		expect(cacheTakeaway(rows)).toBe("Claude: 94% from cache")
	})

	test("says so when no plan reports a split", () => {
		expect(cacheTakeaway([cacheRow({ rate: null })])).toBe("No plan reports a cache split yet.")
	})
})
