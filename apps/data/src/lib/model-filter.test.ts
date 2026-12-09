import { describe, expect, test } from "bun:test"
import { type ModelSelection, menuModels, modelVisible, planModelKeys } from "./model-selection"
import type { ModelLimit, PlanPeak, UsageRow } from "./types"

function row(model: string, plan = "claude", tokensTotal = 30): UsageRow {
	return {
		day: "2026-11-24",
		plan,
		model,
		tokensIn: 10,
		tokensOut: 20,
		cacheRead: 0,
		cacheWrite: 0,
		tokensTotal,
		requests: 1,
		granularity: "day",
		bestEffort: false,
	}
}

describe("planModelKeys", () => {
	const rows = [
		row("claude-opus-5-5-high", "antigravity"),
		row("claude-opus-5-5", "claude"),
		row("gemini-4-neon-medium", "antigravity"),
	]

	test("pools each plan's selected rows under their limit keys", () => {
		const keys = planModelKeys(rows, new Set(["claude-opus-5-5"]))
		expect(keys.get("antigravity")).toEqual(new Set(["claude-opus-5-5"]))
		expect(keys.get("claude")).toEqual(new Set(["claude-opus-5-5"]))
	})

	test("gives every plan's keys for all and no plan for none", () => {
		expect(planModelKeys(rows, null).get("claude")).toEqual(new Set(["claude-opus-5-5"]))
		expect(planModelKeys(rows, null).get("antigravity")).toEqual(
			new Set(["claude-opus-5-5", "gemini-4-neon"]),
		)
		expect(planModelKeys(rows, new Set()).size).toBe(0)
	})
})

describe("modelVisible", () => {
	const rows = [row("a"), row("b"), row("claude-opus-5-5", "claude")]
	const keysFor = (selection: ModelSelection) => planModelKeys(rows, selection)
	const own = { plan: "claude", model: "a", mix: [{ model: "a", share: 1 }] }
	const mixed = {
		plan: "claude",
		model: null,
		mix: [
			{ model: "a", share: 0.6 },
			{ model: "b", share: 0.4 },
		],
	}
	const withoutMix = { plan: "claude", model: null, mix: [] }

	test("shows every bar when every model is selected", () => {
		const keys = keysFor(null)
		expect(modelVisible(null, own, keys)).toBe(true)
		expect(modelVisible(null, mixed, keys)).toBe(true)
		expect(modelVisible(null, withoutMix, keys)).toBe(true)
	})

	test("shows a model bar only when its model is selected", () => {
		expect(modelVisible(new Set(["a"]), own, keysFor(new Set(["a"])))).toBe(true)
		expect(modelVisible(new Set(["b"]), own, keysFor(new Set(["b"])))).toBe(false)
		expect(modelVisible(new Set(), own, keysFor(new Set()))).toBe(false)
	})

	test("shows a mixed bar when any model behind it is selected", () => {
		expect(modelVisible(new Set(["b"]), mixed, keysFor(new Set(["b"])))).toBe(true)
		expect(modelVisible(new Set(["gone"]), mixed, keysFor(new Set(["gone"])))).toBe(false)
		expect(modelVisible(new Set(), mixed, keysFor(new Set()))).toBe(false)
	})

	test("matches a pooled model bar through its effort variants", () => {
		const neonRows = [row("gemini-4-neon-medium", "antigravity")]
		const neon = {
			plan: "antigravity",
			model: "gemini-4-neon",
			mix: [{ model: "gemini-4-neon", share: 1 }],
		}
		const pooled = new Set(["gemini-4-neon"])
		expect(modelVisible(pooled, neon, planModelKeys(neonRows, pooled))).toBe(true)
		const hydrogen = new Set(["gemini-4-hydrogen"])
		expect(modelVisible(hydrogen, neon, planModelKeys(neonRows, hydrogen))).toBe(false)
	})

	test("hides a mixed bar whose mix is empty when its plan has no ticked model", () => {
		expect(modelVisible(new Set(), withoutMix, keysFor(new Set()))).toBe(false)
		expect(modelVisible(new Set(["gone"]), withoutMix, keysFor(new Set(["gone"])))).toBe(false)
		expect(modelVisible(new Set(["a"]), withoutMix, keysFor(new Set(["a"])))).toBe(true)
	})

	test("matches a ticked pooled model only where its rows pool to it", () => {
		const shared = [
			row("claude-opus-5-5-high", "antigravity"),
			row("claude-opus-5-5", "claude"),
			row("gemini-4-neon-medium", "antigravity"),
		]
		const bar = (plan: string, model: string) => ({
			plan,
			model,
			mix: [{ model, share: 1 }],
		})
		const neonOnly = new Set(["gemini-4-neon"])
		const neonKeys = planModelKeys(shared, neonOnly)
		expect(modelVisible(neonOnly, bar("antigravity", "gemini-4-neon"), neonKeys)).toBe(true)
		expect(modelVisible(neonOnly, bar("claude", "claude-opus-5-5"), neonKeys)).toBe(false)
		expect(modelVisible(neonOnly, bar("antigravity", "claude-opus-5-5"), neonKeys)).toBe(false)
	})
})

describe("menuModels", () => {
	const entry = (model: string): ModelLimit => ({
		model,
		tokens: 100,
		low: 90,
		high: 110,
		processed: { value: 100, low: 90, high: 110 },
		usd: null,
		points: 5,
		readings: 50,
		rough: false,
	})
	const plans: PlanPeak[] = [
		{
			plan: "claude",
			tier: "Max",
			fiveHours: null,
			sevenDays: null,
			thirtyDays: null,
			limits: {
				fiveHours: null,
				sevenDays: {
					tokens: 100,
					low: 90,
					high: 110,
					points: 5,
					readings: 50,
					rough: false,
					byModel: [entry("claude-opus-5-5")],
				},
				thirtyDays: null,
			},
			measured: [],
		},
		{
			plan: "antigravity",
			tier: "Google AI Pro",
			fiveHours: null,
			sevenDays: null,
			thirtyDays: null,
			limits: {
				fiveHours: null,
				sevenDays: {
					tokens: 100,
					low: 90,
					high: 110,
					points: 5,
					readings: 50,
					rough: false,
					byModel: [entry("gemini-4-neon")],
				},
				thirtyDays: null,
			},
			measured: [],
		},
	]
	const rows = [
		row("claude-opus-5-5"),
		row("claude-sonnet-5-5"),
		row("gemini-4-neon-high", "antigravity"),
		row("gemini-4-neon-medium", "antigravity"),
	]

	test("keeps only models with a solo bar, efforts pooled", () => {
		expect(menuModels(rows, plans)).toEqual(new Set(["claude-opus-5-5", "gemini-4-neon"]))
	})

	test("keeps a pooled key only where its own plan has the bar", () => {
		const parityRows = [row("grok-4.7", "claude"), row("claude-opus-5-5", "claude")]
		expect(menuModels(parityRows, plans)).toEqual(new Set(["claude-opus-5-5"]))
	})

	test("falls back to every pooled model without peaks", () => {
		expect(menuModels(rows)).toEqual(
			new Set(["claude-opus-5-5", "claude-sonnet-5-5", "gemini-4-neon"]),
		)
		expect(menuModels(rows, [])).toEqual(menuModels(rows))
	})
})
