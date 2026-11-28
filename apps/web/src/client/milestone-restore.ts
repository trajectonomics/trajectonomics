// The household half of a put-back (web ADR 0035): after a refused household write puts the plan back, the household as it
// was read goes back too when the plan write made `traj` drop anchors.

import type { HouseholdDocument, ScenarioShow } from "../lib/contract"
import { sameJson } from "../lib/view/milestones/saves"
import { editSession } from "./edit.svelte.js"
import { agesNotRestored, agesNotSet, type MilestoneSaved, shownPlan } from "./milestone-saved"
import type { MilestoneSave } from "./milestone-write"

/** Whether the Snapshot the plan write returned states fewer anchors than the household read, so the apply dropped some. */
function droppedAnchors(after: ScenarioShow, read: HouseholdDocument | null): boolean {
	const now = after.scenario.household?.anchors.length ?? 0
	return read !== null && now < read.anchors.length
}

/**
 * After a put-back, the household as it was read, when the plan write made `traj` drop anchors (web ADR 0035). Null when
 * nothing more is needed; the sentence for the whole form when it could not be put back. The household hash moves with
 * another writer's change too, so it is put back only over the household this save left: a change made in between is never
 * written over (cli ADR 0055).
 */
export async function restoreHousehold(
	input: MilestoneSave,
	after: ScenarioShow,
): Promise<MilestoneSaved | null> {
	if (!droppedAnchors(after, input.household)) return null
	const back = shownPlan(input.name)
	if (back === null || input.household === null) return agesNotSet()
	if (!sameJson(back.scenario.household, after.scenario.household)) {
		editSession.stale = true
		return agesNotRestored()
	}
	const restored = await editSession.run(
		{
			kind: "set-household",
			name: input.name,
			householdHash: back.scenario.householdHash,
			household: input.household,
		},
		"milestone",
	)
	return restored ? null : agesNotSet()
}
