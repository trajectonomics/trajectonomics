import { describe, expect, test } from "bun:test"
import { PRODUCT_METRIC_IDS, productPayload, productSinceDay } from "./product-payload"

const TODAY = "2026-11-25"
const FETCHED = "2026-11-25T12:00:00.000Z"

function row(day: string, metric: string, value: number, fetchedAt = FETCHED) {
	return { day, metric, value, fetched_at: fetchedAt }
}

describe("productPayload", () => {
	test("carries all six ids with a null latest and no days when nothing is stored", () => {
		const body = productPayload([], TODAY)
		expect(Object.keys(body.metrics).sort()).toEqual([...PRODUCT_METRIC_IDS].sort())
		expect(PRODUCT_METRIC_IDS).toHaveLength(6)
		expect(body.metrics.openjot_installs).toEqual({ latest: null, daily: [] })
		for (const metric of Object.values(body.metrics)) {
			expect(metric).toEqual({ latest: null, daily: [] })
		}
	})

	test("sorts daily ascending and takes the newest row as latest", () => {
		const body = productPayload(
			[
				row("2026-11-24", "weekly_people", 4, "2026-11-24T09:00:00.000Z"),
				row("2026-11-23", "weekly_people", 3, "2026-11-23T09:00:00.000Z"),
				row(TODAY, "github_stars", 12),
			],
			TODAY,
		)
		expect(body.metrics.weekly_people.daily).toEqual([
			{ day: "2026-11-23", value: 3 },
			{ day: "2026-11-24", value: 4 },
		])
		expect(body.metrics.weekly_people.latest).toEqual({
			day: "2026-11-24",
			value: 4,
			fetchedAt: "2026-11-24T09:00:00.000Z",
		})
		expect(body.metrics.github_stars.latest).toEqual({
			day: TODAY,
			value: 12,
			fetchedAt: FETCHED,
		})
	})

	test("caps the daily series at 90 days and drops a future day", () => {
		const end = Date.parse(`${TODAY}T00:00:00.000Z`)
		const days = Array.from({ length: 100 }, (_, index) =>
			new Date(end - (99 - index) * 86_400_000).toISOString().slice(0, 10),
		)
		const rows = days.map((day) => row(day, "npm_weekly_downloads", 1))
		rows.push(row("2026-11-26", "npm_weekly_downloads", 99))
		const body = productPayload(rows, TODAY)
		const metric = body.metrics.npm_weekly_downloads
		expect(metric.daily).toHaveLength(90)
		expect(metric.daily[0]?.day).toBe(productSinceDay(TODAY))
		expect(metric.daily.at(-1)?.day).toBe(TODAY)
		expect(metric.latest?.value).toBe(1)
	})
})
