import { describe, expect, test } from "bun:test"
import { runSeed, runTrace } from "./run"
import type { RunResult } from "./types"

describe("a run with an owner restore", () => {
	// `stats.restores` counts only reports the checker matched, and a matched report's records join
	// the oracle: a run reporting restores has therefore proved both the match and the oracle entry.
	test("a seed whose restore completes passes every check, and its trace replays the same", () => {
		let found: RunResult | undefined
		for (let seed = 1; seed <= 30 && found === undefined; seed++) {
			const result = runSeed(seed, 500)
			if (result.stats.restores > 0) found = result
		}
		expect(found).toBeDefined()
		if (found === undefined) throw new Error("no seed in 1..30 completed a restore")
		expect(found.ok).toBe(true)
		expect(found.stats.restores).toBeGreaterThan(0)
		expect(found.trace.events.some((event) => event.kind === "restore")).toBe(true)
		const replay = runTrace(found.trace)
		expect(replay.ok).toBe(true)
		expect(replay.stats.restores).toBe(found.stats.restores)
	}, 180_000)
})
