import { isDateString } from "../core/rules"
import type { MetricId } from "../core/types"
import { absoluteTime } from "./freshness"
import { viewDate } from "./product-views"

export type { ProductPayload } from "../core/product-payload"

const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 })
const USD = new Intl.NumberFormat("en-US", {
	style: "currency",
	currency: "USD",
	maximumFractionDigits: 0,
})

/** The short label under a tile's number. */
export function metricLabel(metric: MetricId): string {
	switch (metric) {
		case "weekly_people":
			return "People using traj this week"
		case "github_stars":
			return "GitHub stars"
		case "npm_weekly_downloads":
			return "npm downloads, last 7 days"
		case "arr_usd_cents":
			return "Yearly recurring revenue"
		case "openjot_installs":
			return "OpenJot active installs (Android)"
		case "site_page_views":
			return "Website page views"
	}
}

/** The big number, or the honest empty state when nothing has been measured yet. */
export function metricFigure(metric: MetricId, value: number | null): string {
	if (value === null) return "Not measured yet"
	return metric === "arr_usd_cents" ? USD.format(value / 100) : WHOLE.format(value)
}

/** How far a figure fills its goal's bar, clamped to 0–1; null when the metric has no goal. */
export function progressFraction(value: number, target: number | null): number | null {
	if (target === null || target <= 0) return null
	return Math.min(1, Math.max(0, value / target))
}

/** Two decimals at most: enough for a hundred-point SVG, and short enough to read in the DOM. */
function round(value: number): number {
	return Math.round(value * 100) / 100
}

/** One sparkline: the line, the soft area under it, and the last point's place for its dot. */
export type Sparkline = { line: string; area: string; lastX: number; lastY: number }

/**
 * SVG geometry over the daily values, or null until at least two days are present. The line is inset
 * so its stroke is never clipped at the edge, and the area closes down to the chart's baseline.
 */
export function sparkline(
	daily: readonly { day: string; value: number }[],
	width = 100,
	height = 28,
	inset = 2,
): Sparkline | null {
	if (daily.length < 2) return null
	const values = daily.map((row) => row.value)
	const low = Math.min(...values)
	const span = Math.max(...values) - low
	const step = (width - inset * 2) / (daily.length - 1)
	const points = values.map((value, index) => {
		const x = index === values.length - 1 ? width - inset : inset + index * step
		const y =
			span === 0 ? height / 2 : height - inset - ((value - low) / span) * (height - inset * 2)
		return { x: round(x), y: round(y) }
	})
	const first = points[0]
	const last = points[points.length - 1]
	if (first === undefined || last === undefined) return null
	const line = points.map((point) => `${point.x},${point.y}`).join(" ")
	const middle = points
		.slice(1)
		.map((point) => `L ${point.x} ${point.y}`)
		.join(" ")
	const area = `M ${first.x} ${height} L ${first.x} ${first.y} ${middle} L ${last.x} ${height} Z`
	return { line, area, lastX: last.x, lastY: last.y }
}

/** The sparkline's polyline points alone, or null until at least two days are present. */
export function sparklinePoints(daily: readonly { day: string; value: number }[]): string | null {
	return sparkline(daily)?.line ?? null
}

/** The as-of line under a tile, from that metric's own fetch time. */
export function asOfLabel(fetchedAt: string | null): string | null {
	if (fetchedAt === null) return null
	const at = absoluteTime(fetchedAt)
	return at === null ? null : `as of ${at}`
}

/** The report-day line under a lagged Play report tile, instead of its fetch time. */
export function reportDayLabel(day: string | null): string | null {
	if (day === null || !isDateString(day)) return null
	return `Play report for ${viewDate(day)}`
}
