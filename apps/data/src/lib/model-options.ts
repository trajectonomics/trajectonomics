import type { FilterGroup } from "./filter-summary"
import { barModels, isRoughModel } from "./model-confidence"
import { scopedModelKey } from "./model-filter"
import { modelName } from "./model-name"
import { planModels } from "./plan-models"
import type { SelectorGroup } from "./selector-options"
import type { PlanPeak, UsageRow } from "./types"

/**
 * One group per plan that has usage rows, with its pooled models named and ordered by tokens:
 * effort variants merge into one entry, so Gemini lists once per model, not once per effort. The
 * groups follow the plans the tier selector knows, so the three menus list the same plans in one
 * order. A model whose estimate is not high-confidence carries a `rough` mark when the peaks are
 * known. With peaks known the menu lists only models with a solo bar, so it matches the chart.
 */
export function modelOptionGroups(
	rows: readonly UsageRow[],
	groups: readonly SelectorGroup[],
	plans?: readonly PlanPeak[],
): FilterGroup[] {
	const found = plans === undefined || plans.length === 0 ? null : barModels(plans)
	const bars = found === null || found.size === 0 ? null : found
	return groups.flatMap((group) => {
		const entries = planModels(rows, group.plan).filter(
			(entry) => bars === null || bars.get(group.plan)?.has(entry.model) === true,
		)
		const options = entries.map((entry) => ({
			key: scopedModelKey(group.plan, entry.model),
			label: modelName(entry.model),
			...(plans !== undefined && isRoughModel(plans, group.plan, entry.model)
				? { rough: true }
				: {}),
		}))
		return options.length === 0 ? [] : [{ plan: group.plan, planName: group.planName, options }]
	})
}
