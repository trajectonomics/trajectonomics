import { describe, expect, spyOn, test } from "bun:test"
import type { Env } from "../src/env"
import worker from "../src/worker"
import { type Harness, harness } from "./support/http"
import { bodyFor, OWNER_ID } from "./support/product-sources"

/** Near midnight UTC, so a clock that used a local day would get the wrong answer. */
const TICK_MS = Date.parse("2026-12-01T23:59:00.000Z")
const TICK_ISO = "2026-12-01T23:59:00.000Z"

function envWithSources(context: Harness): Env {
	return {
		...context.env,
		POSTHOG_PERSONAL_API_KEY: "synthetic-key",
		POLAR_ACCESS_TOKEN: "synthetic-token",
		OWNER_TELEMETRY_IDS: OWNER_ID,
	}
}

function answeringFetch(): typeof fetch {
	return (async (input: unknown) =>
		new Response(JSON.stringify(bodyFor(String(input))), {
			status: 200,
		})) as unknown as typeof fetch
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

	test("stores the UTC day and ISO fetch time of the injected clock", async () => {
		const realFetch = globalThis.fetch
		const clock = spyOn(Date, "now").mockReturnValue(TICK_MS)
		globalThis.fetch = answeringFetch()
		try {
			const context = harness()
			await worker.scheduled({ cron: "17 * * * *" }, envWithSources(context))
			const rows = context.database
				.prepare("SELECT DISTINCT day, fetched_at FROM product_metric")
				.all() as { day: string; fetched_at: string }[]
			expect(rows).toEqual([{ day: "2026-12-01", fetched_at: TICK_ISO }])
		} finally {
			clock.mockRestore()
			globalThis.fetch = realFetch
		}
	})
})
