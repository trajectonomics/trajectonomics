/**
 * A seeded PRNG (mulberry32): the same seed gives the same numbers in every run. It imports nothing,
 * so the simulator in `packages/sync-sim` can import it by path without compiling sync-core's source.
 */
export function seeded(seed: number): () => number {
	let state = seed >>> 0
	return () => {
		state = (state + 0x6d2b79f5) >>> 0
		let t = state
		t = Math.imul(t ^ (t >>> 15), t | 1)
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}
