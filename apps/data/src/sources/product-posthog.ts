import {
	PAGE_VIEWS_QUERY,
	parseExcludedIdsStrict,
	parsePosthogCount,
	parsePosthogPageViews,
	weeklyPeopleQuery,
} from "../core/product-query"
import type { Env } from "../env"
import type { ProductFigure } from "./product-feeds"
import { sourceValue } from "./source-value"

const POSTHOG_URL = "https://eu.posthog.com/api/projects/268299/query/"

function posthogQuery(key: string, query: string): RequestInit {
	return {
		method: "POST",
		headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
		body: JSON.stringify({ query: { kind: "HogQLQuery", query }, refresh: "force_blocking" }),
	}
}

export async function weeklyPeople(
	env: Env,
	fetchFn: typeof fetch,
): Promise<ProductFigure[] | null> {
	const key = env.POSTHOG_PERSONAL_API_KEY
	if (key === undefined || key === "") {
		console.warn("data: product metric weekly_people skipped (no PostHog key)")
		return null
	}
	const excluded = parseExcludedIdsStrict(env.OWNER_TELEMETRY_IDS)
	if (excluded === null) {
		console.warn("data: product metric weekly_people skipped (owner ids missing or invalid)")
		return null
	}
	const value = await sourceValue(
		fetchFn,
		POSTHOG_URL,
		posthogQuery(key, weeklyPeopleQuery(excluded)),
		parsePosthogCount,
	)
	return [{ value }]
}

export async function sitePageViews(
	env: Env,
	fetchFn: typeof fetch,
	today: string,
): Promise<ProductFigure[] | null> {
	const key = env.POSTHOG_PERSONAL_API_KEY
	if (key === undefined || key === "") {
		console.warn("data: product metric site_page_views skipped (no PostHog key)")
		return null
	}
	return await sourceValue(fetchFn, POSTHOG_URL, posthogQuery(key, PAGE_VIEWS_QUERY), (json) =>
		parsePosthogPageViews(json, today),
	)
}
