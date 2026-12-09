import { describe, expect, test } from "bun:test"
import {
	ALL_MODELS,
	activeModelPreset,
	filterRowsByModels,
	knownModelSelection,
	knownModels,
	modelsFromSearch,
	modelsToSearch,
	resolvedModels,
} from "./model-selection"
import { selectionFromSearch, selectionToSearch } from "./plan-selection"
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

describe("modelsFromSearch", () => {
	test("reads comma-separated ids, each URI-decoded", () => {
		expect(modelsFromSearch("?models=claude-opus-5-5%2Ccursor-composer")).toEqual(
			new Set(["claude-opus-5-5", "cursor-composer"]),
		)
	})

	test("is null when the parameter is absent or empty, so the address asks for Default", () => {
		expect(modelsFromSearch("")).toBeNull()
		expect(modelsFromSearch("?asOf=2026-11-27")).toBeNull()
		expect(modelsFromSearch("?models=")).toBeNull()
	})

	test("reads all and none back as their own selections", () => {
		expect(modelsFromSearch("?models=all")).toBe(ALL_MODELS)
		expect(modelsFromSearch("?models=none")).toEqual(new Set())
	})
})

describe("modelsToSearch", () => {
	test("round-trips the selection and keeps another parameter", () => {
		const selection = new Set(["claude-opus-5-5", "cursor-composer"])
		const search = modelsToSearch("?asOf=2026-11-27", selection)
		expect(new URLSearchParams(search).get("asOf")).toBe("2026-11-27")
		expect(modelsFromSearch(search)).toEqual(selection)
	})

	test("writes all and none, and removes the parameter for Default", () => {
		expect(new URLSearchParams(modelsToSearch("", ALL_MODELS)).get("models")).toBe("all")
		expect(new URLSearchParams(modelsToSearch("", new Set())).get("models")).toBe("none")
		expect(modelsToSearch("?models=claude-opus-5-5", null)).toBe("")
		expect(modelsFromSearch(modelsToSearch("", ALL_MODELS))).toBe(ALL_MODELS)
	})

	test("round-trips plans and models together, keeping unrelated parameters", () => {
		const plans = new Set(["claude:Max", "cursor:Premium"])
		const models = new Set(["claude-opus-5-5", "cursor-composer"])
		const withPlans = selectionToSearch("?asOf=2026-11-27&period=sevenDays", plans)
		const search = modelsToSearch(withPlans, models)
		const params = new URLSearchParams(search)
		expect(params.get("asOf")).toBe("2026-11-27")
		expect(params.get("period")).toBe("sevenDays")
		expect(selectionFromSearch(search)).toEqual(plans)
		expect(modelsFromSearch(search)).toEqual(models)
	})
})

