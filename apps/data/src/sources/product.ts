import {
	parseExcludedIdsStrict,
	parseGithubStars,
	parseNpmDownloads,
	parsePolarArr,
	parsePosthogCount,
	weeklyPeopleQuery,
} from "../core/product-query"
import type { MetricId, ProductRow } from "../core/types"
import type { Env } from "../env"
import { sourceValue, warnFailure } from "./source-value"

const POSTHOG_URL = "https://eu.posthog.com/api/projects/268299/query/"
const GITHUB_URL = "https://api.github.com/repos/trajectonomics/trajectonomics"
const NPM_URL = "https://api.npmjs.org/downloads/point/last-week/@trajectonomics/cli"
const POLAR_URL = "https://api.polar.sh/v1/metrics/"

async function weeklyPeople(env: Env, fetchFn: typeof fetch): Promise<number | null> {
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
	const query = weeklyPeopleQuery(excluded)
	const init: RequestInit = {
		method: "POST",
		headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
		body: JSON.stringify({ query: { kind: "HogQLQuery", query }, refresh: "force_blocking" }),
	}
	return await sourceValue(fetchFn, POSTHOG_URL, init, parsePosthogCount)
}

async function githubStars(env: Env, fetchFn: typeof fetch): Promise<number> {
	const headers: Record<string, string> = {
		"user-agent": "trajectonomics-data",
		accept: "application/vnd.github+json",
	}
	if (env.GITHUB_TOKEN !== undefined && env.GITHUB_TOKEN !== "") {
		headers["authorization"] = `Bearer ${env.GITHUB_TOKEN}`
	}
	return await sourceValue(fetchFn, GITHUB_URL, { headers }, parseGithubStars)
}

const npm = (fn: typeof fetch): Promise<number> => sourceValue(fn, NPM_URL, {}, parseNpmDownloads)

async function polarArr(env: Env, fetchFn: typeof fetch, day: string): Promise<number | null> {
	const key = env.POLAR_ACCESS_TOKEN
	if (key === undefined || key === "") {
		console.warn("data: product metric arr_usd_cents skipped (no Polar token)")
		return null
	}
	const url = `${POLAR_URL}?start_date=${day}&end_date=${day}&interval=day&metrics=annual_recurring_revenue`
	const init = { headers: { authorization: `Bearer ${key}` } }
	return await sourceValue(fetchFn, url, init, parsePolarArr)
}

/**
 * Pulls the four daily product metrics in parallel, each through a 10-second bounded fetch. A
 * source that fails or is skipped is left out, so its last good row keeps standing; the other
 * metrics are written normally. Returns one row per measured metric for the UTC day of `nowMs`.
 */
export async function fetchProductMetrics(
	env: Env,
	fetchFn: typeof fetch,
	nowMs: number,
): Promise<ProductRow[]> {
	const day = new Date(nowMs).toISOString().slice(0, 10)
	const sources: readonly { metric: MetricId; load: () => Promise<number | null> }[] = [
		{ metric: "weekly_people", load: () => weeklyPeople(env, fetchFn) },
		{ metric: "github_stars", load: () => githubStars(env, fetchFn) },
		{ metric: "npm_weekly_downloads", load: () => npm(fetchFn) },
		{ metric: "arr_usd_cents", load: () => polarArr(env, fetchFn, day) },
	]
	const settled = await Promise.allSettled(sources.map((source) => source.load()))
	const rows: ProductRow[] = []
	for (const [index, result] of settled.entries()) {
		const source = sources[index]
		if (source === undefined || result === undefined) continue
		if (result.status === "rejected") warnFailure(source.metric, result.reason)
		else if (result.value !== null) rows.push({ metric: source.metric, value: result.value })
	}
	return rows
}
