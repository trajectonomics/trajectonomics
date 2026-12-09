import { describe, expect, test } from "bun:test"
import { runSeed } from "./run"

describe("a run with membership events", () => {
	test("seed 168 appends an add, a set-role and a rotate, and passes every check", () => {
		const result = runSeed(168, 500)
		expect(result.ok).toBe(true)
		expect(result.failures).toEqual([])
		expect(result.stats.appended["add"] ?? 0).toBeGreaterThanOrEqual(1)
		expect(result.stats.appended["set-role"] ?? 0).toBeGreaterThanOrEqual(1)
		expect(result.stats.appended["rotate"] ?? 0).toBeGreaterThanOrEqual(1)
		expect(result.stats.events["member"] ?? 0).toBeGreaterThanOrEqual(1)
	}, 120_000)
})
