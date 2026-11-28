/**
 * The plan a Milestone form writes: the document the page read, its household, and the hashes and As-of its Edits name
 * (web ADR 0033). It is made from one `scenario show` Read, so a form never mixes a document with another plan's hash.
 */
import type { HouseholdDocument, ScenarioDocument, ScenarioShow } from "../../contract"
import { milestoneLabel } from "../../contract"

/** The plan a Milestone form writes, the values `scenario show` states for it. */
export interface MilestonePlan {
	/** The Scenario name the Edits save under. */
	readonly name: string
	readonly doc: ScenarioDocument
	readonly household: HouseholdDocument | null
	/** The hash the plan Edit names (cli ADR 0055). */
	readonly contentHash: string
	/** The hash the household Edit names. */
	readonly householdHash: ScenarioShow["scenario"]["householdHash"]
	/** The Snapshot's As-of: a new age condition is written with it, before the household write sets the real date. */
	readonly asOf: string
}

/** One plan's form data, from the `scenario show` Read of that plan. */
export function milestonePlanOf(name: string, show: ScenarioShow, asOf: string): MilestonePlan {
	const scenario = show.scenario
	return {
		name,
		doc: scenario.document,
		household: scenario.household,
		contentHash: scenario.contentHash,
		householdHash: scenario.householdHash,
		asOf,
	}
}

/** The index the Milestone of that id takes in the document, or the list's length for one it does not hold yet. */
export function milestoneIndex(doc: ScenarioDocument, id: string): number {
	const list = doc.milestones ?? []
	const at = list.findIndex((entry) => {
		const read = milestoneLabel.safeParse(entry)
		return read.success && read.data.id === id
	})
	return at < 0 ? list.length : at
}
