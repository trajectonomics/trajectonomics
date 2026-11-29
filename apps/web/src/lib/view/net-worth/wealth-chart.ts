/**
 * Pure geometry for the net-worth chart: stacked bands, the net line, an x axis in days and the two rules.
 * The x axis is days, so history's month-ends sit close together and the plan's year-ends spread out at their
 * true distance. Nothing here is a figure a person reads (web ADR 0002).
 */
import { dayNumber } from "../../chart/date-position"
import { linearScale } from "../../chart/scale"
import { stackSpans } from "../../chart/stack"
import { wealthArea, wealthDomain, wealthMarkWithin, wealthRuns } from "./wealth-geometry"
import type { WealthBand, WealthTone } from "./wealth-groups"
import { wealthNet, wealthTicks } from "./wealth-line"
import type { WealthColumn } from "./wealth-points"

/** The room around the plot: the top holds the answer figure clear of the line, the bottom the month labels. */
export const WEALTH_MARGIN = { top: 60, right: 12, bottom: 26, left: 12 } as const

/** One band's drawn area, split so the plan part can be painted as projected. */
export interface WealthBandArea {
	readonly key: string
	readonly label: string
	readonly tone: WealthTone
	readonly history: string
	readonly plan: string
}

/** Everything the SVG shell needs, all in pixels. */
export interface WealthLayout {
	readonly bands: readonly WealthBandArea[]
	/** The solid net line over history. */
	readonly netPath: string
	/** The dashed net line over the plan. */
	readonly planNetPath: string
	readonly ticks: readonly { readonly label: string; readonly x: number }[]
	readonly joinX: number | null
	readonly markerX: number | null
	readonly zeroY: number
}

/** Lay out the chart in a box of `width` by `height` pixels, with a rule at the viewing date `marked`. */
export function wealthLayout(
	columns: readonly WealthColumn[],
	groups: readonly WealthBand[],
	width: number,
	height: number,
	marked: string | null,
): WealthLayout {
	const days = columns.map((column) => dayNumber(column.date))
	const firstDay = Math.min(...days)
	const lastDay = Math.max(...days)
	const x = (date: string) =>
		linearScale(
			{ min: firstDay, max: lastDay },
			{ from: WEALTH_MARGIN.left, to: width - WEALTH_MARGIN.right },
		)(dayNumber(date))
	const spans = stackSpans(groups.map((group) => group.values))
	const y = linearScale(wealthDomain(spans, columns), {
		from: height - WEALTH_MARGIN.bottom,
		to: WEALTH_MARGIN.top,
	})
	const bands = groups.map((group, index) => {
		const row = spans[index] ?? []
		const paths: Record<WealthColumn["kind"], string[]> = { history: [], plan: [] }
		for (const run of wealthRuns(columns, row)) {
			const kind = columns[run.at(-1) ?? 0]?.kind ?? "history"
			paths[kind].push(wealthArea(run, columns, row, x, y))
		}
		return {
			key: group.key,
			label: group.label,
			tone: group.tone,
			history: paths.history.join(" "),
			plan: paths.plan.join(" "),
		}
	})
	const join = columns.findLast((column) => column.kind === "history")
	const hasPlan = columns.some((column) => column.kind === "plan")
	return {
		bands,
		netPath: wealthNet(columns, "history", x, y),
		planNetPath: wealthNet(columns, "plan", x, y),
		ticks: wealthTicks(columns, x),
		joinX: join !== undefined && hasPlan ? x(join.date) : null,
		markerX: marked !== null && wealthMarkWithin(marked, firstDay, lastDay) ? x(marked) : null,
		zeroY: y(0),
	}
}
