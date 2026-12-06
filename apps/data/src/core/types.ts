import type { UsageRow } from "@trajectonomics/data-collector/types"

/** The six public product metrics, each stored once per UTC day. */
export type MetricId =
	| "weekly_people"
	| "github_stars"
	| "npm_weekly_downloads"
	| "arr_usd_cents"
	| "openjot_installs"
	| "site_page_views"

/** One figure the hourly tick measured for one of the six metrics, on its own day when it has one. */
export type ProductRow = { metric: MetricId; value: number; day?: string }

/** The quota windows a plan can publish. */
export type QuotaWindow = "five_hour" | "weekly" | "monthly"

/** One observed quota percentage for a plan window at a UTC hour. */
export type QuotaSample = {
	contributor: UsageRow["contributor"]
	plan: string
	window: QuotaWindow
	sampledAt: string
	usedPct: number
	resetsAt: string | null
}

/** The series the pilot publishes; community series arrive with the community work. */
export type Series = "measured-by-us"

/** An authenticated sender and the series its rows belong to. */
export type Principal = {
	contributorId: UsageRow["contributor"]
	series: Series
}

/** A validated ingest body, with the contributor taken from the key. */
export type IngestBatch = {
	contributorId: UsageRow["contributor"]
	series: Series
	usage: readonly UsageRow[]
	quota: readonly QuotaSample[]
}

/** The fields a rollup needs from a usage row. */
export type UsageForRollup = Pick<
	UsageRow,
	| "plan"
	| "model"
	| "hourUtc"
	| "granularity"
	| "tokensIn"
	| "tokensOut"
	| "cacheRead"
	| "cacheWrite"
	| "tokensTotal"
	| "requests"
	| "bestEffort"
>
