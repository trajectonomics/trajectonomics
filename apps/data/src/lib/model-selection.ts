import { limitModelKey } from "../core/limit-model-key"
import { defaultModels } from "./default-models"
import { barModels, highConfidenceSelection } from "./model-confidence"
import { expandModelKey, scopedModelKey } from "./model-filter"
import type { PresetName } from "./plan-selection"
import type { PlanPeak, UsageRow } from "./types"

/**
 * Every model, including ones the loaded rows never name. The tier selector's `ALL` cannot stand
 * for this: its key list is built from bars, while the model menu lists the rows.
 */
export const ALL_MODELS: unique symbol = Symbol("all models")

/** The models a person chose: null is Default, ALL_MODELS every model, a set its plan-scoped keys. */
export type ModelChoice = ReadonlySet<string> | null | typeof ALL_MODELS

/** The models a filter shows: the plan-scoped keys to show, or null for every model. */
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

/**
 * Every plan-scoped key (`plan:model`) the usage rows name: effort variants count once per plan,
 * under their pooled key.
 */
export function knownModels(rows: readonly UsageRow[]): ReadonlySet<string> {
	return new Set(rows.map((row) => scopedModelKey(row.plan, row.model)))
}

/**
 * The models the Models menu lists: per plan, the scoped keys the rows name that also have a
 * solo-bar estimate in that plan, so the filter matches the bars the Limits chart can draw and
 * the menu count. A model we used but never measured alone (Sonnet and Haiku so far) has no bar
 * to filter and stays out. Without peaks, or before any plan has a bar, the rows' models stand
 * in, so the menu never empties while they load.
 */
export function menuModels(
	rows: readonly UsageRow[],
	plans?: readonly PlanPeak[],
): ReadonlySet<string> {
	const known = knownModels(rows)
	if (plans === undefined || plans.length === 0) return known
	const bars = barModels(plans)
	if (bars.size === 0) return known
	const listed = new Set(
		rows
			.filter((row) => bars.get(row.plan)?.has(limitModelKey(row.model)) === true)
			.map((row) => scopedModelKey(row.plan, row.model)),
	)
	return listed.size === 0 ? known : listed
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
	const next = new Set<string>()
	for (const id of selection) for (const key of expandModelKey(id, known)) next.add(key)
	return next.size === 0 ? null : next
}

/**
 * The concrete filter a choice asks for. Default reads each plan's headline models off the rows
 * (giving way to a plan's firmest model when the headline is rough), All is every model, and an
 * explicit selection is its own plan-scoped keys.
 */
export function resolvedModels(
	choice: ModelChoice,
	rows: readonly UsageRow[],
	plans?: readonly PlanPeak[],
): ModelSelection {
	if (choice === ALL_MODELS) return null
	if (choice === null) return defaultModels(rows, plans)
	return choice
}

/**
 * Which preset a model choice shows: the default set, the high-confidence set, every model,
 * nothing, or none for a custom pick. Default is named before all, so the default stays named
 * when it happens to be every model.
 */
export function activeModelPreset(
	choice: ModelChoice,
	rows: readonly UsageRow[],
	plans?: readonly PlanPeak[],
): PresetName | null {
	if (choice === ALL_MODELS) return "all"
	if (choice === null) return "default"
	if (choice.size === 0) return "none"
	if (sameSelection(choice, defaultModels(rows, plans))) return "default"
	if (
		plans !== undefined &&
		sameSelection(choice, highConfidenceSelection(menuModels(rows, plans), plans))
	) {
		return "confident"
	}
	return sameSelection(choice, menuModels(rows, plans)) ? "all" : null
}

export { filterRowsByModels, modelVisible, planModelKeys } from "./model-filter"
