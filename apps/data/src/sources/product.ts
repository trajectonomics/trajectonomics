import {
	parseExcludedIds,
	parseGithubStars,
	parseNpmDownloads,
	parsePolarArr,
	parsePosthogCount,
	weeklyPeopleQuery,
} from "../core/product-query"
import type { MetricId, ProductRow } from "../core/types"
import type { Env } from "../env"

const POSTHOG_URL = "https://eu.posthog.com/api/projects/268299/query/"
const GITHUB_URL = "https://api.github.com/repos/trajectonomics/trajectonomics"
const NPM_URL = "https://api.npmjs.org/downloads/point/last-week/@trajectonomics/cli"
const POLAR_URL = "https://api.polar.sh/v1/metrics/"

class SourceFailure extends Error {
	constructor(readonly status: number) {
		super(`HTTP ${status}`)
	}
}

async function sourceValue(
	fetchFn: typeof fetch,
	url: string,
	init: RequestInit,
	parse: (json: unknown) => number | null,
): Promise<number> {
	const response = await fetchFn(url, { ...init, redirect: "manual" })
	if (!response.ok) throw new SourceFailure(response.status)
	const value = parse(await response.json())
	if (value === null) throw new SourceFailure(response.status)
	return value
}

function warnFailure(metric: MetricId, error: unknown): void {
	const status = error instanceof SourceFailure ? ` (HTTP ${error.status})` : ""
	console.warn(`data: product metric ${metric} failed${status}`)
}

async function weeklyPeople(env: Env, fetchFn: typeof fetch): Promise<number | null> {
	const key = env.POSTHOG_PERSONAL_API_KEY
	if (key === undefined || key === "") {
		console.warn("data: product metric weekly_people skipped (no PostHog key)")
		return null
	}
	const query = weeklyPeopleQuery(parseExcludedIds(env.OWNER_TELEMETRY_IDS))
	const init: RequestInit = {
		method: "POST",
		headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
		body: JSON.stringify({ query: { kind: "HogQLQuery", query } }),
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
