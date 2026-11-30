import { describe, expect, test } from "bun:test"
import {
	filterRowsByModels,
	knownModelSelection,
	knownModels,
	modelsFromSearch,
	modelsToSearch,
	modelVisible,
} from "./model-selection"
import { selectionFromSearch, selectionToSearch } from "./plan-selection"
import type { UsageRow } from "./types"

function row(model: string, plan = "claude"): UsageRow {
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

describe("modelsFromSearch", () => {
	test("reads comma-separated ids, each URI-decoded", () => {
		expect(modelsFromSearch("?models=claude-opus-5-5%2Ccursor-composer")).toEqual(
			new Set(["claude-opus-5-5", "cursor-composer"]),
		)
	})

	test("is null when the parameter is absent or empty", () => {
		expect(modelsFromSearch("")).toBeNull()
		expect(modelsFromSearch("?asOf=2026-11-27")).toBeNull()
		expect(modelsFromSearch("?models=")).toBeNull()
	})

	test("reads none back as the explicit empty selection", () => {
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

	test("writes none and removes the parameter for all models", () => {
		expect(new URLSearchParams(modelsToSearch("", new Set())).get("models")).toBe("none")
		expect(modelsToSearch("?models=claude-opus-5-5", null)).toBe("")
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

	test("collects every model id the rows name", () => {
		expect(known).toEqual(new Set(["a", "b"]))
	})

	test("drops unknown ids and falls back to all when none is known", () => {
		expect(knownModelSelection(new Set(["a", "gone"]), known)).toEqual(new Set(["a"]))
		expect(knownModelSelection(new Set(["gone"]), known)).toBeNull()
	})

	test("keeps all and none as they are", () => {
		expect(knownModelSelection(null, known)).toBeNull()
		expect(knownModelSelection(new Set(), known)).toEqual(new Set())
	})
})

describe("modelVisible", () => {
	const own = { model: "a", mix: [{ model: "a", share: 1 }] }
	const mixed = {
		model: null,
		mix: [
			{ model: "a", share: 0.6 },
			{ model: "b", share: 0.4 },
		],
	}
	const withoutMix = { model: null, mix: [] }

	test("shows every bar when all models are selected", () => {
		expect(modelVisible(null, own)).toBe(true)
		expect(modelVisible(null, mixed)).toBe(true)
		expect(modelVisible(null, withoutMix)).toBe(true)
	})

	test("shows a model bar only when its model is selected", () => {
		expect(modelVisible(new Set(["a"]), own)).toBe(true)
		expect(modelVisible(new Set(["b"]), own)).toBe(false)
		expect(modelVisible(new Set(), own)).toBe(false)
	})

	test("shows a mixed bar when any model behind it is selected", () => {
		expect(modelVisible(new Set(["b"]), mixed)).toBe(true)
		expect(modelVisible(new Set(["gone"]), mixed)).toBe(false)
		expect(modelVisible(new Set(), mixed)).toBe(false)
	})

	test("matches a pooled model bar through its effort variants", () => {
		const neon = { model: "gemini-4-neon", mix: [{ model: "gemini-4-neon", share: 1 }] }
		expect(modelVisible(new Set(["gemini-4-neon-medium"]), neon)).toBe(true)
		expect(modelVisible(new Set(["gemini-4-hydrogen-high"]), neon)).toBe(false)
	})

	test("keeps a mixed bar whose mix is empty even for none", () => {
		expect(modelVisible(new Set(), withoutMix)).toBe(true)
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

	test("keeps only the chosen model's rows, from every plan", () => {
		expect(filterRowsByModels(rows, new Set(["a"]))).toEqual([row("a"), row("a", "cursor")])
	})
})
