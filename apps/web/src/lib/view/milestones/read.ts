/**
 * A stored Milestone as the form's text, and whether the form can show it at all (web ADR 0033). A date criterion whose
 * `on` a household age anchor pins reads as "At an age"; one pinned to a life end or a joining has no organ form. Pure.
 */
import {
	type HouseholdAnchor,
	type HouseholdDocument,
	type ScenarioCriterion,
	type ScenarioDocument,
	type ScenarioMetric,
	type ScenarioMilestone,
	scenarioMilestone,
} from "../../contract"
import { joinPath } from "../document-path"
import { criterionDraftOf, emptyDraft, type MilestoneDraft } from "./draft"
import { placesOf } from "./times"

/** The path of the household anchor that pins a criterion's date. */
export function criterionPath(milestoneId: string, criterionId: string): string {
	return joinPath(["milestones", milestoneId, "criteria", criterionId, "on"])
}

/** The anchor that pins one criterion's date, when the household holds one. */
export function anchorAt(
	household: HouseholdDocument | null,
	milestoneId: string,
	criterionId: string,
): HouseholdAnchor | undefined {
	const path = criterionPath(milestoneId, criterionId)
	return household?.anchors.find((anchor) => anchor.path === path)
}

/** The Milestone an entry states, or null for one this contract cannot parse. */
export function parsedOf(entry: unknown): ScenarioMilestone | null {
	const parsed = scenarioMilestone.safeParse(entry)
	return parsed.success ? parsed.data : null
}

/** The Accounts a metric names, or none for a named balance or a spending window. */
function accountsOf(metric: ScenarioMetric): readonly string[] {
	return typeof metric === "string" || "expenses" in metric ? [] : metric.accounts
}

/** The form's text for a stored criterion: a date an age anchor pins becomes "At an age", with the person and the age. */
function draftOfCriterion(
	criterion: ScenarioCriterion,
	milestoneId: string,
	household: HouseholdDocument | null,
) {
	const draft = criterionDraftOf(criterion)
	if (criterion.kind !== "date") return draft
	const anchor = anchorAt(household, milestoneId, criterion.id)
	if (anchor === undefined || !("age" in anchor)) return draft
	return { ...draft, kind: "age", person: anchor.person, age: String(anchor.age) }
}

/** The form's text for the Milestone the plan holds, or a new one's empty text when the entry does not parse. */
export function draftOf(entry: unknown, household: HouseholdDocument | null): MilestoneDraft {
	if (entry === null || entry === undefined) return emptyDraft()
	const milestone = parsedOf(entry)
	if (milestone === null) return emptyDraft()
	return {
		id: milestone.id,
		name: milestone.displayLabel ?? milestone.id,
		combine: milestone.combine,
		criteria: milestone.criteria.map((criterion) =>
			draftOfCriterion(criterion, milestone.id, household),
		),
	}
}

/** The ids of the plan's Milestones, in order: an entry this contract cannot read states none. */
export function milestoneIds(doc: ScenarioDocument): string[] {
	return (doc.milestones ?? []).flatMap((entry) => {
		const milestone = parsedOf(entry)
		return milestone === null ? [] : [milestone.id]
	})
}

/** Whether every Account a criterion names is one the plan holds. */
function accountsHeld(doc: ScenarioDocument, metric: ScenarioMetric): boolean {
	const ids = doc.accounts.map((account) => account.id)
	return accountsOf(metric).every((id) => ids.includes(id))
}

/** Whether one criterion is one the form can show: a known figure, a den of 1, 10 or 100, and no life-end or joining date. */
function criterionShown(
	criterion: ScenarioCriterion,
	milestoneId: string,
	doc: ScenarioDocument,
	household: HouseholdDocument | null,
): boolean {
	if (criterion.kind === "date") {
		const anchor = anchorAt(household, milestoneId, criterion.id)
		return anchor === undefined || "age" in anchor
	}
	if (criterion.kind === "multiple") {
		return (
			placesOf(criterion.den) !== null &&
			accountsHeld(doc, criterion.metric) &&
			accountsHeld(doc, criterion.base)
		)
	}
	if (criterion.kind === "metric") return accountsHeld(doc, criterion.metric)
	return true
}

/**
 * Whether the Milestone form can edit an entry: it parses, every figure names an Account the plan holds, every multiple's
 * den is 1, 10 or 100, and no date is pinned to a life end or a joining. One it cannot edit has no Edit control.
 */
export function editable(
	entry: unknown,
	doc: ScenarioDocument,
	household: HouseholdDocument | null,
): boolean {
	const milestone = parsedOf(entry)
	if (milestone === null) return false
	return milestone.criteria.every((criterion) =>
		criterionShown(criterion, milestone.id, doc, household),
	)
}
