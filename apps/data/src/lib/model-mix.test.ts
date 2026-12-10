import { describe, expect, test } from "bun:test"
import { modelPriceOn } from "@trajectonomics/data-collector/price-catalog"
import type { CatalogTier, ModelLimit } from "@trajectonomics/data-collector/tier-catalog"
import { mixFactor } from "./model-mix"
import type { TableRow } from "./table"

/** A tier that states the monthly USD allowance of each model, like a vendor's table. */
function tier(name: string, limits?: Record<string, number>): CatalogTier {
	const base = { name, multiplier: { fiveHours: null, week: null }, source: null }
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

/** One plan-and-model row whose only token kind is input. */
function usage(model: string, tokensIn: number): TableRow {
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

/** One row costing exactly `usd` at the model's input price. */
function row(model: string, usd: number): TableRow {
	const price = modelPriceOn(model)
	if (price === null) throw new Error(`unpriced model: ${model}`)
	return usage(model, (usd / price.input) * 1_000_000)
}

const go = tier("Go", { "deepseek-v4.1-flash": 100, "grok-4.7": 15 })
const plus = tier("Go Plus", { "deepseek-v4.1-flash": 200, "grok-4.7": 60 })

describe("mixFactor", () => {
	test("gives the ratio of the two allowances on a one-model mix", () => {
		expect(mixFactor([row("deepseek-v4.1-flash", 10)], go, plus).factor).toBeCloseTo(2, 9)
	})

	test("weights each model by the share of the allowance it uses", () => {
		const rows = [row("deepseek-v4.1-flash", 10), row("grok-4.7", 10)]
		const expected = (10 / 100 + 10 / 15) / (10 / 200 + 10 / 60)
		expect(mixFactor(rows, go, plus).factor).toBeCloseTo(expected, 9)
	})

	test("gives a factor below one from the larger tier to the smaller", () => {
		expect(mixFactor([row("deepseek-v4.1-flash", 10)], plus, go).factor).toBeCloseTo(0.5, 9)
	})

	test("returns no factor when no row is both priced and limited on both tiers", () => {
		expect(mixFactor([usage("hy4-flash-free", 1_000_000)], go, plus).factor).toBeNull()
		expect(mixFactor([usage("gemini-4-hydrogen", 1_000_000)], go, plus).factor).toBeNull()
	})

	test("returns no factor when a tier states no per-model limit", () => {
		const rows = [row("deepseek-v4.1-flash", 10)]
		expect(mixFactor(rows, tier("Go"), plus).factor).toBeNull()
		expect(mixFactor(rows, go, tier("Go Plus")).factor).toBeNull()
	})

	test("leaves out a model only one tier states a limit for", () => {
		const partial = tier("Go Plus", { "gemini-4-argon": 120 })
		expect(mixFactor([row("gemini-4-argon", 10)], go, partial).factor).toBeNull()
	})

	test("counts a priced, limited row with no input/output split as dropped, not counted", () => {
		const splitless: TableRow = { ...usage("deepseek-v4.1-flash", 1_000_000), tokensIn: null }
		const result = mixFactor([row("deepseek-v4.1-flash", 10), splitless], go, plus)
		expect(result.factor).toBeCloseTo(2, 9)
		expect(result.droppedRows).toBe(1)
	})

	test("leaves rows no tier limits, or we do not price, out of the dropped count", () => {
		const result = mixFactor(
			[usage("hy4-flash-free", 1_000_000), usage("gemini-4-hydrogen", 1_000_000)],
			go,
			plus,
		)
		expect(result).toEqual({ factor: null, droppedRows: 0 })
	})

	test("ignores a limit a tier record inherits rather than states", () => {
		const inherited: Record<string, ModelLimit> = Object.create({
			"deepseek-v4.1-flash": {
				usdMonth: 100,
				source: { url: "https://example.test/limits", read: "2026-11-28", quote: "inherited" },
			},
		})
		const from = { ...tier("Go"), modelLimits: inherited }
		expect(mixFactor([row("deepseek-v4.1-flash", 10)], from, plus).factor).toBeNull()
	})
})
