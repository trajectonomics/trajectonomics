import { describe, expect, test } from "bun:test"
import { EVENT_KINDS, MEMBER_OPS } from "./events"
import { runSeed } from "./run"
import type { RunResult } from "./types"

const SEEDS = 200
const TICKS = 500
/** The target is 30 s on an idle machine (AGENTS.md); the test fails only above 60 s, since a loaded CI runner is slower. */
const LIMIT_MS = 60_000

/** The totals of a batch of runs: each kind's events, and the counts the budget asks for. */
type Totals = {
	readonly events: Record<string, number>
	readonly tally: Record<string, number>
	holds: number
	quarantines: number
	conflicts: number
	ties: number
	resigned: number
}

describe("the pull request budget", () => {
	test(`seeds 1..${SEEDS} × ${TICKS} ticks pass, cover every event kind, and finish in time`, () => {
		const started = performance.now()
		const totals: Totals = {
			events: {},
			tally: {},
			holds: 0,
			quarantines: 0,
			conflicts: 0,
			ties: 0,
			resigned: 0,
		}
		const failing: string[] = []
		for (let seed = 1; seed <= SEEDS; seed++) {
			const result = runSeed(seed, TICKS)
			if (!result.ok) failing.push(`SEED=${seed} TICKS=${TICKS} FAIL ${kindsOf(result)}`)
			add(totals, result)
		}
		const milliseconds = performance.now() - started
		console.log(`budget: ${SEEDS} seeds × ${TICKS} ticks in ${(milliseconds / 1000).toFixed(1)} s`)
		expect(failing.slice(0, 3)).toEqual([])
		const missing = EVENT_KINDS.filter((kind) => (totals.events[kind] ?? 0) < 20)
		expect(missing).toEqual([])
		expect(totals.events["clone"] ?? 0).toBeGreaterThanOrEqual(10)
		expect(
			[totals.holds, totals.quarantines, totals.conflicts, totals.ties].filter((n) => n < 20),
		).toEqual([])
		expect(membershipShortfall(totals)).toEqual([])
		expect(totals.tally["restore"] ?? 0).toBeGreaterThanOrEqual(10)
		expect(totals.resigned).toBeGreaterThanOrEqual(20)
		expect(totals.tally["cause:true"] ?? 0).toBeGreaterThanOrEqual(20)
		expect(totals.tally["cause:false"] ?? 0).toBeGreaterThanOrEqual(20)
		expect(milliseconds).toBeLessThan(LIMIT_MS)
	}, 300_000)
})

/** The membership ops the relay accepted, each of which must occur at least ten times across the budget. */
function membershipShortfall(totals: Totals): string[] {
	return MEMBER_OPS.filter((op) => (totals.tally[`member:${op}`] ?? 0) < 10).map(
		(op) => `member:${op}`,
	)
}

function kindsOf(result: RunResult): string {
	return result.failures.map((failure) => failure.kind).join(",")
}

function add(totals: Totals, result: RunResult): void {
	for (const [kind, count] of Object.entries(result.stats.events)) {
		totals.events[kind] = (totals.events[kind] ?? 0) + count
	}
	for (const [name, count] of Object.entries(result.stats.tally)) {
		totals.tally[name] = (totals.tally[name] ?? 0) + count
	}
	totals.holds += result.stats.holds
	totals.quarantines += result.stats.quarantines
	totals.conflicts += result.stats.conflicts
	totals.ties += result.stats.realTies
	totals.resigned += result.stats.resigned
}
