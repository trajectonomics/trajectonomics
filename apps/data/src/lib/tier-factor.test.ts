import { describe, expect, test } from "bun:test"
import { modelPriceOn } from "@trajectonomics/data-collector/price-catalog"
import type { CatalogTier } from "@trajectonomics/data-collector/tier-catalog"
import type { TableRow } from "./table"
import { factorTo } from "./tier-factor"

/** A tier with stated multipliers and, optionally, per-model monthly limits. */
function tier(
	name: string,
	multipliers: { fiveHours: number | null; week: number | null },
	limits?: Record<string, number>,
): CatalogTier {
	const base = { name, multiplier: multipliers, source: null }
	if (limits === undefined) return base
	const modelLimits = Object.fromEntries(
		Object.entries(limits).map(([model, usdMonth]) => [
			model,
			{
				usdMonth,
				source: {
					url: "https://example.test/limits",
					read: "2026-11-28",
					quote: `${model} Monthly limit: $${usdMonth}`,
				},
			},
		]),
	)
	return { ...base, modelLimits }
}

/** One row costing exactly `usd` at the model's input price. */
function row(model: string, usd: number): TableRow {
	const price = modelPriceOn(model)
	if (price === null) throw new Error(`unpriced model: ${model}`)
	const tokensIn = (usd / price.input) * 1_000_000
	return {
		plan: "opencode-go",
		planName: "OpenCode Go",
		model,
		tokensIn,
		tokensOut: null,
		cacheRead: null,
		cacheWrite: null,
		tokensTotal: tokensIn,
		requests: 1,
		daily: false,
		bestEffort: false,
	}
}

const go = tier("Go", { fiveHours: 1, week: 1 }, { "deepseek-v4.1-flash": 100 })
const plus = tier("Go Plus", { fiveHours: null, week: null }, { "deepseek-v4.1-flash": 200 })
const rows = [row("deepseek-v4.1-flash", 10)]

describe("factorTo", () => {
	test("scales down below one from Go Plus to Go on a deepseek-only mix", () => {
		const scaled = factorTo(plus, go, null, 1, rows)
		expect(scaled?.mixScaled).toBe(true)
		expect(scaled?.factor).toBeCloseTo(0.5, 9)
	})

	test("adds nothing when our mix gives a factor of exactly one", () => {
		const same = tier("Same", { fiveHours: null, week: null }, { "deepseek-v4.1-flash": 100 })
		expect(factorTo(go, same, null, null, rows)).toBeNull()
	})

	test("prefers the stated multipliers when both tiers state one", () => {
		const scaled = factorTo(go, tier("Big", { fiveHours: null, week: 5 }), 1, 5, rows)
		expect(scaled).toEqual({ factor: 5, mixScaled: false })
	})

	test("uses our mix when only the measured tier states a multiplier", () => {
		const scaled = factorTo(go, plus, 1, null, rows)
		expect(scaled?.mixScaled).toBe(true)
		expect(scaled?.factor).toBeCloseTo(2, 9)
	})

	test("adds nothing when no row is priced and limited on both tiers", () => {
		const free: TableRow = {
			...row("deepseek-v4.1-flash", 10),
			model: "hy4-flash-free",
			tokensTotal: 1_000_000,
		}
		expect(factorTo(go, plus, 1, null, [free])).toBeNull()
	})
})
