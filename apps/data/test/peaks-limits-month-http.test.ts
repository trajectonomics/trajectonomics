import { describe, expect, test } from "bun:test"
import { quotaSample, withTotal } from "./support/fixtures"
import { harness } from "./support/http"
import type { PeaksBody } from "./support/peaks"
import { read, seed } from "./support/usage"

describe("GET /api/peaks limits month", () => {
	test("derives a meter month from the week for a vendor that states none", async () => {
		const context = harness()
		await seed(
			context,
			[
				withTotal(1_000_000, { hourUtc: "2026-11-24T10:00:00.000Z" }),
				withTotal(1_000_000, { hourUtc: "2026-11-24T11:00:00.000Z" }),
			],
			[
				quotaSample({
					window: "weekly",
					sampledAt: "2026-11-24T10:00:00.000Z",
					usedPct: 10,
					resetsAt: "2026-11-24T20:00:00.000Z",
				}),
				quotaSample({
					window: "weekly",
					sampledAt: "2026-11-24T12:00:00.000Z",
					usedPct: 30,
					resetsAt: "2026-11-24T20:00:00.000Z",
				}),
			],
		)
		const body = (await (await read(context, "/api/peaks")).json()) as PeaksBody
		expect(body.plans[0]?.limits).toEqual({
			fiveHours: null,
			sevenDays: {
				tokens: 10_000_000,
				low: 9_523_810,
				high: 10_526_316,
				processed: { value: 10_000_000, low: 9_523_810, high: 10_526_316 },
				usd: null,
				points: 20,
				readings: 2,
				rough: true,
				mix: [{ model: "claude-opus-5-5", tokens: 1, processed: 1, usd: null }],
				byModel: [
					{
						model: "claude-opus-5-5",
						tokens: 10_000_000,
						low: 9_523_810,
						high: 10_526_316,
						processed: { value: 10_000_000, low: 9_523_810, high: 10_526_316 },
						usd: null,
						points: 20,
						readings: 2,
						rough: true,
					},
				],
			},
			thirtyDays: {
				tokens: 42_857_142,
				low: 40_816_328,
				high: 45_112_782,
				processed: { value: 42_857_142, low: 40_816_328, high: 45_112_782 },
				usd: null,
				points: 20,
				readings: 2,
				rough: true,
				derived: true,
				mix: [{ model: "claude-opus-5-5", tokens: 1, processed: 1, usd: null }],
				byModel: [
					{
						model: "claude-opus-5-5",
						tokens: 42_857_142,
						low: 40_816_328,
						high: 45_112_782,
						processed: { value: 42_857_142, low: 40_816_328, high: 45_112_782 },
						usd: null,
						points: 20,
						readings: 2,
						rough: true,
						derived: true,
					},
				],
			},
		})
	})
})
