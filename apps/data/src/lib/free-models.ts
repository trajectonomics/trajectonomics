import type { UsageRow } from "./types"

/**
 * Whether a model id is a free route: its id, without any provider prefix, ends in `-free`, as
 * OpenCode names its free variants (`hy4-flash-free`). The collector applies the same rule before
 * sending (`usage-filter.ts` in the collector), so new rows never arrive; this keeps rows sent
 * before the rule out of the pages. Free models carry no subscription quota to measure.
 */
export function isFreeModel(model: string): boolean {
	const slash = model.lastIndexOf("/")
	const id = (slash === -1 ? model : model.slice(slash + 1)).toLowerCase()
	return id.endsWith("-free")
}

/** The rows whose model is not a free route. */
export function withoutFreeModels(rows: readonly UsageRow[]): UsageRow[] {
	return rows.filter((row) => !isFreeModel(row.model))
}
