import { canon } from "./canon"
import type { Config } from "./config"
import { isJsonValue, rustAnswerOf, tsAnswerOf, unmirroredOf } from "./differential-answers"
import type { Oracle } from "./differential-oracle"
import { printNamedMutant, reportDifference } from "./differential-report"
import { adapterOf } from "./differential-requests"
import { mutate } from "./mutate"
import { mutantSeedText, rngFor } from "./prng"
import { runOne } from "./run"
import type { Seed } from "./seeds"
import type { Site } from "./site-types"
import type { Inputs, Target } from "./target"

export type Totals = {
	targets: number
	seeds: number
	mutants: number
	skipped: number
	differences: number
	/** Differences per target, counted in full: the run goes on through every target. */
	differencesByTarget: Map<string, number>
	/** Mutants the oracle does not mirror yet, counted per target: they are not compared. */
	unmirrored: Map<string, number>
}

/** The differences printed for one target: the first ones are the ones a reader needs. */
export const MAX_DIFFERENCES_PER_TARGET = 5

/** What every mutant of a run needs: the configuration, the oracle and the totals so far. */
export type Context = {
	readonly config: Config
	readonly oracle: Oracle
	readonly bin: string
	readonly totals: Totals
}

/** One mutant of one seed: the seed's target, its mutable sites and the index that names the mutant. */
type MutantAt = {
	readonly target: Target
	readonly seed: Seed
	readonly sites: readonly Site[]
	readonly index: number
	/** Whether the run names this mutant: a named mutant is printed in full, whatever the budget. */
	readonly named: boolean
}

/** Compares the TypeScript and Rust answers of one mutant, and counts it in the totals. */
export async function compareMutant(context: Context, site: MutantAt): Promise<void> {
	const { config, oracle, bin, totals } = context
	const { target, seed, index } = site
	const mutant = mutate(
		seed.input,
		site.sites,
		rngFor(mutantSeedText(config.seed, target.name, seed.name, index)),
	)
	if (!isJsonValue(mutant.input)) {
		totals.skipped++
		return
	}
	// Both sides read one text. The TypeScript answer is computed on what `JSON.parse` reads back from it,
	// which drops `undefined`, reads `-0` as `0` and turns a non-finite number into `null`.
	const text = JSON.stringify({ op: target.op, inputs: mutant.input })
	const inputs = (JSON.parse(text) as { inputs: Inputs }).inputs
	const adapter = adapterOf(target)
	if (adapter.sends !== undefined && !adapter.sends(inputs)) {
		totals.skipped++
		return
	}
	totals.mutants++
	const ts = canon(tsAnswerOf(await runOne(target, inputs)))
	const request = adapter.request(text, inputs)
	const reply = await oracle.ask(request)
	const unmirrored = unmirroredOf(reply)
	if (unmirrored !== undefined) {
		totals.unmirrored.set(target.name, (totals.unmirrored.get(target.name) ?? 0) + 1)
		return
	}
	const rust = rustAnswerOf(reply)
	if (site.named) printNamedMutant({ ops: mutant.ops, request, ts, rust })
	if (rust === ts) return
	totals.differences++
	const count = (totals.differencesByTarget.get(target.name) ?? 0) + 1
	totals.differencesByTarget.set(target.name, count)
	if (count > MAX_DIFFERENCES_PER_TARGET) return
	reportDifference(
		{
			target: target.name,
			caseName: seed.name,
			index,
			seed: config.seed,
			argon2: target.argon2 === true,
			bin,
			ops: mutant.ops,
			ts,
			rust,
		},
		config.report,
	)
}
