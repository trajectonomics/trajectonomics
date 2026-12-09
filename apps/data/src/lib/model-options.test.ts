import { describe, expect, test } from "bun:test"
import { modelOptionGroups } from "./model-options"
import type { SelectorGroup } from "./selector-options"
import type { PlanPeak, UsageRow } from "./types"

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

const groups: SelectorGroup[] = [
	{
		plan: "claude",
		planName: "Claude",
		options: [{ key: "claude:Max", tier: "Max", scaled: false }],
	},
	{ plan: "cursor", planName: "Cursor", options: [{ key: "cursor", tier: null, scaled: false }] },
]

describe("modelOptionGroups", () => {
	test("lists each plan's models named and ordered by tokens", () => {
		const result = modelOptionGroups(
			[
				row("claude", "claude-opus-5-5", 100),
				row("claude", "claude-haiku-5-5", 300),
				row("claude", "claude-opus-5-5", 50),
			],
			groups,
		)
		expect(result.map((group) => group.plan)).toEqual(["claude"])
		expect(result[0]?.planName).toBe("Claude")
		expect(result[0]?.options).toEqual([
			{ key: "claude:claude-haiku-5-5", label: "Haiku 5.5" },
			{ key: "claude:claude-opus-5-5", label: "Opus 5.5" },
		])
	})

	test("lists only models with a solo bar when the peaks are known", () => {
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
					readings: 50,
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
							readings: 50,
							rough: false,
						},
					],
				},
				thirtyDays: null,
			},
			measured: [],
		}
		const result = modelOptionGroups(
			[row("claude", "claude-opus-5-5", 100), row("claude", "claude-sonnet-5-5", 900)],
			groups,
			[peak],
		)
		expect(result[0]?.options).toEqual([{ key: "claude:claude-opus-5-5", label: "Opus 5.5" }])
	})

	test("keeps the plans in selector order and skips a plan with no rows", () => {
		const result = modelOptionGroups([row("cursor", "composer-2", 10)], groups)
		expect(result.map((group) => group.planName)).toEqual(["Cursor"])
	})
})
