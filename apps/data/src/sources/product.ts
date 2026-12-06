import type { MetricId, ProductRow } from "../core/types"
import type { Env } from "../env"
import { githubStars, npm, type ProductFigure, type ProductSource, polarArr } from "./product-feeds"
import { openjotInstalls } from "./product-play"
import { sitePageViews, weeklyPeople } from "./product-posthog"
import { warnFailure } from "./source-value"

/** A source's figures as stored rows; a history keeps each figure's own day. */
function toRows(metric: MetricId, figures: readonly ProductFigure[]): ProductRow[] {
	return figures.map((figure) =>
		figure.day === undefined
			? { metric, value: figure.value }
			: { metric, day: figure.day, value: figure.value },
	)
}

/**
 * Pulls the six daily product metrics in parallel, each through a 10-second bounded fetch. A
 * source that fails or is skipped is left out, so its last good row keeps standing; the other
 * metrics are written normally. Page views and Play installs arrive as dated histories, so one
 * tick backfills their series on each row's own UTC day in the same batch.
 */
export async function fetchProductMetrics(
	env: Env,
	fetchFn: typeof fetch,
	nowMs: number,
): Promise<ProductRow[]> {
	const day = new Date(nowMs).toISOString().slice(0, 10)
	const sources: readonly ProductSource[] = [
		{ metric: "weekly_people", load: () => weeklyPeople(env, fetchFn) },
		{ metric: "github_stars", load: () => githubStars(env, fetchFn) },
		{ metric: "npm_weekly_downloads", load: () => npm(fetchFn) },
		{ metric: "arr_usd_cents", load: () => polarArr(env, fetchFn, day) },
		{ metric: "openjot_installs", load: () => openjotInstalls(env, fetchFn, nowMs) },
		{ metric: "site_page_views", load: () => sitePageViews(env, fetchFn, day) },
	]
	const settled = await Promise.allSettled(sources.map((source) => source.load()))
	const rows: ProductRow[] = []
	for (const [index, result] of settled.entries()) {
		const source = sources[index]
		if (source === undefined || result === undefined) continue
		if (result.status === "rejected") {
			warnFailure(source.metric, result.reason)
		} else if (result.value !== null) {
			rows.push(...toRows(source.metric, result.value))
		}
	}
	return rows
}
