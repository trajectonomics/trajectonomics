import { describe, expect, test } from "bun:test"
import { defaultModels } from "./default-models"
import type { ModelLimit, PlanPeak, UsageRow } from "./types"

function row(plan: string, model: string, tokensTotal: number): UsageRow {
	return {
		day: "2026-11-24",
		plan,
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

describe("defaultModels", () => {
	test("selects each plan's headline model and pools its effort variants into one key", () => {
		const selected = defaultModels([
			row("antigravity", "gemini-4-neon-high", 300),
			row("antigravity", "gemini-4-neon-medium", 100),
			row("antigravity", "gemini-4-hydrogen", 900),
			row("claude", "claude-opus-5-5", 400),
			row("claude", "claude-sonnet-5-5", 900),
			row("claude", "claude-haiku-5-5", 50),
		])
		expect(selected).toEqual(new Set(["antigravity:gemini-4-neon", "claude:claude-opus-5-5"]))
	})

	test("adds nothing for a headline model the rows never name", () => {
		expect(defaultModels([row("cursor", "composer-2", 700)])).toEqual(new Set())
	})

	test("gives a plan missing from the headline list its largest model", () => {
		const selected = defaultModels([
			row("mistral", "mistral-small", 120),
			row("mistral", "mistral-large", 500),
		])
		expect(selected).toEqual(new Set(["mistral:mistral-large"]))
	})

	test("pools a plan's effort variants before picking its largest model", () => {
		const selected = defaultModels([
			row("mistral", "claude-opus-5-5-high", 40),
			row("mistral", "claude-opus-5-5-medium", 40),
			row("mistral", "claude-sonnet-5-5", 50),
		])
		expect(selected).toEqual(new Set(["mistral:claude-opus-5-5"]))
	})

	test("keeps the pick deterministic on a token tie", () => {
		const selected = defaultModels([
			row("mistral", "mistral-small", 100),
			row("mistral", "mistral-large", 100),
		])
		expect(selected).toEqual(new Set(["mistral:mistral-large"]))
	})

	test("is empty without rows", () => {
		expect(defaultModels([])).toEqual(new Set())
	})

	test("gives way to a plan's firmest model when its headline estimate is rough", () => {
		const entry = (model: string, rough: boolean, readings: number): ModelLimit => ({
			model,
			tokens: 100,
			low: 90,
			high: 110,
			processed: { value: 100, low: 90, high: 110 },
			usd: null,
			points: 5,
			readings,
			rough,
		})
		const peak: PlanPeak = {
			plan: "meta",
			tier: "Everyday Usage",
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
					readings: 42,
					rough: false,
					byModel: [entry("muse-ember-1.0", true, 2), entry("muse-spark-1.3", false, 40)],
				},
				thirtyDays: null,
			},
			measured: [],
		}
		const selected = defaultModels(
			[row("meta", "muse-ember-1.0", 100), row("meta", "muse-spark-1.3", 50)],
			[peak],
		)
		expect(selected).toEqual(new Set(["meta:muse-spark-1.3"]))
	})

	test("gives a barless plan nothing when the peaks are known", () => {
		const peak: PlanPeak = {
			plan: "claude",
			tier: "Max",
			fiveHours: null,
			sevenDays: null,
			thirtyDays: null,
			limits: { fiveHours: null, sevenDays: null, thirtyDays: null },
			measured: [],
		}
		const selected = defaultModels(
			[row("mistral", "mistral-small", 120), row("mistral", "mistral-large", 500)],
			[peak],
		)
		expect(selected).toEqual(new Set())
	})

	test("keeps a firm headline pick when the peaks are known", () => {
		const peak: PlanPeak = {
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
					readings: 42,
					rough: false,
					byModel: [
						{
							model: "claude-opus-5-5",
							tokens: 100,
							low: 90,
							high: 110,
							processed: { value: 100, low: 90, high: 110 },
							usd: null,
							points: 5,
							readings: 51,
							rough: false,
						},
					],
				},
				thirtyDays: null,
			},
			measured: [],
		}
		const selected = defaultModels(
			[row("claude", "claude-opus-5-5", 10), row("claude", "claude-sonnet-5-5", 900)],
			[peak],
		)
		expect(selected).toEqual(new Set(["claude:claude-opus-5-5"]))
	})
})
