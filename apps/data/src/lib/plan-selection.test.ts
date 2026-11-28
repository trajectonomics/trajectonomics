import { describe, expect, test } from "bun:test"
import type { PlanBar } from "./plan-bars"
import {
	isSelected,
	planVisible,
	selectionFromSearch,
	selectionToSearch,
	selectorOptions,
} from "./plan-selection"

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
		derived: false,
		scaledFrom: null,
		factor: null,
		collecting: null,
		...overrides,
	}
}

describe("selectionFromSearch", () => {
	test("reads a comma-separated selection", () => {
		expect(selectionFromSearch("?plans=claude%3APro%2Ccursor%3APremium")).toEqual(
			new Set(["claude:Pro", "cursor:Premium"]),
		)
	})

	test("is null when the parameter is absent or empty", () => {
		expect(selectionFromSearch("")).toBeNull()
		expect(selectionFromSearch("?asOf=2026-11-27")).toBeNull()
		expect(selectionFromSearch("?plans=")).toBeNull()
	})
})

describe("selectionToSearch", () => {
	test("round-trips the selection and keeps another parameter", () => {
		const selection = new Set(["claude:Pro", "cursor:Premium"])
		const search = selectionToSearch("?asOf=2026-11-27", selection)
		expect(new URLSearchParams(search).get("asOf")).toBe("2026-11-27")
		expect(selectionFromSearch(search)).toEqual(selection)
	})

	test("removes the parameter when everything is selected", () => {
		expect(selectionToSearch("?asOf=2026-11-27&plans=claude", null)).toBe("?asOf=2026-11-27")
		expect(selectionToSearch("?plans=claude", null)).toBe("")
	})
})

describe("isSelected", () => {
	test("selects every key when no filter is set", () => {
		expect(isSelected(null, "claude:Pro")).toBe(true)
	})

	test("selects only the keys in the set", () => {
		const selection = new Set(["claude:Pro"])
		expect(isSelected(selection, "claude:Pro")).toBe(true)
		expect(isSelected(selection, "claude:Max")).toBe(false)
	})
})

describe("planVisible", () => {
	test("shows every plan when no filter is set", () => {
		expect(planVisible(null, "claude")).toBe(true)
	})

	test("shows a plan when any of its keys is selected", () => {
		expect(planVisible(new Set(["claude:Pro"]), "claude")).toBe(true)
		expect(planVisible(new Set(["claude:Pro"]), "cursor")).toBe(false)
	})

	test("accepts the plan's own key and nothing looser than its prefix", () => {
		expect(planVisible(new Set(["claude"]), "claude")).toBe(true)
		expect(planVisible(new Set(["claude-other"]), "claude")).toBe(false)
	})

	test("shows nothing for an empty selection", () => {
		expect(planVisible(new Set(), "claude")).toBe(false)
	})
})

describe("selectorOptions", () => {
	test("groups by plan in first-seen order, measured tier before scaled tiers by catalogue", () => {
		const groups = selectorOptions([
			bar({ key: "claude:Ultra", tier: "Ultra", scaledFrom: "Max", factor: 2, tokens: 200 }),
			bar({
				plan: "cursor",
				key: "cursor:Premium",
				planName: "Cursor",
				tier: "Premium",
				tokens: 400,
			}),
			bar(),
			bar({ key: "claude:Pro", tier: "Pro", scaledFrom: "Max", factor: 0.2, tokens: 20 }),
			bar({
				plan: "cursor",
				key: "cursor:Plus",
				planName: "Cursor",
				tier: "Plus",
				scaledFrom: "Premium",
				factor: 0.25,
				tokens: 100,
			}),
		])
		expect(groups.map((group) => group.plan)).toEqual(["claude", "cursor"])
		expect(groups[0]?.options.map((option) => option.tier)).toEqual(["Max", "Pro", "Ultra"])
		expect(groups[0]?.options.map((option) => option.scaled)).toEqual([false, true, true])
		expect(groups[1]?.options.map((option) => option.tier)).toEqual(["Premium", "Plus"])
	})

	test("never lists the same key twice", () => {
		const groups = selectorOptions([bar(), bar({ tokens: 90 })])
		expect(groups[0]?.options).toHaveLength(1)
	})
})
