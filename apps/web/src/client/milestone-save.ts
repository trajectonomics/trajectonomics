import type {
	HouseholdAnchor,
	HouseholdDocument,
	ScenarioDocument,
	ScenarioShow,
} from "../lib/contract"
import { withoutMilestone } from "../lib/view/milestones/document"
import { householdToSend, milestoneSaves } from "../lib/view/milestones/saves"
import { editSession } from "./edit.svelte.js"
import { agesNotSet, type MilestoneSaved, refusalOf, SAVED, shownPlan } from "./milestone-saved"
import { type MilestoneSave, runHousehold, writeHousehold, writePlan } from "./milestone-write"

export type { MilestoneSaved } from "./milestone-saved"
export type { MilestoneSave } from "./milestone-write"

/** The household write of a save: the base the plan write returned, or null when every anchor is already stored. */
async function sendHousehold(
	input: MilestoneSave,
	anchors: readonly HouseholdAnchor[],
	after: ScenarioShow | null,
): Promise<MilestoneSaved> {
	const base: HouseholdDocument | null = after?.scenario.household ?? input.household
	const household = householdToSend(base, anchors)
	if (household === null) return { ...SAVED, sent: null }
	if (after === null) {
		const ran = await runHousehold(input, input.householdHash, household)
		return ran ? { ...SAVED, sent: household } : refusalOf(household)
	}
	return writeHousehold(input, after, household)
}

/**
 * Saves a Milestone as the writes web ADR 0035 decides: the plan first, then the household built from the household the new
 * Snapshot states. A refused household write puts the plan back as it was read, and the form says so when that fails too.
 */
export async function saveMilestone(input: MilestoneSave): Promise<MilestoneSaved> {
	const saves = milestoneSaves(
		{ doc: input.doc, household: input.household },
		input.milestone,
		input.anchors,
	)
	if (saves.document === null) return sendHousehold(input, input.anchors, null)
	const stopped = await writePlan(input, saves.document)
	if (stopped !== null) return stopped
	// A plan write whose Snapshot could not be read states no household, so an age has nothing to name.
	const after = editSession.savedUnread ? null : shownPlan(input.name)
	if (after === null && householdToSend(input.household, input.anchors) !== null)
		return agesNotSet()
	return sendHousehold(input, input.anchors, after)
}

/** Deletes a Milestone as one `apply-plan` of the document without it. Nothing is sent when the page's list missed a reference. */
export function deleteMilestone(input: {
	name: string
	contentHash: string
	doc: ScenarioDocument
	id: string
	/** The inline action's source, so only its own card says what a refusal answered (`actionSource`). */
	source: string
}): Promise<boolean> {
	return editSession.run(
		{
			kind: "apply-plan",
			name: input.name,
			contentHash: input.contentHash,
			document: withoutMilestone(input.doc, input.id),
		},
		input.source,
	)
}
