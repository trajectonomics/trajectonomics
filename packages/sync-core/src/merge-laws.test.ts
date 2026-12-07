import { describe, expect, test } from "bun:test"
import { compareClocks, formatClock, mergeRecords, type RecordState } from "./index"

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

/**
 * A random record. A field's value is a function of its name and clock, so two states can never
 * hold one clock with two values, which is the one thing a merge refuses.
 */
function randomState(random: () => number): RecordState {
	const fields: Record<string, [string, string]> = {}
	for (const name of FIELDS) {
		if (random() < 0.6) continue
		const clock = formatClock({
			ms: 1 + Math.floor(random() * 6),
			counter: Math.floor(random() * 3),
			device: DEVICES[Math.floor(random() * DEVICES.length)] ?? DEVICES[0] ?? "",
		})
		fields[name] = [`${name}@${clock}`, clock]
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
			expect(mergeRecords(mergeRecords(a, b), c)).toEqual(mergeRecords(a, mergeRecords(b, c)))
		}
	})

	test("merging a state with itself, or with a merge of it, changes nothing", () => {
		const random = seeded(3)
		for (let index = 0; index < CASES; index++) {
			const a = randomState(random)
			const b = randomState(random)
			expect(mergeRecords(a, a)).toEqual(a)
			const once = mergeRecords(a, b)
			expect(mergeRecords(once, a)).toEqual(once)
		}
	})

	test("the merge keeps, for each field, the newer of the two clocks", () => {
		const random = seeded(4)
		for (let index = 0; index < CASES; index++) {
			const a = randomState(random)
			const b = randomState(random)
			const merged = mergeRecords(a, b)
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
