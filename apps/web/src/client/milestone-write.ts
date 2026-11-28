import type {
	HouseholdAnchor,
	HouseholdDocument,
	ScenarioDocument,
	ScenarioMilestone,
	ScenarioShow,
} from "../lib/contract"
import { editSession } from "./edit.svelte.js"
import { restoreHousehold } from "./milestone-restore"
import { agesNotSet, type MilestoneSaved, refusalOf, SAVED } from "./milestone-saved"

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

/**
 * The household write of a save, after the plan write ran: it names the hash of the Snapshot the plan write returned (web
 * ADR 0033). A refused household write puts the plan back as it was read, and the household too when the apply dropped
 * anchors. A refusal over a plan that moved on keeps its stale notice and Reload, which the put-back's own write clears.
 */
export async function writeHousehold(
	input: MilestoneSave,
	after: ScenarioShow,
	household: HouseholdDocument,
): Promise<MilestoneSaved> {
	const ran = await editSession.run(
		{
			kind: "set-household",
			name: input.name,
			householdHash: after.scenario.householdHash,
			household,
		},
		"milestone",
	)
	if (ran) return { ...SAVED, sent: household }
	const refusal = refusalOf(household)
	const stale = editSession.stale
	const putBack = await editSession.run(
		{
			kind: "apply-plan",
			name: input.name,
			contentHash: after.scenario.contentHash,
			document: input.doc,
		},
		"milestone",
	)
	if (!putBack || editSession.savedUnread) return agesNotSet()
	const restored = await restoreHousehold(input, after)
	if (restored !== null) return restored
	if (stale) editSession.stale = true
	return refusal
}
