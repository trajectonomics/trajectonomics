// The horizon the projection-shaped reads end at: `--horizon`, or the main plan's household's life
// end when the caller asked for it with `--horizon-from household` (cli ADR-0089). The main plan is
// known after stage one, so its `scenario show` is read there, before stage two is planned.
import { type ErrorBody, scenarioShow } from "../src/lib/contract"
import { horizonOf, type PlanParams, plainRead, type StageOneReads } from "../src/lib/snapshot"
import { runPlanned } from "./run-planned"
import type { RunContext } from "./run-traj"

/** The parameters with the horizon the reads use, or the read's failure that stops the run. */
export type ResolvedHorizon = { ok: true; params: PlanParams } | { ok: false; error: ErrorBody }

/** The main plan's name, or null when the ledger marks none. */
function mainOf(one: StageOneReads): string | null {
	if (!one.scenarios.ok) return null
	return one.scenarios.data.scenarios.find((plan) => plan.main === true)?.name ?? null
}

/**
 * Reads the main plan when the caller took the horizon from the household, and states the later of
 * `--horizon` and its holder's or partner's life end. Without the flag, or without a main plan or a
 * household, it states `--horizon`. A `scenario show` that fails stops the run: the caller asked for
 * the household, and a wrong horizon would be a wrong answer.
 */
export async function withHorizon(
	context: RunContext,
	params: PlanParams,
	one: StageOneReads,
): Promise<ResolvedHorizon> {
	if (params.horizonFrom !== "household") return { ok: true, params }
	const main = mainOf(one)
	if (main === null) return { ok: true, params }
	const read = await runPlanned(
		context,
		plainRead(["scenario", "show", "--decimal", "--json", "--", main]),
		scenarioShow,
		[],
	)
	if (!read.ok) return { ok: false, error: read.error }
	const horizon = horizonOf(params, read.data)
	return { ok: true, params: horizon === params.horizon ? params : { ...params, horizon } }
}
