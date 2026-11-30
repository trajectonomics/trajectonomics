// The horizon the projection-shaped reads end at: `--horizon`, or the main plan's household's life
// end when the caller asked for it with `--horizon-from household` (cli ADR-0090). The main plan is
// known after stage one, so its `scenario show` is read there, before stage two is planned.
import { type Read, type ScenarioShow, scenarioShow } from "../src/lib/contract"
import { horizonOf, type PlanParams, plainRead, type StageOneReads } from "../src/lib/snapshot"
import { runPlanned } from "./run-planned"
import type { RunContext } from "./run-traj"

/** One Scenario's `scenario show`, read before stage two and kept by it instead of read again. */
export type MainDocument = { name: string; read: Read<ScenarioShow> }

/** The parameters with the horizon the reads use, and stage two's main document when it was read. */
export type ResolvedHorizon = { params: PlanParams; document: MainDocument | null }

/** The main plan's name, or null when the ledger marks none. */
function mainOf(one: StageOneReads): string | null {
	if (!one.scenarios.ok) return null
	return one.scenarios.data.scenarios.find((plan) => plan.main === true)?.name ?? null
}

/**
 * Reads the main plan when the caller took the horizon from the household, and states the later of
 * `--horizon` and its holder's or partner's life end. Without the flag, or without a main plan or a
 * household, it states `--horizon`. A `scenario show` that fails falls back to `--horizon`: stage two
 * reads the plan again and its page shows the error, as it does without the flag.
 */
export async function withHorizon(
	context: RunContext,
	params: PlanParams,
	one: StageOneReads,
): Promise<ResolvedHorizon> {
	if (params.horizonFrom !== "household") return { params, document: null }
	const main = mainOf(one)
	if (main === null) return { params, document: null }
	const read = await runPlanned(
		context,
		plainRead(["scenario", "show", "--decimal", "--json", "--", main]),
		scenarioShow,
		[],
	)
	if (!read.ok) return { params, document: null }
	return {
		params: { ...params, horizon: horizonOf(params, read.data) },
		document: { name: main, read },
	}
}
