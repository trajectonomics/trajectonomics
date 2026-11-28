// What the Milestone form's end-to-end tests build and send: a draft as the form builds it, the writes it needs, the
// layout a refusal names, and the plan as read back (web ADR 0033).

import type { EditAnswer } from "../src/lib/edit/answer"
import { type BuiltMilestone, buildMilestone } from "../src/lib/view/milestones/build"
import type { MilestoneBuildContext } from "../src/lib/view/milestones/check"
import { emptyCriterion, emptyDraft, type MilestoneDraft } from "../src/lib/view/milestones/draft"
import { type MilestonePlan, milestoneIndex } from "../src/lib/view/milestones/plan"
import { draftOf, milestoneIds, parsedOf } from "../src/lib/view/milestones/read"
import { layoutOf, type MilestoneLayout } from "../src/lib/view/milestones/refusal"
import { type MilestoneSaves, milestoneSaves } from "../src/lib/view/milestones/saves"
import { AS_OF, PLAN, planOf, post } from "./milestone-ledger.test-support"

/** What a draft came to: the plan read, the built Milestone, its writes, and the layout of its refusal. */
export interface Prepared {
	readonly plan: MilestonePlan
	readonly built: BuiltMilestone
	readonly saves: MilestoneSaves
	readonly layout: MilestoneLayout
}

/** A draft with one condition of a kind, and a name. */
export function one(
	kind: string,
	fields: Partial<ReturnType<typeof emptyCriterion>>,
	name: string,
): MilestoneDraft {
	return { ...emptyDraft(), name, criteria: [{ ...emptyCriterion(), kind, ...fields }] }
}

/** What a build is made against, read from the ledger as it stands now. */
function contextOf(plan: MilestonePlan, stored: unknown): MilestoneBuildContext {
	return {
		stored,
		otherIds: milestoneIds(plan.doc),
		accountIds: plan.doc.accounts.map((account) => account.id),
		personIds: plan.household?.people.map((person) => person.id) ?? [],
		household: plan.household,
		asOf: AS_OF,
	}
}

/** The plan as read now, the built Milestone, the writes it needs, and its layout for a refusal. */
export function prepare(draft: MilestoneDraft, stored: unknown = null): Prepared {
	const plan = planOf()
	const built = buildMilestone(draft, contextOf(plan, stored))
	if (!built.ok) throw new Error(JSON.stringify(built.problems))
	const saves = milestoneSaves(
		{ doc: plan.doc, household: plan.household },
		built.milestone,
		built.anchors,
	)
	const at = milestoneIndex(saves.document ?? plan.doc, built.milestone.id)
	return { plan, built, saves, layout: layoutOf(built, at, saves.household) }
}

/** The plan write of a prepared save. */
export function writePlan(made: Prepared): Promise<EditAnswer> {
	return post({
		kind: "apply-plan",
		name: PLAN,
		contentHash: made.plan.contentHash,
		document: made.saves.document,
	})
}

/** The household write of a prepared save, naming the hash of the plan write's Snapshot. */
export function writeHousehold(answer: EditAnswer, made: Prepared): Promise<EditAnswer> {
	if (!answer.ok) throw new Error(answer.error.message)
	const shown = answer.snapshot.reads.documents[PLAN]
	if (shown?.ok !== true) throw new Error("the plan write read no plan")
	return post({
		kind: "set-household",
		name: PLAN,
		householdHash: shown.data.scenario.householdHash,
		household: made.saves.household,
	})
}

/** The plan, the stored entry of a Milestone, and the form's text for it. */
export function stored(id: string): { plan: MilestonePlan; entry: unknown; draft: MilestoneDraft } {
	const plan = planOf()
	const entry = (plan.doc.milestones ?? []).find((one) => parsedOf(one)?.id === id)
	if (entry === undefined) throw new Error(`the plan holds ${id}`)
	return { plan, entry, draft: draftOf(entry, plan.household) }
}
