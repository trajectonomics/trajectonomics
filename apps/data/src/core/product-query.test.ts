import { describe, expect, test } from "bun:test"
import {
	PAGE_VIEWS_QUERY,
	parseGithubStars,
	parseNpmDownloads,
	parsePolarArr,
	parsePosthogCount,
	parsePosthogPageViews,
	weeklyPeopleQuery,
} from "./product-query"

/** Synthetic ids, hand-written; none identifies an install. */
const ID_A = "11111111-1111-4111-8111-111111111111"
const ID_B = "22222222-2222-4222-8222-222222222222"
const HOSTILE = "x') OR 1=1 --"

describe("weeklyPeopleQuery", () => {
	test("omits the exclusion when no ids are given", () => {
		const sql = weeklyPeopleQuery([])
		expect(sql.startsWith("SELECT count() AS people FROM (")).toBe(true)
		expect(sql).not.toContain("NOT IN")
		expect(sql).toContain("event = 'traj_command_run'")
		expect(sql).toContain("INTERVAL 35 DAY")
		expect(sql).toContain("uniq(toDate(timestamp)) >= 2")
		expect(sql).toContain("INTERVAL 7 DAY")
	})

	test("quotes two ids and never a hostile item", () => {
		const sql = weeklyPeopleQuery([ID_A, ID_B, HOSTILE])
		expect(sql).toContain(`'${ID_A}', '${ID_B}'`)
		expect(sql).not.toContain("OR 1=1")
	})
})

describe("the response parsers", () => {
	test("PostHog reads the first cell of the first row", () => {
		expect(parsePosthogCount({ results: [[7], [99]] })).toBe(7)
	})

	test("PostHog rejects a malformed body or a non-integer figure", () => {
		expect(parsePosthogCount({})).toBeNull()
		expect(parsePosthogCount({ results: "no" })).toBeNull()
		expect(parsePosthogCount({ results: [] })).toBeNull()
		expect(parsePosthogCount({ results: [[-1]] })).toBeNull()
		expect(parsePosthogCount({ results: [[1.5]] })).toBeNull()
	})

	test("GitHub reads the stargazers count", () => {
		expect(parseGithubStars({ stargazers_count: 42 })).toBe(42)
	})

	test("GitHub rejects a malformed body or a bad count", () => {
		expect(parseGithubStars("no")).toBeNull()
		expect(parseGithubStars({ stargazers_count: -2 })).toBeNull()
		expect(parseGithubStars({ stargazers_count: 2.5 })).toBeNull()
	})

	test("npm reads the last-week downloads", () => {
		expect(parseNpmDownloads({ downloads: 1234 })).toBe(1234)
	})

	test("npm rejects a malformed body or a bad count", () => {
		expect(parseNpmDownloads({})).toBeNull()
		expect(parseNpmDownloads({ downloads: -1 })).toBeNull()
		expect(parseNpmDownloads({ downloads: 1.5 })).toBeNull()
	})

	test("Polar reads the last period's own ARR in cents", () => {
		expect(
			parsePolarArr({
				periods: [{ annual_recurring_revenue: 100 }, { annual_recurring_revenue: 120_000 }],
			}),
		).toBe(120_000)
	})

	test("Polar's null ARR means zero", () => {
		expect(parsePolarArr({ periods: [{ annual_recurring_revenue: null }] })).toBe(0)
	})

	test("Polar rounds a finite non-negative figure to integer cents", () => {
		expect(parsePolarArr({ periods: [{ annual_recurring_revenue: 10.4 }] })).toBe(10)
		expect(parsePolarArr({ periods: [{ annual_recurring_revenue: 10.5 }] })).toBe(11)
	})

	test("Polar rejects a malformed body or a bad figure", () => {
		expect(parsePolarArr({})).toBeNull()
		expect(parsePolarArr({ periods: [] })).toBeNull()
		expect(parsePolarArr({ periods: [{ annual_recurring_revenue: -1 }] })).toBeNull()
		expect(parsePolarArr({ periods: [{ annual_recurring_revenue: "-1" }] })).toBeNull()
		expect(parsePolarArr({ periods: [{ annual_recurring_revenue: Number.NaN }] })).toBeNull()
		expect(
			parsePolarArr({ periods: [{ annual_recurring_revenue: Number.POSITIVE_INFINITY }] }),
		).toBeNull()
	})
})

describe("the page-view query and parser", () => {
	test("the query counts page views by UTC day over the three surfaces", () => {
		expect(PAGE_VIEWS_QUERY).toContain("event = '$pageview'")
		expect(PAGE_VIEWS_QUERY).toContain("properties.surface IN ('site', 'docs', 'blog')")
		expect(PAGE_VIEWS_QUERY).toContain("toTimeZone(timestamp, 'UTC')")
		expect(PAGE_VIEWS_QUERY).toContain("count() AS views")
		expect(PAGE_VIEWS_QUERY).toContain("+ INTERVAL 1 DAY")
	})

	test("keeps every returned day and fills missing days to today with zero", () => {
		expect(
			parsePosthogPageViews(
				{
					results: [
						["2026-11-20", 3],
						["2026-11-22", 5],
						["2026-11-24", 0],
					],
				},
				"2026-11-25",
			),
		).toEqual([
			{ day: "2026-11-20", value: 3 },
			{ day: "2026-11-21", value: 0 },
			{ day: "2026-11-22", value: 5 },
			{ day: "2026-11-23", value: 0 },
			{ day: "2026-11-24", value: 0 },
			{ day: "2026-11-25", value: 0 },
		])
	})

	test("sorts rows and never fills a day before the first one", () => {
		expect(
			parsePosthogPageViews(
				{
					results: [
						["2026-11-20", 3],
						["2026-11-18", 1],
					],
				},
				"2026-11-20",
			),
		).toEqual([
			{ day: "2026-11-18", value: 1 },
			{ day: "2026-11-19", value: 0 },
			{ day: "2026-11-20", value: 3 },
		])
	})

	test("treats an empty result as no measurement", () => {
		expect(parsePosthogPageViews({ results: [] }, "2026-11-25")).toBeNull()
	})

	test("drops a future-dated row and keeps the measured days", () => {
		const results = [
			["2026-11-24", 2],
			["2026-11-26", 9],
		]
		expect(parsePosthogPageViews({ results }, "2026-11-25")).toEqual([
			{ day: "2026-11-24", value: 2 },
			{ day: "2026-11-25", value: 0 },
		])
		expect(parsePosthogPageViews({ results: [["2026-11-26", 1]] }, "2026-11-25")).toBeNull()
	})

	test("rejects a malformed body, a bad day or a bad count", () => {
		expect(parsePosthogPageViews({}, "2026-11-25")).toBeNull()
		expect(parsePosthogPageViews({ results: [[7]] }, "2026-11-25")).toBeNull()
		expect(parsePosthogPageViews({ results: [["2026-02-30", 1]] }, "2026-11-25")).toBeNull()
		expect(parsePosthogPageViews({ results: [["2026-11-20", -1]] }, "2026-11-25")).toBeNull()
		expect(parsePosthogPageViews({ results: [["2026-11-20", 1.5]] }, "2026-11-25")).toBeNull()
		expect(parsePosthogPageViews({ results: [["2026-11-20", "3"]] }, "2026-11-25")).toBeNull()
	})
})
