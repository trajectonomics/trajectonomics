import { describe, expect, test } from "bun:test"
import {
	ALL,
	activePreset,
	isSelected,
	knownSelection,
	planVisible,
	selectionFromSearch,
	selectionToSearch,
} from "./plan-selection"
import type { SelectorGroup } from "./selector-options"

/** The week's groups know one tier; a five-hour tier is absent from them. */
const groups: SelectorGroup[] = [
	{
		plan: "claude",
		planName: "Claude",
		options: [{ key: "claude:Max", tier: "Max", scaled: false }],
	},
]

describe("showing every tier", () => {
	test("round-trips as its own address value", () => {
		const search = selectionToSearch("?asOf=2026-11-27&plans=claude", ALL)
		expect(new URLSearchParams(search).get("plans")).toBe("all")
		expect(new URLSearchParams(search).get("asOf")).toBe("2026-11-27")
		expect(selectionFromSearch(search)).toBe(ALL)
		expect(selectionFromSearch("?plans=all")).toBe(ALL)
	})

	test("selects a tier the week's selector never listed", () => {
		expect(isSelected(ALL, "five-hours-only:Growth")).toBe(true)
		expect(planVisible(ALL, "five-hours-only")).toBe(true)
	})

	test("survives narrowing to the known selector groups", () => {
		expect(knownSelection(ALL, groups)).toBe(ALL)
	})

	test("names the all preset", () => {
		expect(activePreset(ALL, groups)).toBe("all")
	})
})
