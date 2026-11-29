import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import type { Env } from "../src/env"
import worker from "../src/worker"
import { harness } from "./support/http"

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

	test("writes one row per measured metric for the current UTC day", async () => {
		function bodyFor(url: string): unknown {
			if (url.startsWith("https://eu.posthog.com")) return { results: [[7]] }
			if (url.startsWith("https://api.github.com")) return { stargazers_count: 3 }
			if (url.startsWith("https://api.npmjs.org")) return { downloads: 11 }
			return { periods: [{ annual_recurring_revenue: 500 }] }
		}
		globalThis.fetch = (async (input: unknown) =>
			new Response(JSON.stringify(bodyFor(String(input))), {
				status: 200,
			})) as unknown as typeof fetch
		const context = harness()
		const env: Env = {
			...context.env,
			POSTHOG_PERSONAL_API_KEY: "synthetic-key",
			POLAR_ACCESS_TOKEN: "synthetic-token",
			OWNER_TELEMETRY_IDS: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
		}
		await worker.scheduled({ cron: "17 * * * *" }, env)
		const rows = context.database
			.prepare("SELECT metric FROM product_metric ORDER BY metric")
			.all() as { metric: string }[]
		expect(rows.map((row) => row.metric)).toEqual([
			"arr_usd_cents",
			"github_stars",
			"npm_weekly_downloads",
			"weekly_people",
		])
	})
})
