import type { MetricId } from "../core/types"

/** The small line icons the product page draws: one per metric, one per counting step, sent or not. */
export type ProductIconName =
	| "people"
	| "star"
	| "download"
	| "dollar"
	| "phone"
	| "eye"
	| "calendar"
	| "week"
	| "machine"
	| "check"
	| "cross"

/** Each tile's icon, beside its label. */
export const METRIC_ICONS: Record<MetricId, ProductIconName> = {
	weekly_people: "people",
	github_stars: "star",
	npm_weekly_downloads: "download",
	arr_usd_cents: "dollar",
	openjot_installs: "phone",
	site_page_views: "eye",
}

/** The three steps of the people rule, left to right. */
export const COUNT_STEP_ICONS: readonly ProductIconName[] = ["calendar", "week", "machine"]
