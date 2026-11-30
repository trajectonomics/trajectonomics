import { describe, expect, test } from "bun:test"
import { type ModelSelection, modelVisible, planModelKeys } from "./model-selection"
import type { UsageRow } from "./types"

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
		const keys = planModelKeys(rows, new Set(["claude-opus-5-5-high"]))
		expect(keys.get("antigravity")).toEqual(new Set(["claude-opus-5-5"]))
		expect(keys.has("claude")).toBe(false)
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
		const medium = new Set(["gemini-4-neon-medium"])
		expect(modelVisible(medium, neon, planModelKeys(neonRows, medium))).toBe(true)
		const hydrogen = new Set(["gemini-4-hydrogen-high"])
		expect(modelVisible(hydrogen, neon, planModelKeys(neonRows, hydrogen))).toBe(false)
	})

	test("hides a mixed bar whose mix is empty when its plan has no ticked model", () => {
		expect(modelVisible(new Set(), withoutMix, keysFor(new Set()))).toBe(false)
		expect(modelVisible(new Set(["gone"]), withoutMix, keysFor(new Set(["gone"])))).toBe(false)
		expect(modelVisible(new Set(["a"]), withoutMix, keysFor(new Set(["a"])))).toBe(true)
	})

	test("matches a ticked model inside its own plan only", () => {
		const shared = [row("claude-opus-5-5-high", "antigravity"), row("claude-opus-5-5", "claude")]
		const bar = (plan: string) => ({
			plan,
			model: "claude-opus-5-5",
			mix: [{ model: "claude-opus-5-5", share: 1 }],
		})
		const antigravityOnly = new Set(["claude-opus-5-5-high"])
		const antigravityKeys = planModelKeys(shared, antigravityOnly)
		expect(modelVisible(antigravityOnly, bar("antigravity"), antigravityKeys)).toBe(true)
		expect(modelVisible(antigravityOnly, bar("claude"), antigravityKeys)).toBe(false)

		const claudeOnly = new Set(["claude-opus-5-5"])
		const claudeKeys = planModelKeys(shared, claudeOnly)
		expect(modelVisible(claudeOnly, bar("claude"), claudeKeys)).toBe(true)
		expect(modelVisible(claudeOnly, bar("antigravity"), claudeKeys)).toBe(false)
	})
})