describe("known models", () => {
	const known = knownModels([row("a"), row("b", "cursor"), row("a", "cursor")])

	test("collects every plan-scoped key the rows name, efforts merged per plan", () => {
		expect(known).toEqual(new Set(["claude:a", "cursor:b", "cursor:a"]))
		expect(
			knownModels([
				row("gemini-4-neon-high", "antigravity"),
				row("gemini-4-neon-medium", "antigravity"),
				row("gemini-4-neon", "antigravity"),
			]),
		).toEqual(new Set(["antigravity:gemini-4-neon"]))
	})

	test("pools an older address's raw effort id to its model key", () => {
		expect(
			knownModelSelection(new Set(["gemini-4-neon-high"]), new Set(["antigravity:gemini-4-neon"])),
		).toEqual(new Set(["antigravity:gemini-4-neon"]))
	})

	test("expands a bare older id to every plan that names the model", () => {
		expect(knownModelSelection(new Set(["a"]), known)).toEqual(new Set(["claude:a", "cursor:a"]))
	})

	test("keeps a scoped id inside its own plan when that plan does not name the model", () => {
		const scoped = new Set(["claude:a", "claude:claude-opus-5-5", "cursor:a"])
		expect(
			knownModelSelection(new Set(["antigravity:claude-opus-5-5", "claude:a"]), scoped),
		).toEqual(new Set(["claude:a"]))
		expect(knownModelSelection(new Set(["antigravity:claude-opus-5-5"]), scoped)).toBeNull()
	})

	test("pools a scoped raw effort id inside its own plan only", () => {
		const scoped = new Set(["antigravity:gemini-4-neon", "claude:gemini-4-neon"])
		expect(knownModelSelection(new Set(["antigravity:gemini-4-neon-high"]), scoped)).toEqual(
			new Set(["antigravity:gemini-4-neon"]),
		)
	})

	test("drops unknown ids and falls back to Default when none is known", () => {
		expect(knownModelSelection(new Set(["claude:a", "gone"]), known)).toEqual(new Set(["claude:a"]))
		expect(knownModelSelection(new Set(["gone"]), known)).toBeNull()
	})

	test("keeps the Default, all and none selections as they are", () => {
		expect(knownModelSelection(null, known)).toBeNull()
		expect(knownModelSelection(ALL_MODELS, known)).toBe(ALL_MODELS)
		expect(knownModelSelection(new Set(), known)).toEqual(new Set())
	})
})

describe("resolvedModels", () => {
	const rows = [row("claude-opus-5-5", "claude", 10), row("claude-sonnet-5-5", "claude", 90)]

	test("resolves Default to the plan's headline models", () => {
		expect(resolvedModels(null, rows)).toEqual(new Set(["claude:claude-opus-5-5"]))
	})

	test("resolves all to every model and keeps an explicit selection", () => {
		expect(resolvedModels(ALL_MODELS, rows)).toBeNull()
		const chosen = new Set(["claude:claude-sonnet-5-5"])
		expect(resolvedModels(chosen, rows)).toBe(chosen)
	})
})

describe("activeModelPreset", () => {
	const rows = [row("claude-opus-5-5", "claude", 10), row("claude-sonnet-5-5", "claude", 90)]

	test("names Default, all, none and a concrete Default set", () => {
		expect(activeModelPreset(null, rows)).toBe("default")
		expect(activeModelPreset(ALL_MODELS, rows)).toBe("all")
		expect(activeModelPreset(new Set(), rows)).toBe("none")
		expect(activeModelPreset(new Set(["claude:claude-opus-5-5"]), rows)).toBe("default")
	})

	test("names all for every known model and nothing for a custom pick", () => {
		expect(
			activeModelPreset(new Set(["claude:claude-opus-5-5", "claude:claude-sonnet-5-5"]), rows),
		).toBe("all")
		expect(activeModelPreset(new Set(["claude:claude-sonnet-5-5"]), rows)).toBeNull()
	})
})

describe("filterRowsByModels", () => {
	const rows = [row("a"), row("b"), row("a", "cursor")]

	test("keeps every row for all models", () => {
		expect(filterRowsByModels(rows, null)).toEqual(rows)
	})

	test("keeps no row for none", () => {
		expect(filterRowsByModels(rows, new Set())).toEqual([])
	})

	test("keeps only the chosen scoped model's rows, from its plan only", () => {
		expect(filterRowsByModels(rows, new Set(["claude:a"]))).toEqual([row("a")])
		expect(filterRowsByModels(rows, new Set(["claude:a", "cursor:a"]))).toEqual([
			row("a"),
			row("a", "cursor"),
		])
	})

	test("keeps every effort variant of a chosen pooled model", () => {
		const effortRows = [
			row("gemini-4-neon-high"),
			row("gemini-4-neon-medium"),
			row("gemini-4-hydrogen"),
		]
		expect(filterRowsByModels(effortRows, new Set(["claude:gemini-4-neon"]))).toEqual([
			row("gemini-4-neon-high"),
			row("gemini-4-neon-medium"),
		])
	})
})
