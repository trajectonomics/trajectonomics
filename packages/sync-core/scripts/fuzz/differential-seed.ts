import { type Context, compareMutant } from "./differential-mutant"
import type { Seed } from "./seeds"
import { sitesOf } from "./sites"
import type { Target } from "./target"

/**
 * Every mutant of one seed within `budget`, or only the named index: the same mutants the fuzz builds from
 * the same seed text.
 */
export async function compareSeed(
	context: Context,
	target: Target,
	seed: Seed,
	budget: number,
	onlyIndex: number | undefined,
): Promise<void> {
	const sites = sitesOf(seed.input, target.spec)
	if (sites.length === 0) throw new Error(`${target.name}/${seed.name} has no mutable site`)
	const first = onlyIndex ?? 0
	const end = onlyIndex === undefined ? budget : onlyIndex + 1
	for (let index = first; index < end; index++) {
		if (context.totals.differences >= context.maxDifferences) return
		await compareMutant(context, { target, seed, sites, index, named: onlyIndex !== undefined })
	}
}
