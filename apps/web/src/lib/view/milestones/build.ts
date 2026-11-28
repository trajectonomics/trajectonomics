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
import { issueField } from "./criterion-words"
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

/** The name to send: a Milestone the plan never labelled keeps no `displayLabel` while its name field is its id. */
function labelOf(
	draft: MilestoneDraft,
	stored: ScenarioMilestone | null,
): { displayLabel?: string } {
	const name = draft.name.trim()
	if (stored !== null && stored.displayLabel === undefined && name === stored.id) return {}
	return { displayLabel: name }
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
	// Every stored id is taken first, so a Criterion whose kind changed never reuses an id an anchor still names.
	const taken = stored?.criteria.map((one) => one.id) ?? []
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
		...labelOf(draft, stored),
		combine: criteria.length === 1 ? "all" : (draft.combine as "all" | "any"),
		criteria,
	}
	const parsed = scenarioMilestone.safeParse(candidate)
	if (!parsed.success) {
		const found = parsed.error.issues.flatMap((issue) => {
			const one = issueField(issue)
			return one === null ? [] : [one]
		})
		return {
			ok: false,
			problems:
				found.length > 0
					? Object.fromEntries(found)
					: { general: "The Milestone cannot be saved as it is." },
		}
	}
	return {
		ok: true,
		milestone: parsed.data,
		anchors,
		criterionIds: criteria.map((criterion) => criterion.id),
	}
}
