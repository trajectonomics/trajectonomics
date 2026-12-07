import type { Random } from "@trajectonomics/sync-core"
import { seeded } from "../../sync-core/scripts/seeded"

export { seeded }

/** A 32-bit hash of integers: the seed of a stream, or of one message's fate. */
export function mix(...parts: readonly number[]): number {
	let h = 0x811c9dc5
	for (const part of parts) {
		h = Math.imul(h ^ (part >>> 0), 0x01000193)
		h ^= h >>> 15
		h = Math.imul(h, 0x85ebca6b)
		h ^= h >>> 13
	}
	return h >>> 0
}

/** The stream for one concern of a run: `salt` names the concern, `seed` the run. */
export function stream(seed: number, salt: number): () => number {
	return seeded(mix(seed, salt))
}

/** A whole number from 0 to n - 1. */
export function int(rng: () => number, n: number): number {
	return Math.floor(rng() * n)
}

export function pick<T>(rng: () => number, items: readonly T[]): T {
	return items[int(rng, items.length)] as T
}

export function chance(rng: () => number, p: number): boolean {
	return rng() < p
}

export function bytesFrom(rng: () => number, length: number): Uint8Array {
	return Uint8Array.from({ length }, () => int(rng, 256))
}

/** A `Random` source over a stream, for the ciphers that take one. */
export function randomFrom(rng: () => number): Random {
	return (length) => bytesFrom(rng, length)
}
