import { describe, expect, test } from "bun:test"
import {
	canonicalize,
	compareClocks,
	formatClock,
	type JsonValue,
	mergeRecords,
	type RecordState,
} from "./index"

/** A seeded PRNG (mulberry32), so every run draws the same states. */
function seeded(seed: number): () => number {
	let state = seed >>> 0
	return () => {
		state = (state + 0x6d2b79f5) >>> 0
		let t = state
		t = Math.imul(t ^ (t >>> 15), t | 1)
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

const FIELDS = ["amount", "memo", "deleted", "legs", "openjot.source", "future.field"]
const DEVICES = ["0123456789abcdef", "fedcba9876543210", "aaaaaaaaaaaaaaaa"]

const pick = <T>(random: () => number, items: readonly T[]): T =>
	items[Math.floor(random() * items.length)] as T

/**
 * A random record. A field's value is a function of its name and clock, so two states can never
 * hold one clock with two values; the collision tests below cover that case.
 */
function randomState(random: () => number): RecordState {
	const fields: Record<string, [string, string]> = {}
	for (const name of FIELDS) {
		if (random() < 0.6) continue
		const clock = formatClock({
			ms: 1 + Math.floor(random() * 6),
			counter: Math.floor(random() * 3),
			device: pick(random, DEVICES),
		})
		fields[name] = [`${name}@${clock}`, clock]
	}
	return { type: "ledger.transaction", id: "t1", fields }
}

/**
 * A random record whose clocks collide: few milliseconds, counters and devices, so two states often
 * carry one clock with two different values (a cloned install, or a hostile writer).
 */
function collidingState(random: () => number): RecordState {
	const fields: Record<string, readonly [JsonValue, string]> = {}
	for (const name of FIELDS) {
		if (random() < 0.4) continue
		const clock = formatClock({
			ms: 1 + Math.floor(random() * 2),
			counter: Math.floor(random() * 2),
			device: pick(random, DEVICES),
		})
		const choice = Math.floor(random() * 3)
		fields[name] = [choice === 2 ? { n: choice } : `v${choice}`, clock]
	}
	return { type: "ledger.transaction", id: "t1", fields }
}

const CASES = 300

describe("the field merge is a join: commutative, associative and idempotent", () => {
	test("merging two states gives the same record in either order", () => {
		const random = seeded(1)
		for (let index = 0; index < CASES; index++) {
			const a = randomState(random)
			const b = randomState(random)
			expect(mergeRecords(a, b)).toEqual(mergeRecords(b, a))
		}
	})

	test("merging three states gives the same record in any grouping", () => {
		const random = seeded(2)
		for (let index = 0; index < CASES; index++) {
			const a = randomState(random)
			const b = randomState(random)
			const c = randomState(random)
			expect(mergeRecords(mergeRecords(a, b).state, c).state).toEqual(
				mergeRecords(a, mergeRecords(b, c).state).state,
			)
		}
	})

	test("merging a state with itself, or with a merge of it, changes nothing", () => {
		const random = seeded(3)
		for (let index = 0; index < CASES; index++) {
			const a = randomState(random)
			const b = randomState(random)
			expect(mergeRecords(a, a)).toEqual({ state: a, conflicts: [] })
			const once = mergeRecords(a, b).state
			expect(mergeRecords(once, a).state).toEqual(once)
		}
	})

	test("the merge keeps, for each field, the newer of the two clocks", () => {
		const random = seeded(4)
		for (let index = 0; index < CASES; index++) {
			const a = randomState(random)
			const b = randomState(random)
			const { state: merged } = mergeRecords(a, b)
			for (const name of Object.keys(merged.fields)) {
				const clocks = [a.fields[name]?.[1], b.fields[name]?.[1]].filter(
					(clock): clock is string => clock !== undefined,
				)
				const newest = clocks.reduce((best, clock) =>
					compareClocks(clock, best) > 0 ? clock : best,
				)
				expect(merged.fields[name]?.[1]).toBe(newest)
			}
		}
	})
})

/** The fields both states hold at one clock with two different values, sorted, as `conflicts` must list them. */
function clashesOf(a: RecordState, b: RecordState): string[] {
	return FIELDS.filter((name) => {
		const x = a.fields[name]
		const y = b.fields[name]
		return (
			x !== undefined &&
			y !== undefined &&
			x[1] === y[1] &&
			canonicalize(x[0]) !== canonicalize(y[0])
		)
	}).sort()
}

describe("equal clocks: the merge stays a join, and reports exactly the clashes", () => {
	test("either order gives the same record and the same conflicts", () => {
		const random = seeded(5)
		for (let index = 0; index < CASES; index++) {
			const a = collidingState(random)
			const b = collidingState(random)
			expect(mergeRecords(a, b)).toEqual(mergeRecords(b, a))
		}
	})

	test("merging in any grouping gives the same record, even when clocks collide", () => {
		const random = seeded(6)
		for (let index = 0; index < CASES; index++) {
			const a = collidingState(random)
			const b = collidingState(random)
			const c = collidingState(random)
			expect(mergeRecords(mergeRecords(a, b).state, c).state).toEqual(
				mergeRecords(a, mergeRecords(b, c).state).state,
			)
		}
	})

	test("merging a state with itself, or with a merge of it, changes nothing", () => {
		const random = seeded(7)
		for (let index = 0; index < CASES; index++) {
			const a = collidingState(random)
			const b = collidingState(random)
			expect(mergeRecords(a, a)).toEqual({ state: a, conflicts: [] })
			const once = mergeRecords(a, b).state
			expect(mergeRecords(once, a).state).toEqual(once)
			expect(mergeRecords(once, b).state).toEqual(once)
		}
	})

	test("conflicts name exactly the fields that clash, in either order", () => {
		const random = seeded(8)
		let clashing = 0
		for (let index = 0; index < CASES; index++) {
			const a = collidingState(random)
			const b = collidingState(random)
			const expected = clashesOf(a, b)
			clashing += expected.length
			expect(mergeRecords(a, b).conflicts).toEqual(expected)
			expect(mergeRecords(b, a).conflicts).toEqual(expected)
		}
		expect(clashing).toBeGreaterThan(0)
	})
})
