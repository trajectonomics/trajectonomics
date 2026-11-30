import { limitModelKey } from "../core/limit-model-key"
import type { PlanBar } from "./plan-bars"
import type { UsageRow } from "./types"

/** The models a person chose to see; null means every model is selected. */
export type ModelSelection = ReadonlySet<string> | null

function decodeEntry(entry: string): string {
	try {
		return decodeURIComponent(entry)
	} catch {
		return entry
	}
}

/**
 * The models in an address's `models` parameter: comma-separated ids, each decoded on its own.
 * `none` is the explicit empty selection; an absent or empty parameter selects everything.
 */
export function modelsFromSearch(search: string): ModelSelection {
	const raw = new URLSearchParams(search).get("models")
	if (raw === null || raw === "") return null
	if (raw === "none") return new Set()
	const ids = raw
		.split(",")
		.map(decodeEntry)
		.filter((id) => id !== "")
	return ids.length === 0 ? null : new Set(ids)
}

/** The address search with the models written, every other parameter kept. */
export function modelsToSearch(search: string, selection: ModelSelection): string {
	const params = new URLSearchParams(search)
	if (selection === null) params.delete("models")
	else if (selection.size === 0) params.set("models", "none")
	else params.set("models", [...selection].join(","))
	const next = params.toString()
	return next === "" ? "" : `?${next}`
}

/** Every model id the usage rows name. */
export function knownModels(rows: readonly UsageRow[]): ReadonlySet<string> {
	return new Set(rows.map((row) => row.model))
}

/**
 * The selection narrowed to models we have seen. A non-empty selection with no known id falls
 * back to every model, so a stale address filter never empties the page.
 */
export function knownModelSelection(
	selection: ModelSelection,
	known: ReadonlySet<string>,
): ModelSelection {
	if (selection === null || selection.size === 0) return selection
	const next = new Set([...selection].filter((id) => known.has(id)))
	return next.size === 0 ? null : next
}

/**
 * Whether a Limits bar answers to the model filter. A model bar needs its own model selected; a
 * mixed bar stays when its mix is empty or any model behind it is selected. The filter names the
 * usage rows' ids (`gemini-4-neon-medium`) while a limit pools effort variants under one id
 * (`gemini-4-neon`), so a selected id matches through `limitModelKey`.
 */
export function modelVisible(
	selection: ModelSelection,
	bar: Pick<PlanBar, "model" | "mix">,
): boolean {
	if (selection === null) return true
	const keys = new Set([...selection].map(limitModelKey))
	const chosen = (model: string): boolean => selection.has(model) || keys.has(model)
	if (bar.model !== null) return chosen(bar.model)
	if (bar.mix.length === 0) return true
	return bar.mix.some((entry) => chosen(entry.model))
}

/** The usage rows for the chosen models, which the Cache section totals from scratch. */
export function filterRowsByModels(
	rows: readonly UsageRow[],
	selection: ModelSelection,
): UsageRow[] {
	if (selection === null) return [...rows]
	if (selection.size === 0) return []
	return rows.filter((row) => selection.has(row.model))
}
