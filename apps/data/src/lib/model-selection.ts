import { limitModelKey } from "../core/limit-model-key"
import { defaultModels } from "./default-models"
import type { PlanBar } from "./plan-bars"
import type { PresetName } from "./plan-selection"
import type { UsageRow } from "./types"

/**
 * Every model, including ones the loaded rows never name. The tier selector's `ALL` cannot stand
 * for this: its key list is built from bars, while the model menu lists the rows.
 */
export const ALL_MODELS: unique symbol = Symbol("all models")

/** The models a person chose: null is the Default set, ALL_MODELS every model, a set its own ids. */
export type ModelChoice = ReadonlySet<string> | null | typeof ALL_MODELS

/** The models a filter shows: the ids to show, or null for every model. */
export type ModelSelection = ReadonlySet<string> | null

function decodeEntry(entry: string): string {
	try {
		return decodeURIComponent(entry)
	} catch {
		return entry
	}
}

function sameSelection(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
	if (left.size !== right.size) return false
	for (const key of left) if (!right.has(key)) return false
	return true
}

/**
 * The models in an address's `models` parameter: comma-separated ids, each decoded on its own.
 * `all` selects every model, `none` the explicit empty selection, and an absent or empty parameter
 * the Default set.
 */
export function modelsFromSearch(search: string): ModelChoice {
	const raw = new URLSearchParams(search).get("models")
	if (raw === null || raw === "") return null
	if (raw === "all") return ALL_MODELS
	if (raw === "none") return new Set()
	const ids = raw
		.split(",")
		.map(decodeEntry)
		.filter((id) => id !== "")
	return ids.length === 0 ? null : new Set(ids)
}

/** The address search with the models written, every other parameter kept. */
export function modelsToSearch(search: string, selection: ModelChoice): string {
	const params = new URLSearchParams(search)
	if (selection === null) params.delete("models")
	else if (selection === ALL_MODELS) params.set("models", "all")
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
 * The choice narrowed to models we have seen, keeping the Default and all sentinels. A non-empty
 * selection with no known id falls back to Default, so a stale address filter never empties the
 * page.
 */
export function knownModelSelection(
	selection: ModelChoice,
	known: ReadonlySet<string>,
): ModelChoice {
	if (selection === null || selection === ALL_MODELS || selection.size === 0) return selection
	const next = new Set([...selection].filter((id) => known.has(id)))
	return next.size === 0 ? null : next
}

/**
 * The concrete filter a choice asks for. Default reads each plan's headline models off the rows,
 * All is every model, and an explicit selection is its own ids.
 */
export function resolvedModels(choice: ModelChoice, rows: readonly UsageRow[]): ModelSelection {
	if (choice === ALL_MODELS) return null
	if (choice === null) return defaultModels(rows)
	return choice
}

/**
 * Which preset a model choice shows: the default set, every model, nothing, or none for a custom
 * pick. Default is named before all, so the default stays named when it happens to be every model.
 */
export function activeModelPreset(
	choice: ModelChoice,
	rows: readonly UsageRow[],
): PresetName | null {
	if (choice === ALL_MODELS) return "all"
	if (choice === null) return "default"
	if (choice.size === 0) return "none"
	if (sameSelection(choice, defaultModels(rows))) return "default"
	return sameSelection(choice, knownModels(rows)) ? "all" : null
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
