import { describe, expect, test } from "bun:test"
import { EVENT_KINDS } from "./events"
import { runSeed } from "./run"
import type { RunResult } from "./types"

const SEEDS = 200
const TICKS = 500
/** The target is 30 s (#1380). The test fails only at twice that, so a loaded CI runner does not flake it. */
const BUDGET_MS = 60_000

/** The totals of a batch of runs: each kind's events, and the counts the budget asks for. */
type Totals = {
	readonly events: Record<string, number>
	holds: number
	quarantines: number
	conflicts: number
	ties: number
	restores: number
	resigned: number
	evictions: number
	readonly appended: Record<string, number>
}

describe("the pull request budget", () => {
	test(`seeds 1..${SEEDS} × ${TICKS} ticks pass, cover every event kind, and finish in time`, () => {
		const started = performance.now()
		const totals: Totals = {
			events: {},
			holds: 0,
			quarantines: 0,
			conflicts: 0,
			ties: 0,
			restores: 0,
			resigned: 0,
			evictions: 0,
			appended: {},
		}
		const failing: string[] = []
		for (let seed = 1; seed <= SEEDS; seed++) {
			const result = runSeed(seed, TICKS)
			if (!result.ok) failing.push(`SEED=${seed} TICKS=${TICKS} FAIL ${kindsOf(result)}`)
			add(totals, result)
		}
		const seconds = (performance.now() - started) / 1000
		console.log(`budget: ${SEEDS} seeds × ${TICKS} ticks in ${seconds.toFixed(1)} s`)
		expect(failing.slice(0, 3)).toEqual([])
		const missing = EVENT_KINDS.filter((kind) => (totals.events[kind] ?? 0) < 20)
		expect(missing).toEqual([])
		expect(totals.events["clone"] ?? 0).toBeGreaterThanOrEqual(10)
		expect(
			[totals.holds, totals.quarantines, totals.conflicts, totals.ties].filter((n) => n < 20),
		).toEqual([])
		expect(totals.restores).toBeGreaterThanOrEqual(10)
		expect(totals.resigned).toBeGreaterThanOrEqual(20)
		expect(totals.evictions).toBeGreaterThanOrEqual(10)
		for (const op of ["add", "set-role", "rotate", "remove", "key-change"]) {
			expect(totals.appended[op] ?? 0).toBeGreaterThanOrEqual(10)
		}
		expect(seconds * 1000).toBeLessThan(BUDGET_MS)
	}, 300_000)
})

function kindsOf(result: RunResult): string {
	return result.failures.map((failure) => failure.kind).join(",")
}

function add(totals: Totals, result: RunResult): void {
	for (const [kind, count] of Object.entries(result.stats.events)) {
		totals.events[kind] = (totals.events[kind] ?? 0) + count
	}
	totals.holds += result.stats.holds
	totals.quarantines += result.stats.quarantines
	totals.conflicts += result.stats.conflicts
	totals.ties += result.stats.realTies
	totals.restores += result.stats.restores
	totals.resigned += result.stats.resigned
	totals.evictions += result.stats.evictions
	for (const [kind, count] of Object.entries(result.stats.appended)) {
		totals.appended[kind] = (totals.appended[kind] ?? 0) + count
	}
}
