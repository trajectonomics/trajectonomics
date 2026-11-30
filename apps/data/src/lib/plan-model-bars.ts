import { type ModelSelection, modelVisible } from "./model-selection"
import type { BarBase } from "./plan-bar-base"
import { limitMix } from "./plan-bar-mix"
import type { PlanBar } from "./plan-bars"
import type { Selection } from "./plan-selection"
import { modelFigure, type PlanUnit } from "./plan-unit"
import type { Limit, ModelLimit } from "./types"

/** How much of a plan's mix models with their own bar must hold before the mixed bar steps back. */
const MODEL_BAR_COVER = 0.9

/** Which bars the Limits chart shows: single-model limits (default) or our real mixed usage. */
export type LimitsView = "model" | "mix"

/** The Limits view toggle's two choices, in reading order. */
export const LIMITS_VIEWS: readonly { view: LimitsView; label: string }[] = Object.freeze([
	{ view: "model", label: "By model" },
	{ view: "mix", label: "My real mix" },
])

/** A model's own estimate in the chosen unit, keyed beside the plan's mixed bar. */
export function modelBar(base: BarBase, entry: ModelLimit, unit: PlanUnit): PlanBar | null {
	// A cached body from the old API can still carry projected entries; never draw one.
	if (entry.projected === true) return null
	const figure = modelFigure(entry, unit)
	if (figure === null) return null
	return {
		...base,
		key: `${base.key}@${entry.model}`,
		model: entry.model,
		mix: [{ model: entry.model, share: 1 }],
		kind: "estimate",
		tokens: figure.value,
		low: figure.low,
		high: figure.high,
		rough: entry.rough,
		points: entry.points,
		derived: entry.derived === true,
		scaledFrom: null,
		factor: null,
		mixScaled: false,
		collecting: null,
	}
}

/** Whether the models with their own bar hold the plan's use in this unit. */
export function coversPlan(limit: Limit, own: readonly PlanBar[], unit: PlanUnit): boolean {
	const mix = limitMix(limit, unit)
	const covered = own.reduce((sum, bar) => {
		const share = mix.find((entry) => entry.model === bar.model)
		return sum + (share?.share ?? 0)
	}, 0)
	return covered >= MODEL_BAR_COVER
}

/** The bars the Limits chart draws: every bar but a mixed one its own model bars cover. */
export function drawnBars(bars: readonly PlanBar[]): PlanBar[] {
	return bars.filter((bar) => bar.covered !== true)
}

/** The bars for one Limits view: single-model bars or mixed-usage bars. */
export function barsForView(bars: readonly PlanBar[], view: LimitsView): PlanBar[] {
	return view === "model"
		? bars.filter((bar) => bar.model !== null)
		: bars.filter((bar) => bar.model === null)
}

/** The bars a Limits view draws, and the scaled tiers its default set leaves out. */
export type TierBars = { drawn: PlanBar[]; hidden: number }

/**
 * The default view starts on the tiers we measured, so a scaled tier's bar stays hidden until the
 * reader chooses it or shows all. `hidden` counts the scaled bars the default left out, after the
 * model filter, for the "Show all … more tiers" link.
 */
export function defaultTierBars(
	bars: readonly PlanBar[],
	selection: Selection,
	view: LimitsView,
	modelSelection: ModelSelection,
): TierBars {
	const filtering = selection === null && view === "model"
	return {
		drawn: bars.filter((bar) => !filtering || bar.scaledFrom === null),
		hidden: filtering
			? bars.filter((bar) => bar.scaledFrom !== null && modelVisible(modelSelection, bar)).length
			: 0,
	}
}

/**
 * Plan names present in `allBars` (with a figure or still collecting) that have no single-model
 * bar in `modelBars`, so the `By model` view can tell the reader which plans live in `My real mix`.
 */
export function missingModelPlans(
	allBars: readonly PlanBar[],
	modelBars: readonly PlanBar[],
): string[] {
	const covered = new Set(modelBars.map((bar) => bar.plan))
	const missing = new Map<string, string>()
	for (const bar of allBars) {
		if (bar.model !== null) continue
		if (bar.kind === "none") continue
		if (covered.has(bar.plan)) continue
		if (!missing.has(bar.plan)) missing.set(bar.plan, bar.planName)
	}
	return [...missing.values()]
}
