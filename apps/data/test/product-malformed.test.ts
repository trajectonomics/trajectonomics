import { describe, expect, spyOn, test } from "bun:test"
import { fetchProductMetrics } from "../src/sources/product"
import { NOW_MS } from "./support/fixtures"
import { responseFor, testEnv, warnings } from "./support/product-sources"

describe("a source that answers HTTP 200 with a malformed body", () => {
	test("leaves that metric out and warns, never a zero", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {})
		try {
			const fetchFn = (async (input: unknown, init?: RequestInit): Promise<Response> => {
				const url = String(input)
				if (url.startsWith("https://api.github.com")) {
					return new Response(JSON.stringify({ nope: true }), { status: 200 })
				}
				return responseFor(url, init)
			}) as unknown as typeof fetch
			const rows = await fetchProductMetrics(testEnv(), fetchFn, NOW_MS)
			expect([...new Set(rows.map((row) => row.metric))].sort()).toEqual([
				"arr_usd_cents",
				"npm_weekly_downloads",
				"openjot_installs",
				"site_page_views",
				"weekly_people",
			])
			expect(rows.some((row) => row.metric === "github_stars" && row.value === 0)).toBe(false)
			const messages = warnings(warn)
			expect(messages.some((message) => message.includes("github_stars failed"))).toBe(true)
		} finally {
			warn.mockRestore()
		}
	})
})
