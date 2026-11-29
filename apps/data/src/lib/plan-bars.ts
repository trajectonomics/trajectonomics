import { rankPlanBars } from "./bar-ranking"
import { peakCellChoice } from "./collecting"
import { type BarBase, collectingBar, estimateBar, noBar } from "./plan-bar-base"
import { limitMix, usedMix } from "./plan-bar-mix"
import { planKey } from "./plan-key"
import { coversPlan, modelBar } from "./plan-model-bars"
import { MONTH_FROM_WEEK } from "./plan-month"
import { peakTableRows } from "./plan-peaks"
import { limitFigure, type PlanUnit, peakFigure } from "./plan-unit"
import type { Limit, PeakWindowKey, PlanPeak, UsageRow } from "./types"

export type { PlanUnit } from "./plan-unit"

/** How one bar's figure is made: an estimate, a lower bound, or no figure yet. */
export type PlanBarKind = "estimate" | "fallback" | "collecting" | "none"

/** One model's share of a bar, in the bar's chosen unit. */
export type PlanBarMix = { model: string; share: number }

/** One plan's bar in a peaks window, at the tier it runs on today, in the selected unit. */
export type PlanBar = {
	plan: string
	/** The bar's own identity: its plan and measured tier, or a tier scaled from it. */
	key: string
	planName: string
	tier: string | null
	unit: PlanUnit
	/** Null for the plan's mixed bar; a model id for a bar measured on its own windows. */
	model: string | null
	/** The models behind the figure, in this bar's unit; empty on an old cached body. */
	mix: PlanBarMix[]
	/** A mixed bar its model bars cover: Value and the selector keep it, the chart draws it not. */
	covered?: boolean
	/** True when a single-model bar was projected from the plan's measured API $ capacity. */
	projected?: boolean
	kind: PlanBarKind
	tokens: number | null
	low: number | null
	high: number | null
	rough: boolean
	derived: boolean
	/** The tier a scaled bar was scaled from; null on a bar we measured. */
	scaledFrom: string | null
	/** The stated multiplier from the measured tier to this one; null on a measured bar. */
	factor: number | null
	/** Our own usage mix gave this bar's factor, not a multiplier the vendor states. */
	mixScaled: boolean
	/** The days seen while a window still fills, or null once it is full. */
	collecting: { seen: number; of: number } | null
}

/** The choices the bars need: the day in view, each plan's first day, the window and the unit. */
export type BarOptions = {
	day: string
	planSince: Record<string, string>
	window: PeakWindowKey
	/** The measure to draw; tokens when absent. */
	unit?: PlanUnit
}

/**
 * Every plan's bars for one window and unit, grouped by plan. A plan with a meter estimate names
 * each model that had a window of its own and draws one bar for it; the mixed bar steps back when
 * those models cover the plan's use. `rows` gives a most-we-used bar its model mix.
 */
export function planBars(
	plans: readonly PlanPeak[],
	options: BarOptions,
	rows: readonly UsageRow[] = [],
): PlanBar[] {
	const table = peakTableRows([], plans, options.day)
	return rankPlanBars(table.flatMap((row) => barsFor(row, options, rows)))
}

type TableRow = ReturnType<typeof peakTableRows>[number]

/** The plan's meter estimate in this unit, or a dash when the body has no figure in it. */
function estimateMixed(base: BarBase, limit: Limit, unit: PlanUnit): PlanBar {
	const figure = limitFigure(limit, unit)
	const mix = limitMix(limit, unit)
	return figure === null ? noBar(base, mix) : estimateBar(base, figure, limit, mix)
}

/** The plan's mixed bar: today's figure, with the models behind it named where we can. */
function mixedBar(
	row: TableRow,
	options: BarOptions,
	peak: TableRow[PeakWindowKey],
	limit: Limit | null,
	choice: ReturnType<typeof peakCellChoice>,
	rows: readonly UsageRow[],
): PlanBar {
	const unit = options.unit ?? "tokens"
	const base = {
		plan: row.plan,
		key: planKey(row.plan, row.tier?.name ?? null),
		planName: row.planName,
		tier: row.tier?.name ?? null,
		unit,
	}
	if (limit !== null) return estimateMixed(base, limit, unit)
	// A dollar figure is an estimate or nothing: the most we used has no price behind it.
	if (unit === "usd") return noBar(base, [])
	if (choice.kind === "collecting") return collectingBar(base, choice, [])
	const used = peak === null ? null : peakFigure(peak, unit)
	if (peak === null || used === null) return noBar(base, [])
	return {
		...noBar(base, usedMix(rows, row.plan)),
		kind: "fallback",
		tokens: used,
		derived: peak.derived === true,
	}
}

/** Every bar one plan has in a window: its mixed bar, marked when covered, and its own models. */
function barsFor(row: TableRow, options: BarOptions, rows: readonly UsageRow[]): PlanBar[] {
	const unit = options.unit ?? "tokens"
	const peak = row[options.window]
	const limit = row.limits?.[options.window] ?? null
	const choice = peakCellChoice(
		options.window,
		peak !== null,
		options.planSince[row.plan],
		options.day,
		MONTH_FROM_WEEK.has(row.plan),
	)
	const mixed = mixedBar(row, options, peak, limit, choice, rows)
	const byModel = limit?.byModel ?? []
	if (byModel.length === 0 || limit === null) return [mixed]
	const own = byModel.flatMap((entry) => modelBar(mixed, entry, unit) ?? [])
	if (own.length === 0) return [mixed]
	return [{ ...mixed, covered: coversPlan(limit, own, unit) }, ...own]
}
