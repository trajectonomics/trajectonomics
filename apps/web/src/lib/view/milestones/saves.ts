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

/** Whether the household already states this anchor at its path, with the same person and age. */
function storedAs(household: HouseholdDocument, anchor: HouseholdAnchor): boolean {
	return household.anchors.some((one) => sameJson(one, anchor))
}

/**
 * The household to send: the base with every anchor put in, or null when every anchor is already stored (web ADR 0033).
 * The order of the household's anchors is not compared, because `householdWithAnchor` moves one to the end.
 */
export function householdToSend(
	base: HouseholdDocument | null,
	anchors: readonly HouseholdAnchor[],
): HouseholdDocument | null {
	if (base === null || anchors.length === 0) return null
	if (anchors.every((anchor) => storedAs(base, anchor))) return null
	return anchors.reduce(householdWithAnchor, base)
}

/** The plan write and the household write a save needs, each null when it changes nothing. */
export function milestoneSaves(
	read: MilestoneRead,
	milestone: Parameters<typeof withMilestone>[1],
	anchors: readonly HouseholdAnchor[],
): MilestoneSaves {
	const document = withMilestone(read.doc, milestone)
	return {
		document: sameJson(document, read.doc) ? null : document,
		household: householdToSend(read.household, anchors),
	}
}
