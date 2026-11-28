import { buildMilestone } from "../lib/view/milestones/build"
import type { MilestoneDraft } from "../lib/view/milestones/draft"
import { milestoneContextOf } from "../lib/view/milestones/form"
import { type MilestonePlan, milestoneIndex } from "../lib/view/milestones/plan"
import { layoutOf, type MilestoneLayout } from "../lib/view/milestones/refusal"
import { milestoneSaves } from "../lib/view/milestones/saves"
import type { Problems } from "../lib/view/plan-items/problems"
import { type MilestoneSaved, saveMilestone } from "./milestone-save"

/** What a submit came to: the form's own problems, or the save's outcome and the layout its refusal names. */
export interface MilestoneSent {
	readonly problems: Problems | null
	readonly saved: MilestoneSaved | null
	readonly layout: MilestoneLayout
}

/** Builds the Milestone the draft names and saves it as web ADR 0033 decides, then states the layout of a refusal. */
export async function submitMilestone(
	plan: MilestonePlan,
	entry: unknown,
	draft: MilestoneDraft,
): Promise<MilestoneSent> {
	const built = buildMilestone(draft, milestoneContextOf(plan, entry))
	if (!built.ok) return { problems: built.problems, saved: null, layout: layoutOf(null) }
	const saves = milestoneSaves(
		{ doc: plan.doc, household: plan.household },
		built.milestone,
		built.anchors,
	)
	const at = milestoneIndex(saves.document ?? plan.doc, built.milestone.id)
	const saved = await saveMilestone({
		...plan,
		milestone: built.milestone,
		anchors: built.anchors,
	})
	// The refusal's path indexes the household the save sent, not the one the page can build before the plan write.
	return {
		problems: null,
		saved,
		layout: layoutOf(built, at, saved === null ? saves.household : (saved.sent ?? null)),
	}
}
