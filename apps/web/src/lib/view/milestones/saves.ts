/**
 * Which writes a Milestone save needs (web ADR 0033): the plan, with the Milestone in its place, and the household, with one
 * anchor per age condition. A write that would change nothing is null, so a save of a stored Milestone that only an age
 * moved sends the household alone. Pure.
 */
import type { HouseholdAnchor, HouseholdDocument, ScenarioDocument } from "../../contract"
import { householdWithAnchor } from "../household/document"
import { withMilestone } from "./document"

/** What the page read: the plan's document and its household. */
export interface MilestoneRead {
	readonly doc: ScenarioDocument
	readonly household: HouseholdDocument | null
}

/** What the save sends: the plan (null when unchanged) and the household (null when unchanged). */
export interface MilestoneSaves {
	readonly document: ScenarioDocument | null
	readonly household: HouseholdDocument | null
}

/** Whether two JSON values are the same, key order aside: a Milestone read back and rebuilt states the same keys in another order. */
export function sameJson(one: unknown, other: unknown): boolean {
	if (one === other) return true
	if (Array.isArray(one) || Array.isArray(other)) {
		if (!Array.isArray(one) || !Array.isArray(other)) return false
		return one.length === other.length && one.every((item, at) => sameJson(item, other[at]))
	}
	if (typeof one !== "object" || typeof other !== "object" || one === null || other === null) {
		return false
	}
	const left = one as Record<string, unknown>
	const right = other as Record<string, unknown>
	const keys = Object.keys(left)
	if (keys.length !== Object.keys(right).length) return false
	return keys.every((key) => key in right && sameJson(left[key], right[key]))
}

/** The household with every anchor put in, or null when there is no household to put one into. */
function householdWith(
	household: HouseholdDocument | null,
	anchors: readonly HouseholdAnchor[],
): HouseholdDocument | null {
	if (household === null || anchors.length === 0) return null
	return anchors.reduce(householdWithAnchor, household)
}

/** The plan write and the household write a save needs, each null when it changes nothing. */
export function milestoneSaves(
	read: MilestoneRead,
	milestone: Parameters<typeof withMilestone>[1],
	anchors: readonly HouseholdAnchor[],
): MilestoneSaves {
	const document = withMilestone(read.doc, milestone)
	const household = householdWith(read.household, anchors)
	return {
		document: sameJson(document, read.doc) ? null : document,
		household: household === null || sameJson(household, read.household) ? null : household,
	}
}
