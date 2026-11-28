import type {
	ErrorBody,
	HouseholdAnchor,
	HouseholdDocument,
	ScenarioDocument,
	ScenarioMilestone,
	ScenarioShow,
} from "../lib/contract"
import { editSession } from "./edit.svelte.js"
import { currentSnapshot } from "./snapshot.svelte.js"

/** What a Milestone form hands to its save: the plan it read, the Milestone, and the anchors its age conditions state. */
export interface MilestoneSave {
	readonly name: string
	readonly contentHash: string
	readonly householdHash: ScenarioShow["scenario"]["householdHash"]
	readonly asOf: string
	readonly doc: ScenarioDocument
	readonly household: HouseholdDocument | null
	readonly milestone: ScenarioMilestone
	readonly anchors: readonly HouseholdAnchor[]
}

/** What the form shows after a save: whether it is done, and the refusal in its own words when it is not. */
export interface MilestoneSaved {
	readonly done: boolean
	readonly failure: ErrorBody | null
	readonly message: string | null
	/** A sentence for the whole form, when a put-back of the plan is what the save could not finish. */
	readonly general?: string
}

export const SAVED: MilestoneSaved = { done: true, failure: null, message: null }

/** The refusal the last Edit stated, in the form's shape. */
export function refusalOf(): MilestoneSaved {
	return { done: false, failure: editSession.failure, message: editSession.error }
}

/** The plan the Snapshot now holds, or null when the read that answers the write did not hold one. */
export function shownPlan(name: string): ScenarioShow | null {
	const state = currentSnapshot()
	if (state.status !== "ready") return null
	const read = state.snapshot.reads.documents[name]
	return read?.ok === true ? read.data : null
}

/** The sentence a save shows when the plan it wrote could not be put back as it was read. */
export function unsetAge(asOf: string): MilestoneSaved {
	return {
		done: false,
		failure: null,
		message: null,
		general: `The milestone was saved with ${asOf} as its date; its age was not set.`,
	}
}

/** The plan write of a save. Null when it ran; the form's refusal when it did not. */
export async function writePlan(
	input: MilestoneSave,
	document: ScenarioDocument,
): Promise<MilestoneSaved | null> {
	const ran = await editSession.run(
		{ kind: "apply-plan", name: input.name, contentHash: input.contentHash, document },
		"milestone",
	)
	return ran ? null : refusalOf()
}

/** The household write of a save. */
export function runHousehold(
	input: MilestoneSave,
	householdHash: MilestoneSave["householdHash"],
	household: HouseholdDocument,
): Promise<boolean> {
	return editSession.run(
		{ kind: "set-household", name: input.name, householdHash, household },
		"milestone",
	)
}

/** The household write of a save, after the plan write when it ran: a refused household puts the plan back as read. */
export async function writeHousehold(
	input: MilestoneSave,
	household: HouseholdDocument,
): Promise<MilestoneSaved> {
	if (editSession.savedUnread) return unsetAge(input.asOf)
	const after = shownPlan(input.name)
	const householdHash = after?.scenario.householdHash ?? input.householdHash
	if (await runHousehold(input, householdHash, household)) return SAVED
	const refusal = refusalOf()
	const contentHash = after?.scenario.contentHash ?? input.contentHash
	const putBack = await editSession.run(
		{ kind: "apply-plan", name: input.name, contentHash, document: input.doc },
		"milestone",
	)
	return putBack ? refusal : unsetAge(input.asOf)
}
