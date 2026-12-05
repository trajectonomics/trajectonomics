import type { BarBase } from "./plan-bar-base"
import { limitMix } from "./plan-bar-mix"
import type { PlanBar } from "./plan-bars"
import { planVisible, type Selection } from "./plan-selection"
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

/**
 * Plan names ticked in the Plans filter whose ticked models have no single-model bar at all in
 * this window, so the `By model` view can point at the plans that live in `My real mix`. A plan
 * whose model bars the filters merely hide is not missing one, and a plan with no ticked model is
 * not named: nothing of it is drawn in either case. A plan whose mixed bars have no figure in
 * this unit (`kind === "none"`) is not named either: `My real mix` has nothing to show for it.
 */
export function missingModelPlans(
	bars: readonly PlanBar[],
	keys: ReadonlyMap<string, ReadonlySet<string>>,
	selection: Selection,
): string[] {
	const withModelBar = new Set(bars.filter((bar) => bar.model !== null).map((bar) => bar.plan))
	const plans = new Map<string, string>()
	for (const bar of bars) {
		if (bar.model !== null || bar.kind === "none" || plans.has(bar.plan)) continue
		plans.set(bar.plan, bar.planName)
	}
	return [...plans]
		.filter(([plan]) => !withModelBar.has(plan))
		.filter(([plan]) => planVisible(selection, plan))
		.filter(([plan]) => (keys.get(plan)?.size ?? 0) > 0)
		.map(([, planName]) => planName)
}

/** What an empty Limits chart says: the note, and whether it offers the other view. */
export type EmptyBarsNote = { text: string; mixLink: boolean }

/** What decides an empty chart's note. */
export type EmptyBarsState = {
	/** Bars this view has before the filters. */
	unfiltered: number
	/** The Plans/Tiers selection or the Models selection is empty. */
	nothingTicked: boolean
	/** Ticked plans with no single-model estimate in this window (By model only). */
	missingPlans: readonly string[]
	/** Bars the filtered My real mix view would draw under the same plan and model selection. */
	mixBars: number
}

/**
 * The note an empty Limits chart shows, always true of what is ticked: nothing ticked; ticked
 * plans with no single-model estimate (named, with `My real mix` offered when that view would
 * draw a bar); ticked items with no bar in this window; or a view with no bars at all.
 */
export function emptyBarsNote(view: LimitsView, state: EmptyBarsState): EmptyBarsNote {
	if (state.nothingTicked) return { text: "Nothing ticked in the filters.", mixLink: false }
	// The link switches to My real mix, so it is only true when that view would draw a bar.
	const mixLink = view === "model" && state.mixBars > 0
	if (view === "model" && state.missingPlans.length > 0) {
		return {
			text: `No single-model estimate yet for ${state.missingPlans.join(", ")}.`,
			mixLink,
		}
	}
	if (state.unfiltered > 0) return { text: "No bar for what is ticked in this window.", mixLink }
	if (view === "model") return { text: "No single-model estimate for this window yet.", mixLink }
	return { text: "No plan has a figure for this window yet.", mixLink: false }
}
