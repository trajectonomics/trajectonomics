import { describe, expect, test } from "bun:test"
import { runSeed } from "./run"

describe("a run with membership events", () => {
	test("seed 36 appends an add, a set-role, a remove and a key-change, re-signs, and passes every check", () => {
		const result = runSeed(36, 500)
		expect(result.ok).toBe(true)
		expect(result.failures).toEqual([])
		expect(result.stats.appended["add"] ?? 0).toBeGreaterThanOrEqual(1)
		expect(result.stats.appended["set-role"] ?? 0).toBeGreaterThanOrEqual(1)
		expect(result.stats.appended["remove"] ?? 0).toBeGreaterThanOrEqual(1)
		expect(result.stats.appended["key-change"] ?? 0).toBeGreaterThanOrEqual(1)
		expect(result.stats.resigned).toBeGreaterThanOrEqual(1)
		expect(result.stats.events["member"] ?? 0).toBeGreaterThanOrEqual(1)
	}, 120_000)
})
