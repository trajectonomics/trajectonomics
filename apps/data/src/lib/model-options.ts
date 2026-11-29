import type { FilterGroup } from "./filter-summary"
import { modelName } from "./model-name"
import { planModels } from "./plan-models"
import type { SelectorGroup } from "./selector-options"
import type { UsageRow } from "./types"

/**
 * One group per plan that has usage rows, with its models named and ordered by tokens. The groups
 * follow the plans the tier selector knows, so the three menus list the same plans in one order.
 */
export function modelOptionGroups(
	rows: readonly UsageRow[],
	groups: readonly SelectorGroup[],
): FilterGroup[] {
	return groups.flatMap((group) => {
		const options = planModels(rows, group.plan).map((entry) => ({
			key: entry.model,
			label: modelName(entry.model),
		}))
		return options.length === 0 ? [] : [{ plan: group.plan, planName: group.planName, options }]
	})
}
