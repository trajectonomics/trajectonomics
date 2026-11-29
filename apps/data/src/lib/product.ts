import type { MetricId } from "../core/types"
import { absoluteTime } from "./freshness"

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

/** SVG polyline points over the daily values, or null until at least two days are present. */
export function sparklinePoints(
	daily: readonly { day: string; value: number }[],
	width = 100,
	height = 28,
): string | null {
	if (daily.length < 2) return null
	const values = daily.map((row) => row.value)
	const low = Math.min(...values)
	const span = Math.max(...values) - low
	const step = width / (daily.length - 1)
	return values
		.map((value, index) => {
			const y = span === 0 ? height / 2 : height - ((value - low) / span) * height
			return `${index * step},${y}`
		})
		.join(" ")
}

/** The as-of line under a tile, from that metric's own fetch time. */
export function asOfLabel(fetchedAt: string | null): string | null {
	if (fetchedAt === null) return null
	const at = absoluteTime(fetchedAt)
	return at === null ? null : `as of ${at}`
}
