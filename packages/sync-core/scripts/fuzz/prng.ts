import { sha256, utf8 } from "../../src/index"

/** A seeded random source: sfc32, so a mutant is reproducible from its seed text alone. */
export type Rng = {
	readonly next: () => number
	readonly int: (n: number) => number
	readonly chance: (p: number) => boolean
	readonly pick: <T>(items: readonly T[]) => T
	readonly weighted: <T>(items: readonly (readonly [T, number])[]) => T
	readonly byte: () => number
}

/** The generator for one mutant: sfc32 seeded from the first 16 bytes of SHA-256 over the seed text. */
export function rngFor(seedText: string): Rng {
	const digest = sha256(utf8(seedText))
	const view = new DataView(digest.buffer, digest.byteOffset, 16)
	let a = view.getUint32(0)
	let b = view.getUint32(4)
	let c = view.getUint32(8)
	let d = view.getUint32(12)
	const next = (): number => {
		let t = (a + b) | 0
		a = b ^ (b >>> 9)
		b = (c + (c << 3)) | 0
		c = (c << 21) | (c >>> 11)
		d = (d + 1) | 0
		t = (t + d) | 0
		c = (c + t) | 0
		return (t >>> 0) / 4294967296
	}
	for (let i = 0; i < 16; i++) next()
	const int = (n: number): number => Math.floor(next() * n)
	return {
		next,
		int,
		chance: (p) => next() < p,
		pick: (items) => items[int(items.length)] as (typeof items)[number],
		weighted: (items) => weightedPick(next, items),
		byte: () => int(256),
	}
}

function weightedPick<T>(next: () => number, items: readonly (readonly [T, number])[]): T {
	const total = items.reduce((sum, [, weight]) => sum + weight, 0)
	let roll = next() * total
	for (const [item, weight] of items) {
		roll -= weight
		if (roll < 0) return item
	}
	return items[items.length - 1]?.[0] as T
}

/** The seed text of one mutant: run seed, target, case name and index, each on its own line. */
export function mutantSeedText(
	seed: string,
	target: string,
	caseName: string,
	index: number,
): string {
	return [seed, target, caseName, String(index)].join("\n")
}
