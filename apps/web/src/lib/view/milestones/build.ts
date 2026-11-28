/**
 * The Milestone a draft saves as (web ADR 0033): its name trimmed, one Criterion per condition with the form kind's word as
 * its id, `combine` `all` for a single condition, and one household anchor per age condition. Text is sent as typed once
 * its shape is right; `traj` reads the rest.
 */
import { type HouseholdAnchor, type ScenarioMilestone, scenarioMilestone } from "../../contract"
import { slugId, uniqueId } from "../plan-items/form"
import type { Problems } from "../plan-items/problems"
import { type MilestoneBuildContext, problemsOf } from "./check"
import { criterionOf } from "./criterion"
import type { CriterionDraft, MilestoneDraft } from "./draft"
import { draftOf, parsedOf } from "./read"

/** What the form saves: the Milestone, its household anchors, and the criterion ids the save wrote, in order. */
export interface BuiltMilestone {
	readonly milestone: ScenarioMilestone
	readonly anchors: readonly HouseholdAnchor[]
	readonly criterionIds: readonly string[]
}

/** The outcome of the form: the Milestone to save, or the problems at its fields. */
export type MilestoneResult = ({ ok: true } & BuiltMilestone) | { ok: false; problems: Problems }

/** The id an existing criterion keeps while its form kind is unchanged; a new kind takes its word and a free id. */
function criterionId(
	draft: CriterionDraft,
	storedKinds: ReadonlyMap<string, string>,
	taken: readonly string[],
): string {
	if (draft.id !== "" && storedKinds.get(draft.id) === draft.kind) return draft.id
	return uniqueId(draft.kind, taken)
}

/** The date a kept age condition keeps: the stored criterion's `on`, which its anchor still states. */
function storedOnOf(
	draft: CriterionDraft,
	storedKinds: ReadonlyMap<string, string>,
	context: MilestoneBuildContext,
): string | null {
	if (draft.id === "" || storedKinds.get(draft.id) !== "age") return null
	const stored = parsedOf(context.stored)
	const criterion = stored?.criteria.find((one) => one.id === draft.id)
	return criterion?.kind === "date" ? criterion.on : null
}

/** The Milestone a draft names: a new id from the name, or the stored one, and every condition in its order. */
export function buildMilestone(
	draft: MilestoneDraft,
	context: MilestoneBuildContext,
): MilestoneResult {
	const problems = problemsOf(draft, context)
	if (problems.size > 0) return { ok: false, problems: Object.fromEntries(problems) }
	const stored = parsedOf(context.stored)
	const milestoneId = stored?.id ?? uniqueId(slugId(draft.name.trim()), context.otherIds)
	const storedKinds = new Map(
		draftOf(context.stored, context.household).criteria.map((one) => [one.id, one.kind]),
	)
	const taken: string[] = []
	const anchors: HouseholdAnchor[] = []
	const criteria = draft.criteria.map((condition) => {
		const id = criterionId(condition, storedKinds, taken)
		taken.push(id)
		const built = criterionOf(
			condition,
			id,
			milestoneId,
			storedOnOf(condition, storedKinds, context),
			context.asOf,
		)
		if (built.anchor !== null) anchors.push(built.anchor)
		return built.criterion
	})
	const candidate = {
		id: milestoneId,
		displayLabel: draft.name.trim(),
		combine: criteria.length === 1 ? "all" : (draft.combine as "all" | "any"),
		criteria,
	}
	const parsed = scenarioMilestone.safeParse(candidate)
	if (!parsed.success) {
		return { ok: false, problems: { general: "The Milestone cannot be saved as it is." } }
	}
	return {
		ok: true,
		milestone: parsed.data,
		anchors,
		criterionIds: criteria.map((criterion) => criterion.id),
	}
}
