// The parameters a reread, a what-if or a single read runs with: the requested ones, and the effective
// horizon the held Snapshot used (cli ADR-0090).
import type { Snapshot } from "../src/lib/contract"
import type { PlanParams } from "../src/lib/snapshot"

/** The parameters with the horizon the held Snapshot's reads used; the requested `--horizon` stays in `params`. */
export function effectiveParams(params: PlanParams, held: Snapshot | null): PlanParams {
	return held === null ? params : { ...params, horizon: held.params.horizon }
}
