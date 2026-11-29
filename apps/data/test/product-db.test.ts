import { describe, expect, test } from "bun:test"
import { upsertProductMetrics } from "../src/db/product"
import { testDb } from "./support/d1"

describe("upsertProductMetrics", () => {
	test("a second write for the same day and metric keeps the second value and fetch time", async () => {
		const { db, database, batches } = testDb()
		await upsertProductMetrics(db, "2026-11-25", "2026-11-25T01:00:00.000Z", [
			{ metric: "github_stars", value: 9 },
		])
		await upsertProductMetrics(db, "2026-11-25", "2026-11-25T02:00:00.000Z", [
			{ metric: "github_stars", value: 12 },
		])
		const rows = database
			.prepare("SELECT day, metric, value, fetched_at FROM product_metric")
			.all() as { day: string; metric: string; value: number; fetched_at: string }[]
		expect(rows).toEqual([
			{
				day: "2026-11-25",
				metric: "github_stars",
				value: 12,
				fetched_at: "2026-11-25T02:00:00.000Z",
			},
		])
		expect(batches()).toHaveLength(2)
		for (const batch of batches()) {
			expect(batch).toHaveLength(1)
			expect(batch[0]?.sql).toContain("ON CONFLICT(day, metric) DO UPDATE")
		}
	})

	test("writes nothing when there is nothing to store", async () => {
		const { db, batches } = testDb()
		await upsertProductMetrics(db, "2026-11-25", "2026-11-25T01:00:00.000Z", [])
		expect(batches()).toHaveLength(0)
	})
})
