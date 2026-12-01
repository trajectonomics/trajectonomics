import { describe, expect, test } from "bun:test"
import { extractGrok } from "../src/extract/grok"
import { COUNTS, turn, usageFile } from "./support/grok"

const context = { contributor: "trajectonomics", machine: "test-machine" } as const

describe("extractGrok", () => {
	test("buckets a 9-digit timestamp into its UTC hour and splits out the cached input", () => {
		const rows = extractGrok(
			[
				usageFile("s-1", [
					turn("t-1", 1, "2026-12-01T08:13:46.346292500+00:00", { "grok-4.7": COUNTS }),
				]),
			],
			context,
		)
		expect(rows).toEqual([
			{
				contributor: "trajectonomics",
				machine: "test-machine",
				plan: "cursor",
				model: "grok-4.7",
				hourUtc: "2026-12-01T08:00:00.000Z",
				granularity: "hour",
				tokensIn: 200,
				tokensOut: 30,
				cacheRead: 100,
				cacheWrite: 0,
				tokensTotal: 330,
				requests: 2,
				source: "grok-build",
				bestEffort: false,
			},
		])
	})

	test("subtracts both cache parts and never adds reasoning to the output", () => {
		const rows = extractGrok(
			[
				usageFile("s-2", [
					turn("t-2", 1, "2026-12-01T09:00:00.000000000+00:00", {
						"grok-4.7": {
							inputTokens: 100,
							outputTokens: 10,
							cachedReadTokens: 40,
							cacheCreationTokens: 25,
							reasoningTokens: 7,
							modelCalls: 0,
						},
					}),
				]),
			],
			context,
		)
		expect(rows[0]?.tokensIn).toBe(35)
		expect(rows[0]?.tokensOut).toBe(10)
		expect(rows[0]?.cacheRead).toBe(40)
		expect(rows[0]?.cacheWrite).toBe(25)
		// A model call count below one still means one request.
		expect(rows[0]?.requests).toBe(1)
	})

	test("counts one sample per model in a multi-model turn", () => {
		const rows = extractGrok(
			[
				usageFile("s-3", [
					turn("t-3", 1, "2026-12-01T10:05:00.000000000+00:00", {
						"grok-4.7": COUNTS,
						"grok-4.7-mini": { inputTokens: 50, outputTokens: 5, modelCalls: 1 },
					}),
				]),
			],
			context,
		)
		expect(rows.map((row) => row.model)).toEqual(["grok-4.7", "grok-4.7-mini"])
		expect(rows.map((row) => row.tokensTotal)).toEqual([330, 55])
		expect(rows.every((row) => row.hourUtc === "2026-12-01T10:00:00.000Z")).toBe(true)
	})

	test("falls back to the turn's own counts when modelUsage is empty or absent", () => {
		const rows = extractGrok(
			[
				usageFile("s-4", [
					turn("t-4", 1, "2026-12-01T11:00:00.000000000+00:00", {}),
					turn(null, 2, "2026-12-01T12:00:00.000000000+00:00", undefined, ""),
				]),
			],
			context,
		)
		expect(rows).toHaveLength(2)
		expect(rows[0]?.model).toBe("grok-4.7")
		expect(rows[0]?.tokensIn).toBe(200)
		expect(rows[1]?.model).toBe("unknown-grok")
	})

	test("counts a turn once when a fork copies its turnId into another file", () => {
		const first = usageFile("s-parent", [
			turn("t-shared", 1, "2026-12-01T13:00:00.000000000+00:00", { "grok-4.7": COUNTS }),
		])
		const fork = usageFile("s-fork", [
			turn("t-shared", 1, "2026-12-01T13:00:00.000000000+00:00", { "grok-4.7": COUNTS }),
			turn("t-fork", 2, "2026-12-01T14:30:00.000000000+00:00", {
				"grok-4.7": { inputTokens: 10, outputTokens: 1, modelCalls: 1 },
			}),
		])
		const rows = extractGrok([first, fork], context)
		expect(rows).toHaveLength(2)
		expect(rows.map((row) => row.hourUtc)).toEqual([
			"2026-12-01T13:00:00.000Z",
			"2026-12-01T14:00:00.000Z",
		])
		// The shared turn contributes 30 output tokens once, plus the fork's own 1.
		expect(rows.reduce((sum, row) => sum + (row.tokensOut ?? 0), 0)).toBe(31)
	})

	test("keeps two turns that share a turn number but carry distinct turn ids", () => {
		const rows = extractGrok(
			[
				usageFile("s-5", [
					turn("t-a", 1, "2026-12-01T14:00:00.000000000+00:00", { "grok-4.7": COUNTS }),
					turn("t-b", 1, "2026-12-01T14:10:00.000000000+00:00", { "grok-4.7": COUNTS }),
				]),
			],
			context,
		)
		expect(rows).toHaveLength(1)
		expect(rows[0]?.requests).toBe(4)
		expect(rows[0]?.tokensOut).toBe(60)
	})

	test("skips entries whose counts are all zero or absent", () => {
		const rows = extractGrok(
			[
				usageFile("s-6", [
					turn("t-6", 1, "2026-12-01T15:00:00.000000000+00:00", {
						"grok-4.7": { inputTokens: 0, outputTokens: 0, cachedReadTokens: 0 },
						"grok-4.7-mini": {},
					}),
				]),
			],
			context,
		)
		expect(rows).toEqual([])
	})

	test("drops a malformed file and only the malformed turn", () => {
		const rows = extractGrok(
			[
				"{ not json",
				"[]",
				usageFile("s-7", [
					turn("t-bad", 1, "not-a-date", { "grok-4.7": COUNTS }),
					turn("t-good", 2, "2026-12-01T16:00:00.000000000+00:00", {
						"grok-4.7": { inputTokens: 10, outputTokens: 1, modelCalls: 1 },
					}),
				]),
			],
			context,
		)
		expect(rows).toHaveLength(1)
		expect(rows[0]?.tokensOut).toBe(1)
	})
})
