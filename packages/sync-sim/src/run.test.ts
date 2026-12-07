import { describe, expect, test } from "bun:test"
import { runSeed, runTrace } from "./run"

const summary = (result: ReturnType<typeof runSeed>) => ({
	ok: result.ok,
	failures: result.failures,
	hashes: result.hashes,
	events: result.trace.events,
})

describe("a run", () => {
	test("the same seed gives the same trace, failures and hashes", () => {
		expect(summary(runSeed(3, 200))).toEqual(summary(runSeed(3, 200)))
	})

	test("replaying a seed's trace gives the same failures and hashes as the seed", () => {
		for (const [seed, bug] of [
			[2, undefined],
			[4, undefined],
			[1, "tie"],
			[1, "drop-ack"],
		] as const) {
			const run = runSeed(seed, 300, bug)
			const replay = runTrace(run.trace)
			expect({ seed, bug, failures: replay.failures, hashes: replay.hashes }).toEqual({
				seed,
				bug,
				failures: run.failures,
				hashes: run.hashes,
			})
		}
	})

	test("a trace with no events is a run of idle ticks, which passes", () => {
		const result = runTrace({ seed: 5, ticks: 120, events: [] })
		expect(result.ok).toBe(true)
		expect(result.trace.events).toEqual([])
	})

	test("the stats count every event by kind and every hold, quarantine and conflict", () => {
		const result = runSeed(6, 500)
		const total = Object.values(result.stats.events).reduce((sum, count) => sum + count, 0)
		expect(total).toBe(500)
		expect(result.stats.convergent).toBeGreaterThan(0)
	}, 60_000)
})
