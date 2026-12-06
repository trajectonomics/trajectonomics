import { describe, expect, test } from "bun:test"
import { PRODUCT_METRIC_IDS, type ProductPayload } from "../src/core/product-payload"
import { handleProduct } from "../src/http/product"
import { NOW_ISO, NOW_MS } from "./support/fixtures"
import { get, type Harness, harness } from "./support/http"
import { silenceConsoleError } from "./support/log"
import { failingEnv, readWith } from "./support/usage"

function seed(context: Harness, rows: readonly [string, string, number][]): void {
	for (const [day, metric, value] of rows) {
		context.database
			.prepare("INSERT INTO product_metric (day, metric, value, fetched_at) VALUES (?, ?, ?, ?)")
			.run(day, metric, value, NOW_ISO)
	}
}

function read(context: Harness) {
	return handleProduct(get("/api/product"), context.env, {
		nowMs: NOW_MS,
		cache: context.cache,
	})
}

describe("GET /data/api/product", () => {
	test("carries all six ids and says Not measured yet with no rows", async () => {
		const context = harness()
		const response = await read(context)
		expect(response.status).toBe(200)
		expect(response.headers.get("cache-control")).toContain("max-age=900")
		const body = (await response.json()) as ProductPayload
		expect(Object.keys(body.metrics).sort()).toEqual([...PRODUCT_METRIC_IDS].sort())
		expect(body.metrics.weekly_people).toEqual({ latest: null, daily: [] })
		expect(body.metrics.arr_usd_cents.latest).toBeNull()
		expect(body.metrics.openjot_installs).toEqual({ latest: null, daily: [] })
	})

	test("serves the newest row with its fetch time and an ascending daily series", async () => {
		const context = harness()
		seed(context, [
			["2026-11-25", "weekly_people", 7],
			["2026-11-24", "weekly_people", 4],
			["2026-11-25", "arr_usd_cents", 120_000],
		])
		const body = (await (await read(context)).json()) as ProductPayload
		expect(body.metrics.weekly_people.daily).toEqual([
			{ day: "2026-11-24", value: 4 },
			{ day: "2026-11-25", value: 7 },
		])
		expect(body.metrics.weekly_people.latest).toEqual({
			day: "2026-11-25",
			value: 7,
			fetchedAt: NOW_ISO,
		})
		expect(body.metrics.arr_usd_cents.latest?.value).toBe(120_000)
	})

	test("serves the stale copy when D1 fails after the fresh copy expired", async () => {
		const context = harness()
		seed(context, [["2026-11-25", "github_stars", 9]])
		const first = await readWith(context, context.env, "/api/product")
		expect(first.status).toBe(200)
		// The fresh copy lives 900 s; only the long-lived stale copy survives past that.
		context.cache.now.value = NOW_MS + 901_000
		const restore = silenceConsoleError()
		try {
			const stale = await readWith(context, failingEnv(context), "/api/product")
			expect(stale.status).toBe(200)
			expect(stale.headers.get("x-data-stale")).toBe("1")
			expect(await stale.text()).toBe(await first.clone().text())
		} finally {
			restore()
		}
	})

	test("returns 503 when D1 fails and no stale copy exists", async () => {
		const context = harness()
		const restore = silenceConsoleError()
		try {
			const response = await readWith(context, failingEnv(context), "/api/product")
			expect(response.status).toBe(503)
			expect((await response.json()) as { error: string }).toEqual({ error: "storage_error" })
		} finally {
			restore()
		}
	})

	test("refuses a method other than GET", async () => {
		const context = harness()
		const response = await handleProduct(
			new Request("https://trajectonomics.com/data/api/product", { method: "POST" }),
			context.env,
			{ nowMs: NOW_MS },
		)
		expect(response.status).toBe(405)
		expect(response.headers.get("allow")).toBe("GET")
	})
})
