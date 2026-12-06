import { describe, expect, spyOn, test } from "bun:test"
import { fetchProductMetrics } from "../src/sources/product"
import { openjotInstalls } from "../src/sources/product-play"
import { SourceFailure } from "../src/sources/source-value"
import { NOW_MS } from "./support/fixtures"
import { PLAY_BUCKET, PLAY_INSTALLS_DAYS, PLAY_SA_KEY, playCsvBytes } from "./support/play-fixture"
import { responseFor, type SourceCall, testEnv, warnings } from "./support/product-sources"

function playFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>): {
	fn: typeof fetch
	calls: SourceCall[]
} {
	const calls: SourceCall[] = []
	const fn = (async (input: unknown, init?: RequestInit): Promise<Response> => {
		const url = String(input)
		calls.push({ url, init })
		return await handler(url, init)
	}) as unknown as typeof fetch
	return { fn, calls }
}

const TOKEN_URL = "https://oauth2.googleapis.com/token"
const DEC_MS = Date.parse("2026-12-06T12:00:00.000Z")
const JAN_MS = Date.parse("2027-01-02T12:00:00.000Z")

describe("openjotInstalls", () => {
	test("skips with one warning and no fetches when either Play secret is missing", async () => {
		for (const drop of ["PLAY_SA_KEY", "PLAY_REPORTS_BUCKET"] as const) {
			const warn = spyOn(console, "warn").mockImplementation(() => {})
			try {
				const env = testEnv()
				delete env[drop]
				const { fn, calls } = playFetch(() => new Response("{}", { status: 200 }))
				const result = await openjotInstalls(env, fn, DEC_MS)
				expect(result).toBeNull()
				expect(calls).toHaveLength(0)
				expect(warnings(warn)).toEqual([
					"data: product metric openjot_installs skipped (no Play key or bucket)",
				])
			} finally {
				warn.mockRestore()
			}
		}
	})

	test("mints a token, fetches the current-month object, and returns rows on their own days", async () => {
		const { fn, calls } = playFetch((url) => {
			if (url === TOKEN_URL) {
				return new Response(JSON.stringify({ access_token: "synthetic-token" }), { status: 200 })
			}
			return new Response(
				playCsvBytes([
					["2026-12-01", 3],
					["2026-12-02", 7],
				]),
				{ status: 200 },
			)
		})
		const rows = await openjotInstalls(testEnv(), fn, DEC_MS)
		expect(rows).toEqual([
			{ day: "2026-12-01", value: 3 },
			{ day: "2026-12-02", value: 7 },
		])
		expect(calls).toHaveLength(2)
		expect(calls[0]?.url).toBe(TOKEN_URL)
		expect(calls[0]?.init?.method).toBe("POST")
		const tokenParams = new URLSearchParams(String(calls[0]?.init?.body))
		expect(tokenParams.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer")
		expect(tokenParams.get("assertion")?.split(".")).toHaveLength(3)
		expect(calls[1]?.url).toContain(
			encodeURIComponent("stats/installs/installs_com.trajectonomics.openjot_202612_overview.csv"),
		)
		const gcsHeaders = calls[1]?.init?.headers as Record<string, string>
		expect(gcsHeaders["authorization"]).toBe("Bearer synthetic-token")
		for (const call of calls) {
			expect(call.init?.redirect).toBe("manual")
			expect(call.init?.signal).toBeInstanceOf(AbortSignal)
		}
	})

	test("falls back to the previous month when the current month 404s", async () => {
		const { fn, calls } = playFetch((url) => {
			if (url === TOKEN_URL) {
				return new Response(JSON.stringify({ access_token: "synthetic-token" }), { status: 200 })
			}
			if (url.includes("_202612_")) return new Response("not found", { status: 404 })
			return new Response(playCsvBytes([["2026-11-30", 5]]), { status: 200 })
		})
		const rows = await openjotInstalls(testEnv(), fn, DEC_MS)
		expect(rows).toEqual([{ day: "2026-11-30", value: 5 }])
		expect(calls).toHaveLength(3)
		expect(calls[2]?.url).toContain("_202611_")
	})

	test("falls back to the previous month when the current month is header-only", async () => {
		const { fn, calls } = playFetch((url) => {
			if (url === TOKEN_URL) {
				return new Response(JSON.stringify({ access_token: "synthetic-token" }), { status: 200 })
			}
			if (url.includes("_202612_")) return new Response(playCsvBytes([]), { status: 200 })
			return new Response(playCsvBytes([["2026-11-29", 3]]), { status: 200 })
		})
		const rows = await openjotInstalls(testEnv(), fn, DEC_MS)
		expect(rows).toEqual([{ day: "2026-11-29", value: 3 }])
		expect(calls[2]?.url).toContain("_202611_")
	})

	test("wraps January back to December of the previous year", async () => {
		const { fn, calls } = playFetch((url) => {
			if (url === TOKEN_URL) {
				return new Response(JSON.stringify({ access_token: "synthetic-token" }), { status: 200 })
			}
			if (url.includes("_202701_")) return new Response("not found", { status: 404 })
			return new Response(playCsvBytes([["2026-12-30", 7]]), { status: 200 })
		})
		const rows = await openjotInstalls(testEnv(), fn, JAN_MS)
		expect(rows).toEqual([{ day: "2026-12-30", value: 7 }])
		expect(calls[1]?.url).toContain("_202701_")
		expect(calls[2]?.url).toContain("_202612_")
	})

	test("returns null and warns when neither month has a report", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {})
		try {
			const { fn } = playFetch((url) => {
				if (url === TOKEN_URL) {
					return new Response(JSON.stringify({ access_token: "synthetic-token" }), { status: 200 })
				}
				return new Response("not found", { status: 404 })
			})
			expect(await openjotInstalls(testEnv(), fn, DEC_MS)).toBeNull()
			expect(warnings(warn)).toEqual([
				"data: product metric openjot_installs has no Play report yet",
			])
		} finally {
			warn.mockRestore()
		}
	})

	test("rejects with SourceFailure on token 401 or object 403", async () => {
		const token401 = playFetch(() => new Response("denied", { status: 401 })).fn
		await expect(openjotInstalls(testEnv(), token401, DEC_MS)).rejects.toMatchObject({
			status: 401,
		})
		await expect(openjotInstalls(testEnv(), token401, DEC_MS)).rejects.toBeInstanceOf(SourceFailure)

		const obj403 = playFetch((url) =>
			url === TOKEN_URL
				? new Response(JSON.stringify({ access_token: "synthetic-token" }), { status: 200 })
				: new Response("forbidden", { status: 403 }),
		).fn
		await expect(openjotInstalls(testEnv(), obj403, DEC_MS)).rejects.toMatchObject({ status: 403 })
	})

	test("keeps the other five metrics and leaks no bucket or key when Play returns 403", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {})
		try {
			const fetchFn = (async (input: unknown, init?: RequestInit): Promise<Response> => {
				const url = String(input)
				if (url.startsWith("https://storage.googleapis.com")) {
					return new Response("forbidden", { status: 403 })
				}
				return responseFor(url, init)
			}) as unknown as typeof fetch
			const rows = await fetchProductMetrics(testEnv(), fetchFn, NOW_MS)
			expect([...new Set(rows.map((row) => row.metric))].sort()).toEqual([
				"arr_usd_cents",
				"github_stars",
				"npm_weekly_downloads",
				"site_page_views",
				"weekly_people",
			])
			const messages = warnings(warn)
			expect(messages).toContain("data: product metric openjot_installs failed (HTTP 403)")
			for (const message of messages) {
				expect(message).not.toContain(PLAY_BUCKET)
				expect(message).not.toContain("synthetic-play@example.invalid")
				expect(message).not.toContain(PLAY_SA_KEY.slice(0, 20))
			}
		} finally {
			warn.mockRestore()
		}
	})

	test("returns synthetic Play days when wired through fetchProductMetrics", async () => {
		const fetchFn = (async (input: unknown, init?: RequestInit) =>
			responseFor(String(input), init)) as unknown as typeof fetch
		const rows = await fetchProductMetrics(testEnv(), fetchFn, NOW_MS)
		const installs = rows.filter((row) => row.metric === "openjot_installs")
		expect(installs).toEqual(
			PLAY_INSTALLS_DAYS.map(([day, value]) => ({ metric: "openjot_installs", day, value })),
		)
	})
})
