/**
 * The problems a Milestone draft has at its fields (web ADR 0033): its name, the condition list, the combine word, and each
 * condition's own fields. Each is a shape check; `traj` decides whether a date, age, amount or figure is acceptable.
 */
import type { HouseholdDocument } from "../../contract"
import { labelProblem } from "../plan-items/label-text"
import type { Problems } from "../plan-items/problems"
import { criterionProblems } from "./criterion-check"
import type { MilestoneDraft } from "./draft"

/** What a build is made against: the stored entry, the ids it may take, the plan's Accounts and people, and the As-of. */
export interface MilestoneBuildContext {
	/** The entry the document holds for this Milestone, or null for a new one. */
	readonly stored: unknown
	/** The ids of the other Milestones, which a new one's id avoids. */
	readonly otherIds: readonly string[]
	readonly accountIds: readonly string[]
	readonly personIds: readonly string[]
	/** The plan's household, whose anchors say whether a stored date is an age. */
	readonly household: HouseholdDocument | null
	/** The Snapshot's As-of: the date a new age condition is written with, before the household write overwrites it. */
	readonly asOf: string
}

/** The problems a draft has at its fields, keyed as the form names them. */
export function problemsOf(
	draft: MilestoneDraft,
	context: MilestoneBuildContext,
): Map<string, string> {
	const found = new Map<string, string>()
	const name = draft.name.trim()
	if (name === "") found.set("name", "Enter a name for the Milestone.")
	else {
		const label = labelProblem(name)
		if (label !== null) found.set("name", label)
	}
	if (draft.criteria.length === 0) found.set("criteria", "Add at least one condition.")
	if (draft.criteria.length > 1 && draft.combine !== "all" && draft.combine !== "any") {
		found.set("combine", "Choose whether all of these hold or any one.")
	}
	draft.criteria.forEach((criterion, index) => {
		for (const [field, text] of criterionProblems(index, criterion, context.personIds)) {
			found.set(field, text)
		}
	})
	return found
}

/** The problems a draft has, as the form's `Problems`. */
export function problemsFrom(draft: MilestoneDraft, context: MilestoneBuildContext): Problems {
	return Object.fromEntries(problemsOf(draft, context))
}
