import type { PlanBar, PlanBarMix } from "./plan-bars"
import type { Limit, Measure } from "./types"

/** The identity a bar shares with every unit, before its figure is chosen. */
export type BarBase = {
	plan: string
	key: string
	planName: string
	tier: string | null
	unit: PlanBar["unit"]
}

/** A bar with no figure in the selected unit: no draw, and a dash for a label. */
export function noBar(base: BarBase, mix: PlanBarMix[]): PlanBar {
	return {
		...base,
		model: null,
		mix,
		kind: "none",
		tokens: null,
		low: null,
		high: null,
		rough: false,
		points: null,
		derived: false,
		scaledFrom: null,
		factor: null,
		mixScaled: false,
		collecting: null,
	}
}

/** The meter's estimate in one unit, or no bar when the body has no figure in it. */
export function estimateBar(
	base: BarBase,
	figure: Measure,
	limit: Limit,
	mix: PlanBarMix[],
): PlanBar {
	return {
		...base,
		model: null,
		mix,
		kind: "estimate",
		tokens: figure.value,
		low: figure.low,
		high: figure.high,
		rough: limit.rough,
		points: limit.points,
		derived: limit.derived === true,
		scaledFrom: null,
		factor: null,
		mixScaled: false,
		collecting: null,
	}
}

/** A window still filling: a flat stub and the days seen, never a figure. */
export function collectingBar(
	base: BarBase,
	choice: { seen: number; of: number },
	mix: PlanBarMix[],
): PlanBar {
	return {
		...noBar(base, mix),
		kind: "collecting",
		collecting: { seen: choice.seen, of: choice.of },
	}
}
