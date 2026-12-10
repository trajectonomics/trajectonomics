import { describe, expect, test } from "bun:test"
import { modelPriceOn } from "@trajectonomics/data-collector/price-catalog"
import type { PlanBar } from "./plan-bars"
import { tierBars } from "./tier-variants"
import type { UsageRow } from "./types"

/** One measured OpenCode Go bar on the Go tier, before scaling. */
function goBar(tierName: string, tokens: number): PlanBar {
	return {
		plan: "opencode-go",
		key: `opencode-go:${tierName}`,
		planName: "OpenCode Go",
		tier: tierName,
		unit: "tokens",
		kind: "estimate",
		tokens,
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
	}
}

function keyed(bars: readonly PlanBar[], key: string): PlanBar | undefined {
	return bars.find((entry) => entry.key === key)
}

/** One OpenCode Go row: a million input tokens on one model, on one UTC day. */
function usage(model: string, day = "2026-11-27"): UsageRow {
	return {
		day,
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

/** The Go-to-Go-Plus factor a mix of one-million-token input rows gives, priced at list. */
function mixedFactor(models: readonly string[]): number {
	const cost = (model: string): number => {
		const price = modelPriceOn(model)
		if (price === null) throw new Error(`unpriced model: ${model}`)
		return price.input
	}
	const limits: Record<string, { go: number; plus: number }> = {
		"deepseek-v4.1-flash": { go: 100, plus: 200 },
		"grok-4.7": { go: 15, plus: 60 },
	}
	let fromShare = 0
	let toShare = 0
	for (const model of models) {
		const limit = limits[model] as { go: number; plus: number }
		fromShare += cost(model) / limit.go
		toShare += cost(model) / limit.plus
	}
	return fromShare / toShare
}

describe("a Go Plus bar scaled by our mix", () => {
	test("scales a Go Plus bar down below one to Go on our mix", () => {
		const goVariant = keyed(
			tierBars([goBar("Go Plus", 100)], "sevenDays", [usage("deepseek-v4.1-flash")]),
			"opencode-go:Go",
		)
		expect(goVariant).toMatchObject({
			tier: "Go",
			scaledFrom: "Go Plus",
			factor: 0.5,
			mixScaled: true,
		})
		expect(goVariant?.tokens).toBeCloseTo(50, 6)
	})

	test("weights Go Plus by each model's share when the mix uses more than one model", () => {
		const rows = [usage("deepseek-v4.1-flash"), usage("grok-4.7")]
		const plusBar = keyed(tierBars([goBar("Go", 100)], "sevenDays", rows), "opencode-go:Go Plus")
		const factor = mixedFactor(["deepseek-v4.1-flash", "grok-4.7"])
		expect(plusBar?.factor).toBeCloseTo(factor, 9)
		expect(plusBar?.tokens).toBeCloseTo(100 * factor, 6)
	})

	test("scales each window by its own rows' mix, so the week and the month differ", () => {
		const weekRows = [usage("deepseek-v4.1-flash", "2026-11-27")]
		const monthRows = [
			usage("deepseek-v4.1-flash", "2026-11-10"),
			usage("grok-4.7", "2026-11-10"),
			usage("grok-4.7", "2026-11-11"),
		]
		const weekPlus = keyed(
			tierBars([goBar("Go", 100)], "sevenDays", weekRows),
			"opencode-go:Go Plus",
		)
		const monthPlus = keyed(
			tierBars([goBar("Go", 100)], "thirtyDays", monthRows),
			"opencode-go:Go Plus",
		)
		expect(weekPlus?.factor).toBeCloseTo(2, 9)
		expect(monthPlus?.factor).toBeCloseTo(
			mixedFactor(["deepseek-v4.1-flash", "grok-4.7", "grok-4.7"]),
			9,
		)
		expect(monthPlus?.tokens).not.toBeCloseTo(weekPlus?.tokens ?? -1, 6)
	})
})
