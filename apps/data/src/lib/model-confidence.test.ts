import { describe, expect, test } from "bun:test"
import {
	barModelKeys,
	barModels,
	highConfidenceModels,
	highConfidenceSelection,
	isHighConfidence,
	isRoughModel,
	planConfidenceModel,
} from "./model-confidence"
import { activeModelPreset, knownModels } from "./model-selection"
import type { Limit, ModelLimit, PlanPeak, UsageRow } from "./types"

function selRow(model: string, plan = "claude"): UsageRow {
	return {
		day: "2026-11-24",
		plan,
		model,
		tokensIn: 10,
		tokensOut: 20,
		cacheRead: 0,
		cacheWrite: 0,
		tokensTotal: 30,
		requests: 1,
		granularity: "day",
		bestEffort: false,
	}
}

function entry(overrides: Partial<ModelLimit> = {}): ModelLimit {
	return {
		model: "gemini-4-neon",
		tokens: 100,
		low: 80,
		high: 120,
		processed: { value: 100, low: 80, high: 120 },
		usd: null,
		points: 20,
		readings: 205,
		rough: false,
		...overrides,
	}
}

function limit(byModel: ModelLimit[]): Limit {
	return { tokens: 100, low: 90, high: 110, points: 20, readings: 221, rough: false, byModel }
}

function peak(
	plan: string,
	windows: Partial<Record<"fiveHours" | "sevenDays" | "thirtyDays", Limit | null>>,
): PlanPeak {
	return {
		plan,
		tier: null,
		fiveHours: null,
		sevenDays: null,
		thirtyDays: null,
		limits: { fiveHours: null, sevenDays: null, thirtyDays: null, ...windows },
		measured: [],
	}
}

describe("isHighConfidence", () => {
	test("accepts a firm estimate with a narrow range", () => {
		expect(isHighConfidence(entry())).toBe(true)
	})

	test("never headlines a five-hours-only model", () => {
		const plans = [peak("meta", { fiveHours: limit([entry({ readings: 40 })]) })]
		expect(planConfidenceModel(plans, "meta")).toBeNull()
	})

	test("rejects a rough estimate however many readings it has", () => {
		expect(isHighConfidence(entry({ rough: true }))).toBe(false)
	})

	test("rejects an estimate with no upper bound", () => {
		expect(isHighConfidence(entry({ high: null }))).toBe(false)
	})

	test("rejects an estimate from too few readings or too few meter points", () => {
		expect(isHighConfidence(entry({ readings: 3 }))).toBe(false)
		expect(isHighConfidence(entry({ points: 3, readings: 50 }))).toBe(false)
		expect(isHighConfidence(entry({ points: 5, readings: 10 }))).toBe(true)
	})

	test("rejects an estimate whose range dwarfs its figure", () => {
		expect(isHighConfidence(entry({ low: 25, high: 722 }))).toBe(false)
	})
})

describe("highConfidenceModels and planConfidenceModel", () => {
	test("lists the models with a solo bar per plan", () => {
		const plans = [
			peak("antigravity", {
				sevenDays: limit([
					entry({ model: "gemini-4-neon" }),
					entry({ model: "gemini-4-hydrogen" }),
				]),
			}),
			peak("claude", { sevenDays: limit([entry({ model: "claude-opus-5-5" })]) }),
		]
		expect(barModels(plans).get("antigravity")).toEqual(
			new Set(["gemini-4-neon", "gemini-4-hydrogen"]),
		)
		expect(barModelKeys(plans)).toEqual(
			new Set(["gemini-4-neon", "gemini-4-hydrogen", "claude-opus-5-5"]),
		)
	})

	const plans = [
		peak("antigravity", {
			sevenDays: limit([
				entry({ model: "gemini-4-neon", readings: 205 }),
				entry({ model: "gemini-4-hydrogen", rough: true, readings: 6, low: 52, high: 1422 }),
			]),
			fiveHours: limit([entry({ model: "gemini-4-hydrogen", readings: 11, low: 58, high: 142 })]),
		}),
		peak("meta", {
			sevenDays: limit([
				entry({ model: "muse-ember-1.0", readings: 40, low: 96, high: 104 }),
				entry({ model: "muse-spark-1.3", rough: true, readings: 2 }),
				entry({ model: "muse-wonder-1.0", rough: true, readings: 2, high: null }),
			]),
		}),
	]

	test("keeps only firm models, judged by their week rather than their five hours", () => {
		expect(highConfidenceModels(plans)).toEqual(new Set(["gemini-4-neon", "muse-ember-1.0"]))
	})

	test("picks a plan's firmest model by readings", () => {
		expect(planConfidenceModel(plans, "meta")).toBe("muse-ember-1.0")
		expect(planConfidenceModel(plans, "antigravity")).toBe("gemini-4-neon")
	})

	test("marks rough models per plan", () => {
		expect(isRoughModel(plans, "meta", "muse-spark-1.3")).toBe(true)
		expect(isRoughModel(plans, "meta", "muse-ember-1.0")).toBe(false)
		expect(isRoughModel(plans, "meta", "muse-unknown")).toBe(false)
	})

	test("falls back to the month when a plan has no week", () => {
		const cursor = peak("cursor", {
			thirtyDays: limit([entry({ model: "grok-4.7", readings: 178, low: 98, high: 102 })]),
		})
		expect(highConfidenceModels([cursor])).toEqual(new Set(["grok-4.7"]))
	})
})

describe("the high-confidence preset (selection side)", () => {
	const entry = (model: string, rough: boolean): ModelLimit => ({
		model,
		tokens: 100,
		low: 90,
		high: 110,
		processed: { value: 100, low: 90, high: 110 },
		usd: null,
		points: 5,
		readings: 50,
		rough,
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
					byModel: [entry("claude-opus-5-5", false), entry("claude-haiku-5-5", true)],
				},
				thirtyDays: null,
			},
			measured: [],
		},
	]
	const rows = [selRow("claude-opus-5-5"), selRow("claude-haiku-5-5"), selRow("claude-sonnet-5-5")]

	test("selects only models with a firm estimate that the rows name", () => {
		expect(highConfidenceSelection(knownModels(rows), plans)).toEqual(new Set(["claude-opus-5-5"]))
	})

	test("names the confident set as its own preset", () => {
		expect(activeModelPreset(new Set(["claude-opus-5-5"]), rows, plans)).toBe("default")
		const confident = new Set(["claude-opus-5-5", "claude-sonnet-5-5"])
		const withSonnetFirm: PlanPeak[] = [
			{
				...plans[0]!,
				limits: {
					fiveHours: null,
					thirtyDays: null,
					sevenDays: {
						tokens: 100,
						low: 90,
						high: 110,
						points: 5,
						readings: 50,
						rough: false,
						byModel: [entry("claude-opus-5-5", false), entry("claude-sonnet-5-5", false)],
					},
				},
			},
		]
		expect(highConfidenceSelection(knownModels(rows), withSonnetFirm)).toEqual(confident)
		expect(activeModelPreset(confident, rows, withSonnetFirm)).toBe("confident")
	})
})
