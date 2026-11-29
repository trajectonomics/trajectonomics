import { z } from "zod"

/** The lowercase form of a random install id. Nothing else is ever quoted into the SQL. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * Parses a comma-separated secret into lowercase UUIDs. Nothing is quoted into the query unless
 * every item is valid: an empty or partly invalid list returns null, so the exclusion fails closed
 * instead of silently dropping a bad item and under-excluding an owner's machine.
 */
export function parseExcludedIdsStrict(raw: string | undefined): string[] | null {
	if (raw === undefined || raw.trim() === "") return null
	const items = raw.split(",").map((item) => item.trim().toLowerCase())
	return items.every((item) => UUID.test(item)) ? items : null
}

/**
 * The G1 query: distinct ids that ran `traj` on at least two UTC days in 35 days, and at least once
 * in the last 7. The outer query returns a count only; no id is selected into the result.
 */
export function weeklyPeopleQuery(excludedIds: readonly string[]): string {
	const ids = excludedIds.filter((id) => UUID.test(id))
	const exclusion =
		ids.length === 0
			? ""
			: `\n    AND distinct_id NOT IN (${ids.map((id) => `'${id}'`).join(", ")})`
	return `SELECT count() AS people FROM (
  SELECT distinct_id
  FROM events
  WHERE event = 'traj_command_run'
    AND timestamp >= now() - INTERVAL 35 DAY${exclusion}
  GROUP BY distinct_id
  HAVING uniq(toDate(timestamp)) >= 2
     AND max(timestamp) >= now() - INTERVAL 7 DAY
)`
}

/** Only finite, non-negative integers are figures; everything else is a malformed source. */
function whole(value: unknown): number | null {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null
}

const POSTHOG = z.object({ results: z.array(z.array(z.unknown())) })

/** The first cell of the first row of a HogQL result, or null for a malformed body. */
export function parsePosthogCount(json: unknown): number | null {
	const parsed = POSTHOG.safeParse(json)
	if (!parsed.success) return null
	const row = parsed.data.results[0]
	return row === undefined ? null : whole(row[0])
}

const GITHUB = z.object({ stargazers_count: z.unknown() })

/** The stargazers count of the repository response, or null for a malformed body. */
export function parseGithubStars(json: unknown): number | null {
	const parsed = GITHUB.safeParse(json)
	return parsed.success ? whole(parsed.data.stargazers_count) : null
}

const NPM = z.object({ downloads: z.unknown() })

/** The last-week download count of the npm response, or null for a malformed body. */
export function parseNpmDownloads(json: unknown): number | null {
	const parsed = NPM.safeParse(json)
	return parsed.success ? whole(parsed.data.downloads) : null
}

const POLAR = z.object({
	periods: z.array(z.object({ annual_recurring_revenue: z.unknown() })),
})

/** Polar's own ARR in integer cents from the last period; null in that field means zero. */
export function parsePolarArr(json: unknown): number | null {
	const parsed = POLAR.safeParse(json)
	if (!parsed.success) return null
	const period = parsed.data.periods.at(-1)
	if (period === undefined) return null
	return period.annual_recurring_revenue === null ? 0 : whole(period.annual_recurring_revenue)
}
