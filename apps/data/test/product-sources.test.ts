import { describe, expect, spyOn, test } from "bun:test"
import { fetchProductMetrics } from "../src/sources/product"
import { NOW_MS } from "./support/fixtures"
import {
	fakeFetch,
	OTHER_OWNER_ID,
	OWNER_ID,
	PAGE_VIEW_DAYS,
	PLAY_INSTALLS_DAYS,
	testEnv,
	warnings,
} from "./support/product-sources"

describe("fetchProductMetrics", () => {
	test("keeps the other five when one source fails", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {})
		try {
			const rows = await fetchProductMetrics(
				testEnv(),
				fakeFetch("https://api.github.com").fn,
				NOW_MS,
			)
			expect([...new Set(rows.map((row) => row.metric))].sort()).toEqual([
				"arr_usd_cents",
				"npm_weekly_downloads",
				"openjot_installs",
				"site_page_views",
				"weekly_people",
			])
			const messages = warnings(warn)
			expect(messages.some((message) => message.includes("github_stars"))).toBe(true)
			expect(messages.some((message) => message.includes("HTTP 503"))).toBe(true)
			expect(messages.some((message) => message.includes("synthetic-posthog-key"))).toBe(false)
		} finally {
			warn.mockRestore()
		}
	})

	test("skips ARR when the Polar token is missing", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {})
		try {
			const { fn, calls } = fakeFetch()
			const env = testEnv()
			delete env.POLAR_ACCESS_TOKEN
			const rows = await fetchProductMetrics(env, fn, NOW_MS)
			expect(rows.map((row) => row.metric)).not.toContain("arr_usd_cents")
			expect(rows).toHaveLength(8)
			expect(calls.some((call) => call.url.startsWith("https://api.polar.sh"))).toBe(false)
			expect(warnings(warn).some((message) => message.includes("arr_usd_cents"))).toBe(true)
		} finally {
			warn.mockRestore()
		}
	})

	test("skips the people metric when the PostHog key is missing", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {})
		try {
			const { fn, calls } = fakeFetch()
			const env = testEnv()
			delete env.POSTHOG_PERSONAL_API_KEY
			const rows = await fetchProductMetrics(env, fn, NOW_MS)
			expect(rows.map((row) => row.metric)).not.toContain("weekly_people")
			expect(rows.map((row) => row.metric)).not.toContain("site_page_views")
			expect(calls.some((call) => call.url.startsWith("https://eu.posthog.com"))).toBe(false)
		} finally {
			warn.mockRestore()
		}
	})

	test("carries dated histories by their own days and the others by the tick's day", async () => {
		const { fn, calls } = fakeFetch()
		const rows = await fetchProductMetrics(testEnv(), fn, NOW_MS)
		const views = rows.filter((row) => row.metric === "site_page_views")
		expect(views).toEqual(
			PAGE_VIEW_DAYS.map(([day, value]) => ({ metric: "site_page_views", day, value })),
		)
		const installs = rows.filter((row) => row.metric === "openjot_installs")
		expect(installs).toEqual(
			PLAY_INSTALLS_DAYS.map(([day, value]) => ({ metric: "openjot_installs", day, value })),
		)
		expect(rows.find((row) => row.metric === "github_stars")).toEqual({
			metric: "github_stars",
			value: 42,
		})
		const pageViewQuery = calls.find(
			(call) =>
				call.url.startsWith("https://eu.posthog.com") &&
				String(call.init?.body).includes("$pageview"),
		)
		const body = JSON.parse(String(pageViewQuery?.init?.body)) as { query: { query: string } }
		expect(body.query.query).toContain("properties.surface IN ('site', 'docs', 'blog')")
		expect(body.query.query).toContain("INTERVAL 89 DAY")
	})

	test("sends a manual redirect, blocking refresh, valid ids and the GitHub headers", async () => {
		const { fn, calls } = fakeFetch()
		await fetchProductMetrics(
			testEnv({ OWNER_TELEMETRY_IDS: `${OTHER_OWNER_ID.toUpperCase()}, ${OWNER_ID}` }),
			fn,
			NOW_MS,
		)
		const posthog = calls.find(
			(call) =>
				call.url.startsWith("https://eu.posthog.com") &&
				String(call.init?.body).includes("traj_command_run"),
		)
		expect(posthog?.init?.redirect).toBe("manual")
		const body = JSON.parse(String(posthog?.init?.body)) as {
			query: { kind: string; query: string }
			refresh: string
		}
		expect(body.query.kind).toBe("HogQLQuery")
		expect(body.refresh).toBe("force_blocking")
		expect(body.query.query).toContain(`NOT IN ('${OTHER_OWNER_ID}', '${OWNER_ID}')`)
		expect(body.query.query).not.toContain("OR 1=1")
		const github = calls.find((call) => call.url.startsWith("https://api.github.com"))
		const headers = github?.init?.headers as Record<string, string>
		expect(headers["user-agent"]).toBe("trajectonomics-data")
		expect(headers["accept"]).toBe("application/vnd.github+json")
	})
})
