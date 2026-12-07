import { canon } from "./canon"
import { classify } from "./classify"
import type { Config } from "./config"
import { changedPaths } from "./diff"
import { judge } from "./judge"
import { mutate } from "./mutate"
import { mutantSeedText, rngFor } from "./prng"
import { printMutant, reportFailure } from "./report"
import { runOne } from "./run"
import { type Seed, seedsOf } from "./seeds"
import { sitesOf } from "./sites"
import type { Inputs, Target } from "./target"
import type { Vectors } from "./vectors"

const MAX_FAILURES = 20
const BASE_BUDGET = 1000

export type TargetResult = {
	readonly name: string
	readonly seeds: number
	readonly mutants: number
	readonly failures: number
	readonly ms: number
}

/** Mutants per seed. A costly target shares its budget over its seeds; an Argon2 target is not scaled. */
export function budgetOf(target: Target, seeds: number, config: Config): number {
	if (target.argon2 === true) return BASE_BUDGET
	if (target.costly === true) return Math.ceil((BASE_BUDGET * config.scale) / seeds)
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
	if (seeds.length === 0) throw new Error(`${target.name}: no seed is accepted`)
	const budget = budgetOf(target, seeds.length, config)
	const counts = { mutants: 0, failures: 0 }
	for (const seed of seeds) {
		if (counts.failures >= MAX_FAILURES) break
		await fuzzSeed(target, seed, budget, config, only?.index, counts)
	}
	return {
		name: target.name,
		seeds: seeds.length,
		mutants: counts.mutants,
		failures: counts.failures,
		ms: performance.now() - started,
	}
}

async function fuzzSeed(
	target: Target,
	seed: Seed,
	budget: number,
	config: Config,
	onlyIndex: number | undefined,
	counts: { mutants: number; failures: number },
): Promise<void> {
	const sites = sitesOf(seed.input, target.spec)
	if (sites.length === 0) throw new Error(`${target.name}/${seed.name} has no mutable site`)
	const original = canon(seed.answer)
	const first = onlyIndex ?? 0
	const end = onlyIndex === undefined ? budget : onlyIndex + 1
	for (let index = first; index < end; index++) {
		if (counts.failures >= MAX_FAILURES) return
		const rng = rngFor(mutantSeedText(config.seed, target.name, seed.name, index))
		const mutant = mutate(seed.input, sites, rng)
		const verdict = classify(changedPaths(seed.input, mutant.input, target.spec), target.spec)
		const run = await runOne(target, mutant.input as Inputs)
		counts.mutants++
		const failure = judge(target, verdict, original, run, mutant.input as Inputs, config.callMs)
		const site = { target, seed, index, config, mutant, verdict }
		if (onlyIndex !== undefined) printMutant({ ...site, run })
		if (failure !== undefined) {
			counts.failures++
			reportFailure({ ...site, failure })
		}
	}
}
