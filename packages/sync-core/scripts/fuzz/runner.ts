import type { Config } from "./config"
import { fuzzSeed, MAX_FAILURES } from "./seed-run"
import { type Seed, seedsOf } from "./seeds"
import type { Target } from "./target"
import type { Vectors } from "./vectors"

const BASE_BUDGET = 1000
/** A seed larger than this (its expanded input as JSON text) is heavy: one call takes ~250 ms. */
const HEAVY_INPUT_CHARS = 256 * 1024
const HEAVY_BUDGET = 20

export type TargetResult = {
	readonly name: string
	readonly seeds: number
	readonly mutants: number
	readonly failures: number
	readonly ms: number
}

/**
 * Mutants per seed. A costly target shares its budget over its seeds; an Argon2 target is not
 * scaled; a heavy seed (the 4 MiB push) gets 20 per scale step, so `check` stays near a minute.
 */
export function budgetOf(target: Target, seeds: number, config: Config, inputChars = 0): number {
	if (target.argon2 === true) return BASE_BUDGET
	if (target.costly === true) return Math.ceil((BASE_BUDGET * config.scale) / seeds)
	if (inputChars > HEAVY_INPUT_CHARS) return HEAVY_BUDGET * config.scale
	return BASE_BUDGET * config.scale
}

export async function runTarget(
	target: Target,
	vectors: Vectors,
	config: Config,
): Promise<TargetResult> {
	const started = performance.now()
	const only = config.only?.target === target.name ? config.only : undefined
	const seeds = await seedsOf(target, vectors, only?.caseName)
	if (seeds.length === 0) {
		const named = only?.caseName === undefined ? "" : ` named "${only.caseName}"`
		throw new Error(`${target.name}: no accepted case${named} to fuzz`)
	}
	const counts = { mutants: 0, failures: 0 }
	const fuzzed = await fuzzSeeds(target, seeds, config, only?.index, counts)
	if (only?.index !== undefined && fuzzed === 0) {
		throw new Error(
			`${target.name}: mutant ${only.index} is past every budget, so it selects nothing`,
		)
	}
	return {
		name: target.name,
		seeds: seeds.length,
		mutants: counts.mutants,
		failures: counts.failures,
		ms: performance.now() - started,
	}
}

/** Fuzzes each seed within its budget and returns how many it fuzzed; a named mutant past a budget is skipped. */
async function fuzzSeeds(
	target: Target,
	seeds: readonly Seed[],
	config: Config,
	onlyIndex: number | undefined,
	counts: { mutants: number; failures: number },
): Promise<number> {
	let fuzzed = 0
	for (const seed of seeds) {
		if (counts.failures >= MAX_FAILURES) break
		const budget = budgetOf(target, seeds.length, config, JSON.stringify(seed.input).length)
		if (onlyIndex !== undefined && onlyIndex >= budget) continue
		fuzzed++
		await fuzzSeed(target, seed, budget, config, onlyIndex, counts)
	}
	return fuzzed
}
