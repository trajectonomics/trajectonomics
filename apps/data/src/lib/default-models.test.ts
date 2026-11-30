import { describe, expect, test } from "bun:test"
import { defaultModels } from "./default-models"
import type { UsageRow } from "./types"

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

describe("defaultModels", () => {
	test("selects each plan's headline model and pools its effort variants", () => {
		const selected = defaultModels([
			row("antigravity", "gemini-4-neon-high", 300),
			row("antigravity", "gemini-4-neon-medium", 100),
			row("antigravity", "gemini-4-hydrogen", 900),
			row("claude", "claude-opus-5-5", 400),
			row("claude", "claude-sonnet-5-5", 900),
			row("claude", "claude-haiku-5-5", 50),
		])
		expect(selected).toEqual(
			new Set(["gemini-4-neon-high", "gemini-4-neon-medium", "claude-opus-5-5"]),
		)
	})

	test("adds nothing for a headline model the rows never name", () => {
		expect(defaultModels([row("cursor", "composer-2", 700)])).toEqual(new Set())
	})

	test("gives a plan missing from the headline list its largest model", () => {
		const selected = defaultModels([
			row("mistral", "mistral-small", 120),
			row("mistral", "mistral-large", 500),
		])
		expect(selected).toEqual(new Set(["mistral-large"]))
	})

	test("pools a plan's effort variants before picking its largest model", () => {
		const selected = defaultModels([
			row("mistral", "claude-opus-5-5-high", 40),
			row("mistral", "claude-opus-5-5-medium", 40),
			row("mistral", "claude-sonnet-5-5", 50),
		])
		expect(selected).toEqual(new Set(["claude-opus-5-5-high", "claude-opus-5-5-medium"]))
	})

	test("keeps the pick deterministic on a token tie", () => {
		const selected = defaultModels([
			row("mistral", "mistral-small", 100),
			row("mistral", "mistral-large", 100),
		])
		expect(selected).toEqual(new Set(["mistral-large"]))
	})

	test("is empty without rows", () => {
		expect(defaultModels([])).toEqual(new Set())
	})
})
