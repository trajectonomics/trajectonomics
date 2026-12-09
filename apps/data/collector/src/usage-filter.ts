import { OPENCODE_DB_SOURCE } from "./extract/opencode"
import type { UsageRow } from "./types"

/**
 * Drops rows whose source includes the OpenCode database at or before the cutoff; a copied
 * database would otherwise count another machine's usage twice.
 */
export function dropOpenCodeBefore(rows: readonly UsageRow[], cutoffIso: string): UsageRow[] {
	const cutoffMs = Date.parse(cutoffIso)
	if (Number.isNaN(cutoffMs)) {
		throw new Error(`--skip-opencode-before is not an ISO timestamp: ${cutoffIso}`)
	}
	return rows.filter((row) => {
		const fromOpenCode = row.source.split("+").includes(OPENCODE_DB_SOURCE)
		return !fromOpenCode || Date.parse(row.hourUtc) > cutoffMs
	})
}

/**
 * Whether a model id is a free route: its id, without any provider prefix, ends in `-free`, as
 * OpenCode names its free variants (`hy4-flash-free`). Free models carry no subscription quota
 * to measure, so the collector neither sends nor counts them.
 */
export function isFreeModel(model: string): boolean {
	const slash = model.lastIndexOf("/")
	const id = (slash === -1 ? model : model.slice(slash + 1)).toLowerCase()
	return id.endsWith("-free")
}

/** Drops usage rows for free models. */
export function dropFreeModels(rows: readonly UsageRow[]): UsageRow[] {
	return rows.filter((row) => !isFreeModel(row.model))
}
