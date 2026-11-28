/** One condition of the form as the document states it (web ADR 0033), with the household anchor an age condition adds. */
import type { HouseholdAnchor, ScenarioCriterion } from "../../contract"
import { typedAmount } from "../plan-items/form"
import type { CriterionDraft } from "./draft"
import { metricOf } from "./figures"
import { criterionPath } from "./read"
import { timesOf } from "./times"

/** One built condition: the Criterion, and the anchor its date takes when it is an age. */
export interface BuiltCriterion {
	readonly criterion: ScenarioCriterion
	readonly anchor: HouseholdAnchor | null
}

/** The stored date a kept age condition keeps, so the plan write leaves the date its anchor gave it. */
export type StoredOn = string | null

/** The Criterion one condition writes, and the anchor an age condition pins to a person. */
export function criterionOf(
	draft: CriterionDraft,
	id: string,
	milestoneId: string,
	storedOn: StoredOn,
	asOf: string,
): BuiltCriterion {
	if (draft.kind === "date") {
		return {
			criterion: { id, kind: "date", on: draft.date.trim() },
			anchor: null,
		}
	}
	if (draft.kind === "age") {
		return {
			criterion: { id, kind: "date", on: storedOn ?? asOf },
			anchor: {
				path: criterionPath(milestoneId, id),
				person: draft.person,
				age: Number(draft.age.trim()),
			},
		}
	}
	if (draft.kind === "after") {
		const months = Number(draft.months.trim())
		return {
			criterion: {
				id,
				kind: "milestone",
				milestone: draft.milestone,
				months: draft.direction === "before" ? -months : months,
			},
			anchor: null,
		}
	}
	if (draft.kind === "multiple") {
		const times = timesOf(draft.times)
		return {
			criterion: {
				id,
				kind: "multiple",
				metric: metricOf({ figure: draft.figure, accounts: draft.accounts }),
				op: draft.comparison as "atLeast" | "atMost",
				base: metricOf({ figure: draft.base, accounts: draft.baseAccounts }),
				num: times?.num ?? 1,
				den: times?.den ?? 1,
				terms: draft.terms as "nominal" | "real",
			},
			anchor: null,
		}
	}
	return {
		criterion: {
			id,
			kind: "metric",
			metric: metricOf({ figure: draft.figure, accounts: draft.accounts }),
			op: draft.comparison as "atLeast" | "atMost",
			amount: typedAmount(draft.amount) ?? "",
			terms: draft.terms as "nominal" | "real",
		},
		anchor: null,
	}
}
