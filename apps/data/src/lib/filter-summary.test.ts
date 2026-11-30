import { describe, expect, test } from "bun:test"
import {
	barCountText,
	filterLabel,
	modelsFilterLabel,
	nameMatches,
	plansFilterLabel,
	selectedPlanCount,
	tiersFilterLabel,
} from "./filter-summary"
import type { PlanBar } from "./plan-bars"
import { ALL } from "./plan-selection"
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

describe("filterLabel", () => {
	test("names the default, all tiers, none and the measured preset", () => {
		expect(filterLabel(null, 5, "default")).toBe("Default")
		expect(filterLabel(5, 5, "all")).toBe("All tiers")
		expect(filterLabel(null, 5)).toBe("All")
		expect(filterLabel(0, 5)).toBe("None")
		expect(filterLabel(2, 5, "measured")).toBe("Measured only")
	})

	test("counts a partial selection", () => {
		expect(filterLabel(3, 5)).toBe("3 of 5")
	})
})

describe("barCountText", () => {
	test("reads as a count of drawn bars", () => {
		expect(barCountText(12, 18)).toBe("12 of 18 bars")
	})
})

describe("trigger labels", () => {
	const groups = selectorOptions([
		bar(),
		bar({ plan: "cursor", key: "cursor:Premium", planName: "Cursor", tier: "Premium" }),
	])

	test("the Plans trigger counts whole plans", () => {
		expect(plansFilterLabel(null, groups, "default")).toBe("Default")
		expect(plansFilterLabel(new Set(["claude:Max", "cursor:Premium"]), groups, "all")).toBe(
			"All tiers",
		)
		expect(plansFilterLabel(new Set(["claude:Max"]), groups, null)).toBe("1 of 2")
		expect(plansFilterLabel(new Set(["claude:Max"]), groups, "measured")).toBe("1 of 2")
	})

	test("the Tiers trigger counts keys and names the presets", () => {
		expect(tiersFilterLabel(null, 4, "default")).toBe("Default")
		expect(tiersFilterLabel(new Set(["claude:Max", "cursor:Premium"]), 4, "all")).toBe("All tiers")
		expect(tiersFilterLabel(new Set(["claude:Max"]), 4, "measured")).toBe("Measured only")
		expect(tiersFilterLabel(new Set(["claude:Max"]), 4, null)).toBe("1 of 4")
	})

	test("the all sentinel reads as all tiers without a key count", () => {
		expect(tiersFilterLabel(ALL, 4, "all")).toBe("All tiers")
		expect(plansFilterLabel(ALL, groups, "all")).toBe("All tiers")
	})

	test("the Models trigger has no preset", () => {
		expect(modelsFilterLabel(null, 9)).toBe("All")
		expect(modelsFilterLabel(new Set(["a", "b"]), 9)).toBe("2 of 9")
		expect(modelsFilterLabel(new Set(), 9)).toBe("None")
	})
})

describe("selectedPlanCount", () => {
	const groups = selectorOptions([
		bar(),
		bar({ plan: "cursor", key: "cursor:Premium", planName: "Cursor", tier: "Premium" }),
	])

	test("counts plans with at least one tier selected", () => {
		expect(selectedPlanCount(new Set(["claude:Max", "cursor:Premium"]), groups)).toBe(2)
		expect(selectedPlanCount(new Set(["claude:Max"]), groups)).toBe(1)
		expect(selectedPlanCount(new Set(), groups)).toBe(0)
	})

	test("counts every plan when no filter is set", () => {
		expect(selectedPlanCount(null, groups)).toBe(2)
	})
})

describe("nameMatches", () => {
	test("matches case-insensitively and treats an empty query as everything", () => {
		expect(nameMatches("Opus 5.5", "")).toBe(true)
		expect(nameMatches("Opus 5.5", "OPUS")).toBe(true)
		expect(nameMatches("Opus 5.5", "haiku")).toBe(false)
	})
})
