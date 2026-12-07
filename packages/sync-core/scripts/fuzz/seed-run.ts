import { canon } from "./canon"
import { classify } from "./classify"
import type { Config } from "./config"
import { changedPaths } from "./diff"
import { judge } from "./judge"
import { mutate } from "./mutate"
import { mutantSeedText, rngFor } from "./prng"
import { printMutant, reportFailure } from "./report"
import { runOne } from "./run"
import type { Seed } from "./seeds"
import { sitesOf } from "./sites"
import type { Inputs, Target } from "./target"

/** Failures after which a run stops fuzzing: the first ones are the ones a reader needs. */
export const MAX_FAILURES = 20

export async function fuzzSeed(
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
