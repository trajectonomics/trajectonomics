import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import type { Env } from "../src/env"
import worker from "../src/worker"
import { harness } from "./support/http"
import { PLAY_BUCKET, PLAY_SA_KEY, responseFor } from "./support/product-sources"

const realFetch = globalThis.fetch
let warn: ReturnType<typeof spyOn>

beforeEach(() => {
	// The tick now pulls product sources too; never let a test reach the network.
	globalThis.fetch = (async () => new Response("{}", { status: 503 })) as unknown as typeof fetch
	warn = spyOn(console, "warn").mockImplementation(() => {})
})

afterEach(() => {
	warn.mockRestore()
	globalThis.fetch = realFetch
})

function ingestWarnings(): string[] {
	return (warn.mock.calls as unknown[][])
		.map((call: unknown[]) => String(call[0]))
		.filter((message: string) => message.includes("no ingest"))
}

describe("the hourly cron tick", () => {
	test("warns when no ingest ever arrived", async () => {
		const context = harness()
		await worker.scheduled({ cron: "17 * * * *" }, context.env)
		expect(ingestWarnings().length).toBeGreaterThan(0)
	})

	test("stays quiet about ingest after a recent ingest", async () => {
		const context = harness()
		context.database
			.prepare(
				"INSERT INTO ingest_log (contributor_id, received_at, rows, status) VALUES (?, ?, ?, ?)",
			)
			.run("trajectonomics", new Date().toISOString(), 1, "accepted")
		await worker.scheduled({ cron: "17 * * * *" }, context.env)
		expect(ingestWarnings()).toEqual([])
	})

	test("does not throw when a product source fails", async () => {
		globalThis.fetch = (async () => {
			throw new Error("offline")
		}) as unknown as typeof fetch
		const context = harness()
		await expect(worker.scheduled({ cron: "17 * * * *" }, context.env)).resolves.toBeUndefined()
	})

	test("writes rows for all six measured metrics", async () => {
		globalThis.fetch = (async (input: unknown, init?: RequestInit) =>
			responseFor(String(input), init)) as unknown as typeof fetch
		const context = harness()
		const env: Env = {
			...context.env,
			POSTHOG_PERSONAL_API_KEY: "synthetic-key",
			POLAR_ACCESS_TOKEN: "synthetic-token",
			OWNER_TELEMETRY_IDS: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
			PLAY_SA_KEY,
			PLAY_REPORTS_BUCKET: PLAY_BUCKET,
		}
		await worker.scheduled({ cron: "17 * * * *" }, env)
		const rows = context.database
			.prepare("SELECT DISTINCT metric FROM product_metric ORDER BY metric")
			.all() as { metric: string }[]
		expect(rows.map((row) => row.metric)).toEqual([
			"arr_usd_cents",
			"github_stars",
			"npm_weekly_downloads",
			"openjot_installs",
			"site_page_views",
			"weekly_people",
		])
	})
})
