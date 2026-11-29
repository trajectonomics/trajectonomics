import type { BarBase } from "./plan-bar-base"
import { limitMix } from "./plan-bar-mix"
import type { PlanBar } from "./plan-bars"
import { modelFigure, type PlanUnit } from "./plan-unit"
import type { Limit, ModelLimit } from "./types"

/** How much of a plan's mix models with their own bar must hold before the mixed bar steps back. */
const MODEL_BAR_COVER = 0.9

/** A model's own estimate in the chosen unit, keyed beside the plan's mixed bar. */
export function modelBar(base: BarBase, entry: ModelLimit, unit: PlanUnit): PlanBar | null {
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
