import type { ScenarioDocument } from "../lib/contract"
import { withoutMilestone } from "../lib/view/milestones/document"
import { milestoneSaves } from "../lib/view/milestones/saves"
import { editSession } from "./edit.svelte.js"
import {
	type MilestoneSave,
	type MilestoneSaved,
	refusalOf,
	runHousehold,
	SAVED,
	writeHousehold,
	writePlan,
} from "./milestone-write"

export type { MilestoneSave, MilestoneSaved } from "./milestone-write"

/**
 * Saves a Milestone as the writes web ADR 0033 decides: the plan first, then the household with the Snapshot the plan write
 * returned. A refused household write puts the plan back as it was read, and the form says so when that fails too.
 */
export async function saveMilestone(input: MilestoneSave): Promise<MilestoneSaved> {
	const saves = milestoneSaves(
		{ doc: input.doc, household: input.household },
		input.milestone,
		input.anchors,
	)
	if (saves.document !== null) {
		const stopped = await writePlan(input, saves.document)
		if (stopped !== null) return stopped
	}
	if (saves.household === null) return SAVED
	if (saves.document === null) {
		const ran = await runHousehold(input, input.householdHash, saves.household)
		return ran ? SAVED : refusalOf()
	}
	return writeHousehold(input, saves.household)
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
