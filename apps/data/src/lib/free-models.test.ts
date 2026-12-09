import { describe, expect, test } from "bun:test"
import { isFreeModel, withoutFreeModels } from "./free-models"
import type { UsageRow } from "./types"

function row(model: string): UsageRow {
	return {
		day: "2026-11-24",
		plan: "opencode-go",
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

describe("free models", () => {
	test("names a free route with or without its provider prefix", () => {
		expect(isFreeModel("hy4-flash-free")).toBe(true)
		expect(isFreeModel("opencode-go/hy4-flash-free")).toBe(true)
		expect(isFreeModel("deepseek-v4.1-flash")).toBe(false)
		expect(isFreeModel("gemini-4-neon-high")).toBe(false)
	})

	test("drops free-model rows and keeps the rest", () => {
		const rows = [row("hy4-flash-free"), row("deepseek-v4.1-flash")]
		expect(withoutFreeModels(rows).map((found) => found.model)).toEqual(["deepseek-v4.1-flash"])
	})
})
