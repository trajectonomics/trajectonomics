import type { Config } from "./config"
import type { Context, Totals } from "./differential-mutant"
import type { Oracle } from "./differential-oracle"
import { compareSeed } from "./differential-seed"
import { budgetOf } from "./runner"
import { seedsOf } from "./seeds"
import type { Target } from "./target"
import { TARGETS } from "./targets"
import type { Vectors } from "./vectors"

/** Differences after which a run stops: the first ones are the ones a reader needs, as the fuzz's are. */
export const MAX_DIFFERENCES = 20

export type Summary = {
	readonly targets: number
	readonly seeds: number
	readonly mutants: number
	readonly skipped: number
	readonly differences: number
	/** Mutants per target the oracle answers `unmirrored` for: not compared, and reported by the driver. */
	readonly unmirrored: ReadonlyMap<string, number>
	readonly ms: number
}

export type RunInput = {
	readonly config: Config
	readonly vectors: Vectors
	readonly oracle: Oracle
	readonly bin: string
	readonly maxDifferences?: number
}

/** Whether a target runs under this configuration: it is the one named, and an Argon2 target needs its flag. */
function runnable(target: Target, config: Config): boolean {
	const selected = config.only === undefined || config.only.target === target.name
	return selected && (target.argon2 !== true || config.argon2)
}

/**
 * Compares the TypeScript and Rust answers of every mutant of every seed of every runnable target, within
 * each seed's budget (the fuzz's `budgetOf`). A named mutant runs whatever the budget.
 */
export async function runDifferential(input: RunInput): Promise<Summary> {
	const started = performance.now()
	const totals: Totals = {
		targets: 0,
		seeds: 0,
		mutants: 0,
		skipped: 0,
		differences: 0,
		unmirrored: new Map(),
	}
	const context: Context = {
		config: input.config,
		oracle: input.oracle,
		bin: input.bin,
		maxDifferences: input.maxDifferences ?? MAX_DIFFERENCES,
		totals,
	}
	const { config } = input
	if (config.only !== undefined && !TARGETS.some((target) => runnable(target, config))) {
		throw new Error(
			`SYNC_FUZZ_ONLY="${config.only.target}" selects no runnable target (an Argon2 target needs SYNC_FUZZ_ARGON2=1)`,
		)
	}
	for (const target of TARGETS) {
		if (!runnable(target, config) || totals.differences >= context.maxDifferences) continue
		await compareTarget(context, input.vectors, target)
	}
	return { ...totals, ms: performance.now() - started }
}

async function compareTarget(context: Context, vectors: Vectors, target: Target): Promise<void> {
	const { config, totals } = context
	const only = config.only?.target === target.name ? config.only : undefined
	const seeds = await seedsOf(target, vectors, only?.caseName)
	if (seeds.length === 0) {
		const named = only?.caseName === undefined ? "" : ` named "${only.caseName}"`
		throw new Error(`${target.name}: no accepted case${named} to fuzz`)
	}
	totals.targets++
	totals.seeds += seeds.length
	for (const seed of seeds) {
		if (totals.differences >= context.maxDifferences) return
		const budget = budgetOf(target, seeds.length, config, JSON.stringify(seed.input).length)
		await compareSeed(context, target, seed, budget, only?.index)
	}
}
