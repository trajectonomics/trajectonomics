import { describe, expect, spyOn, test } from "bun:test"
import type { Env } from "../src/env"
import worker from "../src/worker"
import { type Harness, harness } from "./support/http"
import { OWNER_ID, PLAY_BUCKET, PLAY_SA_KEY, responseFor } from "./support/product-sources"

/** Near midnight UTC, so a clock that used a local day would get the wrong answer. */
const TICK_MS = Date.parse("2026-12-01T23:59:00.000Z")
const TICK_ISO = "2026-12-01T23:59:00.000Z"

function envWithSources(context: Harness): Env {
	return {
		...context.env,
		POSTHOG_PERSONAL_API_KEY: "synthetic-key",
		POLAR_ACCESS_TOKEN: "synthetic-token",
		OWNER_TELEMETRY_IDS: OWNER_ID,
		PLAY_SA_KEY,
		PLAY_REPORTS_BUCKET: PLAY_BUCKET,
	}
}

function answeringFetch(): typeof fetch {
	return (async (input: unknown, init?: RequestInit) =>
		responseFor(String(input), init)) as unknown as typeof fetch
}

describe("the product write in the hourly tick", () => {
	test("resolves and warns when the D1 batch throws", async () => {
		const realFetch = globalThis.fetch
		const warn = spyOn(console, "warn").mockImplementation(() => {})
		globalThis.fetch = answeringFetch()
		try {
			const context = harness()
			context.beforeNextBatch(() => {
				throw new Error("D1 down")
			})
			await expect(
				worker.scheduled({ cron: "17 * * * *" }, envWithSources(context)),
			).resolves.toBeUndefined()
			expect(
				warn.mock.calls.some((call) => String(call[0]).includes("product metrics tick failed")),
			).toBe(true)
		} finally {
			warn.mockRestore()
			globalThis.fetch = realFetch
		}
	})

	test("stores the tick's UTC day and backfills dated histories", async () => {
		const realFetch = globalThis.fetch
		const clock = spyOn(Date, "now").mockReturnValue(TICK_MS)
		globalThis.fetch = answeringFetch()
		try {
			const context = harness()
			await worker.scheduled({ cron: "17 * * * *" }, envWithSources(context))
			const tickRows = context.database
				.prepare(
					"SELECT DISTINCT day, fetched_at FROM product_metric WHERE metric NOT IN ('site_page_views', 'openjot_installs')",
				)
				.all() as { day: string; fetched_at: string }[]
			expect(tickRows).toEqual([{ day: "2026-12-01", fetched_at: TICK_ISO }])
			const views = context.database
				.prepare(
					"SELECT day, value, fetched_at FROM product_metric WHERE metric = 'site_page_views' ORDER BY day",
				)
				.all() as { day: string; value: number; fetched_at: string }[]
			expect(views[0]?.day).toBe("2026-11-23")
			expect(views.at(-1)?.day).toBe("2026-12-01")
			expect(views.every((row) => row.fetched_at === TICK_ISO)).toBe(true)
			const installs = context.database
				.prepare(
					"SELECT day, value, fetched_at FROM product_metric WHERE metric = 'openjot_installs' ORDER BY day",
				)
				.all() as { day: string; value: number; fetched_at: string }[]
			expect(installs).toEqual([
				{ day: "2026-11-23", value: 3, fetched_at: TICK_ISO },
				{ day: "2026-11-24", value: 5, fetched_at: TICK_ISO },
			])
		} finally {
			clock.mockRestore()
			globalThis.fetch = realFetch
		}
	})
})
