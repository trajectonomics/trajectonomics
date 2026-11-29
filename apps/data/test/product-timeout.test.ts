import { describe, expect, spyOn, test } from "bun:test"
import { fetchProductMetrics } from "../src/sources/product"
import { NOW_MS } from "./support/fixtures"
import { bodyFor, testEnv, warnings } from "./support/product-sources"

describe("outbound fetch timeouts", () => {
	test("a hanging source times out and leaves the other three metrics", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {})
		const realTimeout = AbortSignal.timeout.bind(AbortSignal)
		const requested: number[] = []
		const timeout = spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => {
			requested.push(ms)
			return realTimeout(10)
		})
		try {
			const fetchFn = (async (input: unknown, init?: RequestInit): Promise<Response> => {
				const url = String(input)
				if (url.startsWith("https://eu.posthog.com")) {
					await new Promise<never>((_resolve, reject) => {
						const signal = init?.signal
						if (signal === undefined || signal === null) {
							reject(new Error("no abort signal"))
							return
						}
						signal.addEventListener("abort", () => reject(signal.reason), { once: true })
					})
				}
				return new Response(JSON.stringify(bodyFor(url)), { status: 200 })
			}) as unknown as typeof fetch
			const rows = await fetchProductMetrics(testEnv(), fetchFn, NOW_MS)
			expect(rows.map((row) => row.metric).sort()).toEqual([
				"arr_usd_cents",
				"github_stars",
				"npm_weekly_downloads",
			])
			expect(requested).toHaveLength(4)
			expect(requested.every((ms) => ms === 10_000)).toBe(true)
			const messages = warnings(warn)
			expect(messages.some((message) => message.includes("weekly_people failed"))).toBe(true)
			expect(messages.some((message) => message.includes("HTTP"))).toBe(false)
		} finally {
			timeout.mockRestore()
			warn.mockRestore()
		}
	})
})
