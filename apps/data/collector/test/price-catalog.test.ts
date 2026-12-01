import { describe, expect, test } from "bun:test"
import {
	MODEL_PRICES,
	type ModelPrice,
	modelKey,
	modelPriceOn,
	PLAN_PRICES,
	type PlanPrice,
	PRICE_READ,
	planPriceOn,
	tokenCost,
} from "../src/price-catalog"
import { TIERS } from "../src/tiers"

function pricedPlans(): [string, readonly PlanPrice[]][] {
	const entries: [string, readonly PlanPrice[]][] = []
	for (const [plan, prices] of Object.entries(PLAN_PRICES)) {
		if (prices !== undefined) entries.push([plan, prices])
	}
	return entries
}

function currentTier(plan: string): string | null {
	const tiers = TIERS[plan as keyof typeof TIERS] ?? []
	return tiers.find((tier) => tier.to === null)?.name ?? null
}

function expectPriceSource(plan: string, entry: PlanPrice): void {
	if (entry.usdMonth === null || entry.usdMonth === 0) return
	expect(entry.source).not.toBeNull()
	if (entry.source === null) return
	expect(entry.source.url.startsWith("https://")).toBe(true)
	// Grok Build's page was read on its own day, the rest on the catalogue's shared day.
	expect(entry.source.read).toBe(plan === "cursor" ? "2026-12-01" : PRICE_READ)
	expect(entry.source.quote.trim().length).toBeGreaterThan(0)
}

describe("the plan price catalogue", () => {
	test("gives every stated price a dated public source", () => {
		for (const [plan, prices] of pricedPlans()) {
			for (const entry of prices) expectPriceSource(plan, entry)
		}
	})

	test("reads Grok Build's four tiers from its own page on 2026-12-01", () => {
		const prices = PLAN_PRICES.cursor ?? []
		expect(prices.map((entry) => [entry.tier, entry.usdMonth])).toEqual([
			["Plus", 8],
			["Premium", 30],
			["Super", 100],
			["Ultra", 200],
		])
		for (const entry of prices) {
			expect(entry.source?.url).toBe("https://grok.com/pricing")
			expect(entry.source?.read).toBe("2026-12-01")
		}
	})

	test("keeps every plan's tier names unique", () => {
		for (const [, prices] of pricedPlans()) {
			const names = prices.map((entry) => entry.tier)
			expect(new Set(names).size).toBe(names.length)
		}
	})

	test("prices the current tier of every plan it catalogues", () => {
		for (const [plan, prices] of pricedPlans()) {
			const tier = currentTier(plan)
			if (tier === null) continue
			expect(prices.some((entry) => entry.tier === tier)).toBe(true)
		}
	})

	test("reads the stated monthly figures", () => {
		expect(planPriceOn("claude", "Max")?.usdMonth).toBe(100)
		expect(planPriceOn("opencode-go", "Go")?.usdMonth).toBe(10)
		expect(planPriceOn("opencode-go", "Go Plus")?.usdMonth).toBe(40)
		expect(planPriceOn("cursor", "Ultra")?.usdMonth).toBe(200)
		expect(planPriceOn("command-code", "GOAT")?.usdMonth).toBe(10)
		expect(planPriceOn("mistral", "Pro")?.usdMonth).toBe(14.99)
		expect(planPriceOn("antigravity", "Google AI Pro")?.usdMonth).toBe(19.99)
		expect(planPriceOn("antigravity", "Google AI Ultra 5x")?.usdMonth).toBe(99.99)
		expect(planPriceOn("antigravity", "Google AI Ultra 20x")?.usdMonth).toBe(199.99)
		expect(planPriceOn("meta", "Everyday Usage")?.usdMonth).toBe(5)
		expect(planPriceOn("meta", "Maximum Usage")?.usdMonth).toBe(200)
		expect(planPriceOn("opencode-free", "Free")?.usdMonth).toBe(0)
	})

	test("gives a tier the catalogue does not name no price", () => {
		expect(planPriceOn("antigravity", "Google AI Ultra")).toBeNull()
		expect(planPriceOn("meta", "Muse")).toBeNull()
		expect(planPriceOn("claude", null)).toBeNull()
	})
})

