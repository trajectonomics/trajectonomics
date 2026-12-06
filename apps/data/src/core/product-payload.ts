import { addDays } from "./rules"
import type { MetricId } from "./types"

/** The five grid tiles, in the order the page shows them. */
export const PRODUCT_TILE_IDS: readonly MetricId[] = [
	"weekly_people",
	"github_stars",
	"npm_weekly_downloads",
	"arr_usd_cents",
	"openjot_installs",
]

/** Every id the read serves, the five tiles and the full-width page-view tile after them. */
export const PRODUCT_METRIC_IDS: readonly MetricId[] = [...PRODUCT_TILE_IDS, "site_page_views"]

/** The most UTC days the product read serves, including the day in view. */
export const PRODUCT_DAYS = 90

/** One stored daily aggregate. No id and no detail ever leaves the Worker. */
export type ProductDbRow = {
	day: string
	metric: string
	value: number
	fetched_at: string
}

export type ProductLatest = { day: string; value: number; fetchedAt: string }

/** One metric's newest row and its ascending daily series. */
export type ProductMetricPayload = {
	latest: ProductLatest | null
	daily: { day: string; value: number }[]
}

/** The body of the product API: all six ids, even the ones with no rows yet. */
export type ProductPayload = { metrics: Record<MetricId, ProductMetricPayload> }

/** The first UTC day a product read reaches. */
export function productSinceDay(today: string): string {
	return addDays(today, -(PRODUCT_DAYS - 1))
}

/** Shapes daily rows into the six aggregates the public read serves, with no rows outside the window. */
export function productPayload(rows: readonly ProductDbRow[], today: string): ProductPayload {
	const metrics = {} as Record<MetricId, ProductMetricPayload>
	for (const id of PRODUCT_METRIC_IDS) metrics[id] = { latest: null, daily: [] }
	const since = productSinceDay(today)
	const inWindow = rows.filter((row) => row.day >= since && row.day <= today)
	for (const id of PRODUCT_METRIC_IDS) {
		const mine = inWindow
			.filter((row) => row.metric === id)
			.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
		metrics[id].daily = mine.map((row) => ({ day: row.day, value: row.value }))
		const last = mine.at(-1)
		if (last !== undefined) {
			metrics[id].latest = { day: last.day, value: last.value, fetchedAt: last.fetched_at }
		}
	}
	return { metrics }
}
