import { describe, expect, test } from "bun:test"
import type { PlanBar } from "./plan-bars"
import { planBars } from "./plan-bars"
import {
	activePreset,
	allSelectorKeys,
	isSelected,
	knownSelection,
	optionLabel,
	planVisible,
	selectionFromSearch,
	selectionToSearch,
} from "./plan-selection"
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

	test("reads none back as the empty selection Clear writes", () => {
		expect(selectionFromSearch("?plans=none")).toEqual(new Set())
	})
})

describe("selectionToSearch", () => {
	test("round-trips the selection and keeps another parameter", () => {
		const selection = new Set(["claude:Pro", "cursor:Premium"])
		const search = selectionToSearch("?asOf=2026-11-27", selection)
		expect(new URLSearchParams(search).get("asOf")).toBe("2026-11-27")
		expect(selectionFromSearch(search)).toEqual(selection)
	})

	test("writes and reads back the empty selection, so Clear survives a reload", () => {
		const search = selectionToSearch("?asOf=2026-11-27", new Set())
		expect(new URLSearchParams(search).get("plans")).toBe("none")
		expect(selectionFromSearch(search)).toEqual(new Set())
	})

	test("removes the parameter when everything is selected", () => {
		expect(selectionToSearch("?asOf=2026-11-27&plans=claude", null)).toBe("?asOf=2026-11-27")
		expect(selectionToSearch("?plans=claude", null)).toBe("")
	})
})

describe("isSelected", () => {
	test("selects every key when no filter is set and only the keys in a set otherwise", () => {
		const selection = new Set(["claude:Pro"])
		expect(isSelected(null, "claude:Pro")).toBe(true)
		expect(isSelected(selection, "claude:Pro")).toBe(true)
		expect(isSelected(selection, "claude:Max")).toBe(false)
	})
})

describe("planVisible", () => {
	test("shows everything with no filter, and nothing for an empty selection", () => {
		expect(planVisible(null, "claude")).toBe(true)
		expect(planVisible(new Set(), "claude")).toBe(false)
	})

	test("shows a plan when any of its keys is selected", () => {
		expect(planVisible(new Set(["claude:Pro"]), "claude")).toBe(true)
		expect(planVisible(new Set(["claude:Pro"]), "cursor")).toBe(false)
	})

	test("accepts the plan's own key and nothing looser than its prefix", () => {
		expect(planVisible(new Set(["claude"]), "claude")).toBe(true)
		expect(planVisible(new Set(["claude-other"]), "claude")).toBe(false)
	})
})

/** Two Claude bars, one measured and one scaled, for the selection predicates. */
const selectionGroups = () =>
	selectorOptions([
		bar(),
		bar({ key: "claude:Pro", tier: "Pro", scaledFrom: "Max", factor: 0.2, tokens: 20 }),
	])

describe("knownSelection", () => {
	const groups = selectionGroups()

	test("keeps only the keys the selector knows", () => {
		expect(knownSelection(new Set(["claude:Max", "gone:Max"]), groups)).toEqual(
			new Set(["claude:Max"]),
		)
	})

	test("falls back to every bar when no key is known", () => {
		expect(knownSelection(new Set(["gone:Max"]), groups)).toBeNull()
	})

	test("keeps an explicit empty selection empty", () => {
		expect(knownSelection(new Set(), groups)).toEqual(new Set())
	})

	test("keeps everything selected", () => {
		expect(knownSelection(null, groups)).toBeNull()
	})
})

describe("presets", () => {
	const groups = selectionGroups()

	test("allSelectorKeys lists every tier key in group order, once each", () => {
		expect(allSelectorKeys(selectionGroups())).toEqual(["claude:Max", "claude:Pro"])
		expect(allSelectorKeys([])).toEqual([])
	})

	test("activePreset names the default, full set and measured set", () => {
		expect(activePreset(null, groups)).toBe("default")
		expect(activePreset(new Set(["claude:Max", "claude:Pro"]), groups)).toBe("all")
		expect(activePreset(new Set(["claude:Max"]), groups)).toBe("measured")
	})

	test("activePreset names none for an empty set and has no preset for a partial set", () => {
		expect(activePreset(new Set(), groups)).toBe("none")
		expect(activePreset(new Set(["claude:Pro"]), groups)).toBeNull()
	})
})

describe("optionLabel", () => {
	test("names the plan, the tier and that a scaled tier is estimated", () => {
		expect(optionLabel("Claude", { key: "claude:Max", tier: "Max", scaled: false })).toBe(
			"Claude Max",
		)
		expect(optionLabel("Claude", { key: "claude:Pro", tier: "Pro", scaled: true })).toBe(
			"Claude Pro estimated",
		)
	})

	test("names a tierless plan's one chip", () => {
		expect(optionLabel("Meta", { key: "meta", tier: null, scaled: false })).toBe("Meta All tiers")
	})

	test("does not repeat the plan's own word in a tier", () => {
		expect(
			optionLabel("OpenCode Go", { key: "opencode-go:Go Plus", tier: "Go Plus", scaled: true }),
		).toBe("OpenCode Go Plus estimated")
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

	test("covers a plan whose only bar has no figure", () => {
		const bars = planBars(
			[
				{
					plan: "claude",
					tier: "Max",
					fiveHours: null,
					sevenDays: null,
					thirtyDays: null,
					measured: [],
				},
			],
			{ day: "2026-11-27", planSince: {}, window: "sevenDays" },
		)
		expect(bars.map((entry) => entry.kind)).toEqual(["none"])
		expect(selectorOptions(bars).map((group) => group.plan)).toEqual(["claude"])
	})
})