describe("the model price catalogue", () => {
	test("gives every model a dated public source and four figures", () => {
		for (const [id, price] of Object.entries(MODEL_PRICES)) {
			expect(id).toBe(modelKey(id))
			expect(price.source.url.startsWith("https://")).toBe(true)
			expect(price.source.read).toBe(PRICE_READ)
			expect(price.source.quote.trim().length).toBeGreaterThan(0)
			expect(price.input).toBeGreaterThan(0)
			expect(price.output).toBeGreaterThan(0)
			expect(price.cacheRead).toBeGreaterThan(0)
		}
	})

	test("reads the list prices per million tokens", () => {
		expect(modelPriceOn("claude-opus-5-5")).toMatchObject({
			input: 4,
			output: 20,
			cacheRead: 0.2,
			cacheWrite: 5,
		})
		expect(modelPriceOn("deepseek-v4.1-flash")?.cacheWrite).toBeNull()
		expect(modelPriceOn("gemini-4-hydrogen")?.cacheRead).toBe(0.075)
	})

	test("reads the list prices of the four newly catalogued models", () => {
		expect(modelPriceOn("gemini-4-neon")).toMatchObject({
			input: 3,
			output: 15,
			cacheRead: 0.15,
			cacheWrite: null,
			source: { url: "https://aistudio.google.com/docs/pricing" },
		})
		expect(modelPriceOn("muse-spark-1.3")).toMatchObject({
			input: 1.25,
			output: 4.25,
			cacheRead: 0.15,
			cacheWrite: null,
			source: { url: "https://dev.meta.ai/docs/pricing-rate-limits" },
		})
		expect(modelPriceOn("muse-ember-1.0")).toMatchObject({
			input: 0.1,
			output: 0.5,
			cacheRead: 0.004,
			cacheWrite: null,
			source: { url: "https://dev.meta.ai/docs/pricing-rate-limits" },
		})
		expect(modelPriceOn("muse-wonder-1.0")).toMatchObject({
			input: 4,
			output: 20,
			cacheRead: 0.2,
			cacheWrite: null,
			source: { url: "https://dev.meta.ai/docs/pricing-rate-limits" },
		})
	})

	test("drops a provider prefix from a usage row's model id", () => {
		expect(modelKey("deepseek/deepseek-v4.1-flash")).toBe("deepseek-v4.1-flash")
		expect(modelPriceOn("deepseek/deepseek-v4.1-flash")?.input).toBe(0.15)
		expect(modelPriceOn("opencode/gemini/gemini-4-argon")?.output).toBe(10)
	})

	test("drops one reasoning-effort suffix when the base model is priced", () => {
		expect(modelKey("claude-opus-5-5-high")).toBe("claude-opus-5-5")
		expect(modelKey("gemini-4-hydrogen-tiered-high")).toBe("gemini-4-hydrogen")
		expect(modelKey("gemini-4-hydrogen-tiered-medium")).toBe("gemini-4-hydrogen")
		expect(modelKey("gemini-4-hydrogen-tiered-low")).toBe("gemini-4-hydrogen")
		expect(modelKey("gemini-4-hydrogen-xhigh")).toBe("gemini-4-hydrogen")
		expect(modelKey("gemini-4-hydrogen-minimal")).toBe("gemini-4-hydrogen")
		expect(modelKey("opencode/gemini/gemini-4-hydrogen-medium")).toBe("gemini-4-hydrogen")
		expect(modelPriceOn("claude-opus-5-5-low")?.input).toBe(4)
		expect(modelPriceOn("gemini-4-hydrogen-xhigh")?.cacheRead).toBe(0.075)
	})

	test("keeps an id whose base model the catalogue does not price", () => {
		expect(modelKey("gpt-5-low-latency")).toBe("gpt-5-low-latency")
		expect(modelKey("made-up-model-high")).toBe("made-up-model-high")
		expect(modelKey("gpt-5-tiered-high")).toBe("gpt-5-tiered-high")
		expect(modelPriceOn("made-up-model-high")).toBeNull()
	})

	test("gives an unknown model no price", () => {
		expect(modelPriceOn("made-up-model")).toBeNull()
	})
})

describe("tokenCost", () => {
	/** A hand-written price: $4 in, $20 out, $0.20 a cache read and $5 a cache write a million. */
	const price: ModelPrice = {
		input: 4,
		output: 20,
		cacheRead: 0.2,
		cacheWrite: 5,
		source: { url: "", read: "", quote: "" },
	}

	test("prices all four kinds at their list price", () => {
		const cost = tokenCost(
			{
				tokensIn: 1_000_000,
				tokensOut: 1_000_000,
				cacheRead: 2_000_000,
				cacheWrite: 1_000_000,
			},
			price,
		)
		expect(cost).toBeCloseTo(29.4, 6)
	})

	test("prices a cache write at the input price when none is stated", () => {
		const cost = tokenCost(
			{ tokensIn: 1_000_000, tokensOut: null, cacheRead: null, cacheWrite: 1_000_000 },
			{ ...price, cacheWrite: null },
		)
		expect(cost).toBeCloseTo(8, 6)
	})

	test("counts a missing kind as zero", () => {
		expect(
			tokenCost({ tokensIn: 1_000_000, tokensOut: null, cacheRead: null, cacheWrite: null }, price),
		).toBe(4)
	})

	test("has no cost when the row has no input or output to price", () => {
		expect(
			tokenCost({ tokensIn: null, tokensOut: null, cacheRead: 5_000_000, cacheWrite: null }, price),
		).toBeNull()
	})
})
