import { describe, expect, spyOn, test } from "bun:test"
import type { Env } from "../src/env"
import { fetchProductMetrics } from "../src/sources/product"
import { NOW_MS } from "./support/fixtures"

/** Synthetic placeholders and ids, hand-written; none is a credential or an install id. */
const POSTHOG_KEY = "synthetic-posthog-key"
const POLAR_KEY = "synthetic-polar-token"
const OWNER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const HOSTILE = "x') OR 1=1 --"

function testEnv(overrides: Partial<Env> = {}): Env {
	return {
		DB: {} as Env["DB"],
		AUTH_ISSUER: "https://auth.example.test",
		POSTHOG_PERSONAL_API_KEY: POSTHOG_KEY,
		POLAR_ACCESS_TOKEN: POLAR_KEY,
		...overrides,
	}
}

function bodyFor(url: string): unknown {
	if (url.startsWith("https://eu.posthog.com")) return { results: [[7]] }
	if (url.startsWith("https://api.github.com")) return { stargazers_count: 42 }
	if (url.startsWith("https://api.npmjs.org")) return { downloads: 1234 }
	return { periods: [{ annual_recurring_revenue: 120_000 }] }
}

function fakeFetch(failPrefix: string | null = null) {
	const calls: { url: string; init?: RequestInit | undefined }[] = []
	const fn = (async (input: unknown, init?: RequestInit): Promise<Response> => {
		const url = String(input)
		calls.push({ url, init })
		if (failPrefix !== null && url.startsWith(failPrefix)) {
			return new Response("{}", { status: 503 })
		}
		return new Response(JSON.stringify(bodyFor(url)), { status: 200 })
	}) as unknown as typeof fetch
	return { fn, calls }
}

describe("fetchProductMetrics", () => {
	test("keeps the other three when one source fails", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {})
		try {
			const rows = await fetchProductMetrics(
				testEnv(),
				fakeFetch("https://api.github.com").fn,
				NOW_MS,
			)
			expect(rows.map((row) => row.metric).sort()).toEqual([
				"arr_usd_cents",
				"npm_weekly_downloads",
				"weekly_people",
			])
			const messages = warn.mock.calls.map((call) => String(call[0]))
			expect(messages.some((message) => message.includes("github_stars"))).toBe(true)
			expect(messages.some((message) => message.includes("HTTP 503"))).toBe(true)
			expect(messages.some((message) => message.includes(POSTHOG_KEY))).toBe(false)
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
			expect(rows).toHaveLength(3)
			expect(calls.some((call) => call.url.startsWith("https://api.polar.sh"))).toBe(false)
			expect(warn.mock.calls.some((call) => String(call[0]).includes("arr_usd_cents"))).toBe(true)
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
			expect(calls.some((call) => call.url.startsWith("https://eu.posthog.com"))).toBe(false)
		} finally {
			warn.mockRestore()
		}
	})

	test("sends a manual redirect, validated ids only, and the GitHub headers", async () => {
		const { fn, calls } = fakeFetch()
		await fetchProductMetrics(
			testEnv({ OWNER_TELEMETRY_IDS: `${OWNER_ID.toUpperCase()}, ${HOSTILE}` }),
			fn,
			NOW_MS,
		)
		const posthog = calls.find((call) => call.url.startsWith("https://eu.posthog.com"))
		expect(posthog?.init?.redirect).toBe("manual")
		const body = JSON.parse(String(posthog?.init?.body)) as {
			query: { kind: string; query: string }
		}
		expect(body.query.kind).toBe("HogQLQuery")
		expect(body.query.query).toContain(`NOT IN ('${OWNER_ID}')`)
		expect(body.query.query).not.toContain("OR 1=1")
		const github = calls.find((call) => call.url.startsWith("https://api.github.com"))
		const headers = github?.init?.headers as Record<string, string>
		expect(headers["user-agent"]).toBe("trajectonomics-data")
		expect(headers["accept"]).toBe("application/vnd.github+json")
	})
})
