import { parseGithubStars, parseNpmDownloads, parsePolarArr } from "../core/product-query"
import type { MetricId } from "../core/types"
import type { Env } from "../env"
import { sourceValue } from "./source-value"

const GITHUB_URL = "https://api.github.com/repos/trajectonomics/trajectonomics"
const NPM_URL = "https://api.npmjs.org/downloads/point/last-week/@trajectonomics/cli"
const POLAR_URL = "https://api.polar.sh/v1/metrics/"

/** One figure a source measured, on its own UTC day when the source returns a history. */
export type ProductFigure = { day?: string; value: number }

/** One source's figures; null when the source is skipped, and a throw when it failed. */
export type ProductSource = {
	metric: MetricId
	load: () => Promise<readonly ProductFigure[] | null>
}

export async function githubStars(env: Env, fetchFn: typeof fetch): Promise<ProductFigure[]> {
	const headers: Record<string, string> = {
		"user-agent": "trajectonomics-data",
		accept: "application/vnd.github+json",
	}
	if (env.GITHUB_TOKEN !== undefined && env.GITHUB_TOKEN !== "") {
		headers["authorization"] = `Bearer ${env.GITHUB_TOKEN}`
	}
	const value = await sourceValue(fetchFn, GITHUB_URL, { headers }, parseGithubStars)
	return [{ value }]
}

export async function npm(fn: typeof fetch): Promise<ProductFigure[]> {
	const value = await sourceValue(fn, NPM_URL, {}, parseNpmDownloads)
	return [{ value }]
}

export async function polarArr(
	env: Env,
	fetchFn: typeof fetch,
	day: string,
): Promise<ProductFigure[] | null> {
	const key = env.POLAR_ACCESS_TOKEN
	if (key === undefined || key === "") {
		console.warn("data: product metric arr_usd_cents skipped (no Polar token)")
		return null
	}
	const url = `${POLAR_URL}?start_date=${day}&end_date=${day}&interval=day&metrics=annual_recurring_revenue`
	const init = { headers: { authorization: `Bearer ${key}` } }
	const value = await sourceValue(fetchFn, url, init, parsePolarArr)
	return [{ value }]
}
