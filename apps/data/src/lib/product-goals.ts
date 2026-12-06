import type { MetricId } from "../core/types"

/** One metric's goal: its target, target day and the label written under the progress bar. */
export type ProductGoal = {
	target: number | null
	by: string | null
	label: string | null
}

/** The two goals the owner has set; a metric with no target shows no bar. */
export const PRODUCT_GOALS: Record<MetricId, ProductGoal> = {
	weekly_people: {
		target: 10,
		by: "2026-12-31",
		label: "G1: 10 people a week by 31 Dec 2026",
	},
	github_stars: {
		target: 100,
		by: "2026-12-31",
		label: "G2: about 100 stars by 31 Dec 2026",
	},
	npm_weekly_downloads: { target: null, by: null, label: null },
	arr_usd_cents: { target: null, by: null, label: null },
	openjot_installs: { target: null, by: null, label: null },
	site_page_views: { target: null, by: null, label: null },
}
