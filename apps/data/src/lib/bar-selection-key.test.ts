import { describe, expect, test } from "bun:test"
import type { PlanBar } from "./plan-bars"
import { barSelectionKey } from "./plan-key"
import { selectorOptions } from "./selector-options"

function bar(overrides: Partial<PlanBar> = {}): PlanBar {
	return {
		plan: "claude",
		key: "claude:Max",
		planName: "Claude",
		tier: "Max",
		unit: "tokens",
		kind: "estimate",
		tokens: 100,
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
		...overrides,
	}
}

describe("barSelectionKey", () => {
	test("uses a mixed bar's own key", () => {
		expect(barSelectionKey(bar())).toBe("claude:Max")
	})

	test("uses a model bar's plan-tier key", () => {
		expect(
			barSelectionKey(bar({ key: "claude:Max@claude-opus-5-5", model: "claude-opus-5-5" })),
		).toBe("claude:Max")
	})
})

describe("selectorOptions models", () => {
	test("gives a plan's model bars the same one selector chip as its tier", () => {
		const own = bar({
			key: "claude:Max@claude-opus-5-5",
			model: "claude-opus-5-5",
			mix: [{ model: "claude-opus-5-5", share: 1 }],
		})
		const groups = selectorOptions([bar(), own])
		expect(groups[0]?.options).toHaveLength(1)
		expect(groups[0]?.options[0]?.key).toBe("claude:Max")
		expect(groups[0]?.options[0]?.tier).toBe("Max")
	})
})
