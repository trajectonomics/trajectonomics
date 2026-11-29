import { describe, expect, test } from "bun:test"
import {
	parseExcludedIds,
	parseGithubStars,
	parseNpmDownloads,
	parsePolarArr,
	parsePosthogCount,
	weeklyPeopleQuery,
} from "./product-query"

/** Synthetic ids, hand-written; none identifies an install. */
const ID_A = "11111111-1111-4111-8111-111111111111"
const ID_B = "22222222-2222-4222-8222-222222222222"
const HOSTILE = "x') OR 1=1 --"

describe("parseExcludedIds", () => {
	test("keeps nothing when the secret is absent", () => {
		expect(parseExcludedIds(undefined)).toEqual([])
	})

	test("lowercases and trims mixed-case ids", () => {
		expect(parseExcludedIds(` ${ID_A.toUpperCase()} , ${ID_B} `)).toEqual([ID_A, ID_B])
	})

	test("drops a hostile item and keeps only the valid id", () => {
		expect(parseExcludedIds(`${ID_A},${HOSTILE},not-an-id`)).toEqual([ID_A])
	})
})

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

	test("Polar rejects a malformed body or a bad figure", () => {
		expect(parsePolarArr({})).toBeNull()
		expect(parsePolarArr({ periods: [] })).toBeNull()
		expect(parsePolarArr({ periods: [{ annual_recurring_revenue: -1 }] })).toBeNull()
		expect(parsePolarArr({ periods: [{ annual_recurring_revenue: 10.5 }] })).toBeNull()
	})
})
