import { z } from "zod"
import { isDateString, nextDay } from "./rules"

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

/**
 * The G3 query: one page view count per UTC day for the Site, the docs and the blog, back 89 days.
 * It returns days and counts only, never a person or an id.
 */
export const PAGE_VIEWS_QUERY =
	"SELECT toString(toDate(toTimeZone(timestamp, 'UTC'))) AS day, count() AS views FROM events WHERE event = '$pageview' AND properties.surface IN ('site', 'docs', 'blog') AND timestamp >= toStartOfDay(toTimeZone(now(), 'UTC')) - INTERVAL 89 DAY AND timestamp < toStartOfDay(toTimeZone(now(), 'UTC')) + INTERVAL 1 DAY GROUP BY day ORDER BY day LIMIT 100"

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

/**
 * A daily page-view series from the G3 query. Every row must be a real UTC day and a whole count, or
 * the whole body is malformed. A row dated after the tick's day is dropped, not fatal: anyone can send
 * an event with the public key and a future time, and that must not stop the count. The days from the
 * first returned day to the tick's day are filled with 0, never a day before the first one: a quiet day is a real
 * zero once the surface has been measured.
 */
export function parsePosthogPageViews(
	json: unknown,
	today: string,
): { day: string; value: number }[] | null {
	const parsed = POSTHOG.safeParse(json)
	if (!parsed.success) return null
	const rows = parsed.data.results
	if (rows.length === 0) return null
	const counts = new Map<string, number>()
	for (const row of rows) {
		const entry = pageViewRow(row)
		if (entry === null) return null
		if (entry.day <= today) counts.set(entry.day, entry.value)
	}
	const first = [...counts.keys()].sort()[0]
	if (first === undefined) return null
	return fillPageViewDays(first, today, counts)
}

/** One page-view row, or null when its day or count is not a figure the read can serve. */
function pageViewRow(row: readonly unknown[]): { day: string; value: number } | null {
	const day = row[0]
	const value = row.length < 2 ? null : whole(row[1])
	if (typeof day !== "string" || !isDateString(day) || value === null) return null
	return { day, value }
}

/** Every day from the first measured one to today, with an unmeasured day kept as a real zero. */
function fillPageViewDays(
	first: string,
	today: string,
	counts: ReadonlyMap<string, number>,
): { day: string; value: number }[] {
	const series: { day: string; value: number }[] = []
	for (let day = first; day <= today; day = nextDay(day)) {
		series.push({ day, value: counts.get(day) ?? 0 })
	}
	return series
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

/**
 * Polar's own ARR in integer cents from the last period. The schema types the figure as a number,
 * which can carry cents, so a finite non-negative one is rounded; null means zero.
 */
export function parsePolarArr(json: unknown): number | null {
	const parsed = POLAR.safeParse(json)
	if (!parsed.success) return null
	const period = parsed.data.periods.at(-1)
	if (period === undefined) return null
	const value = period.annual_recurring_revenue
	if (value === null) return 0
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null
	const cents = Math.round(value)
	return Number.isSafeInteger(cents) ? cents : null
}
