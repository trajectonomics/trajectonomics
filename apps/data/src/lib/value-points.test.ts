import { describe, expect, test } from "bun:test"
import type { CachePlanRow } from "./cache-rate"
import type { UsageRow } from "./types"
import { cachePoints, valuePoints } from "./value-points"
import type { WeeklyFigure } from "./weekly"

function figure(overrides: Partial<WeeklyFigure> = {}): WeeklyFigure {
	return {
		plan: "claude",
		key: "claude:Max",
		planName: "Claude",
		tier: "Max",
		unit: "tokens",
		kind: "estimate",
		tokens: 1_000_000,
		low: 900_000,
		high: 1_100_000,
		rough: false,
		points: null,
		derived: false,
		scaledFrom: null,
		factor: null,

		mixScaled: false,
		model: null,
		mix: [],
		collecting: null,
		monthCapped: false,
		...overrides,
	}
}

function usage(overrides: Partial<UsageRow> = {}): UsageRow {
	return {
		day: "2026-11-27",
		plan: "claude",
		model: "claude-opus-5-5",
		tokensIn: 1_000_000,
		tokensOut: 0,
		cacheRead: 0,
		cacheWrite: 0,
		tokensTotal: 1_000_000,
		requests: 1,
		granularity: "hour",
		bestEffort: false,
		...overrides,
	}
}

describe("valuePoints", () => {
	test("divides the week by the weekly price on both axes", () => {
		const points = valuePoints([figure()], [usage()])
		const weekly = (100 * 12) / 52
		expect(points[0]?.tokensPerDollar).toBeCloseTo(1_000_000 / weekly, 4)
		expect(points[0]?.apiValuePerDollar).toBeCloseTo(4 / weekly, 6)
	})

	test("marks a most-we-used week as hollow", () => {
		expect(valuePoints([figure({ kind: "fallback" })], [usage()])[0]?.hollow).toBe(true)
		expect(valuePoints([figure()], [usage()])[0]?.hollow).toBe(false)
	})

	test("labels a dot with its tier and keeps a measured dot unestimated", () => {
		const point = valuePoints([figure()], [usage()])[0]
		expect(point?.label).toBe("Claude Max")
		expect(point?.key).toBe("claude:Max")
		expect(point?.estimated).toBe(false)
		expect(point?.scaledFrom).toBeNull()
	})

	test("prices a scaled tier at its own price and marks it estimated", () => {
		const scaled = figure({
			key: "claude:Pro",
			tier: "Pro",
			scaledFrom: "Max",
			factor: 0.2,
		})
		const point = valuePoints([scaled], [usage()])[0]
		const weekly = (20 * 12) / 52
		expect(point?.label).toBe("Claude Pro")
		expect(point?.key).toBe("claude:Pro")
		expect(point?.tokensPerDollar).toBeCloseTo(1_000_000 / weekly, 4)
		expect(point?.estimated).toBe(true)
		expect(point?.scaledFrom).toBe("Max")
		expect(point?.factor).toBe(0.2)
	})

	test("leaves out a free plan", () => {
		const free = figure({ plan: "opencode-free", planName: "OpenCode (free)", tier: "Free" })
		expect(valuePoints([free], [usage({ plan: "opencode-free" })])).toEqual([])
	})

	test("leaves out a plan whose tier has no price", () => {
		const antigravity = figure({
			plan: "antigravity",
			planName: "Antigravity",
			tier: "Free",
		})
		expect(valuePoints([antigravity], [usage({ plan: "antigravity" })])).toEqual([])
	})

	test("leaves out a plan whose models all lack a price", () => {
		expect(valuePoints([figure()], [usage({ model: "made-up-model" })])).toEqual([])
	})

	test("leaves out a model's own figure", () => {
		const points = valuePoints(
			[figure({ key: "claude:Max@opus", model: "claude-opus-5-5", tokens: 9_000_000 }), figure()],
			[usage()],
		)
		expect(points).toHaveLength(1)
		expect(points[0]?.key).toBe("claude:Max")
	})
})

describe("cachePoints", () => {
	test("pairs every priced plan with its cache rate and tokens per dollar", () => {
		const points = valuePoints([figure()], [usage()])
		const rows = [{ plan: "claude", rate: 0.75 }] as CachePlanRow[]
		const dots = cachePoints(points, rows)
		expect(dots).toHaveLength(1)
		expect(dots[0]?.x).toBe(75)
		expect(dots[0]?.y).toBeCloseTo(points[0]?.y ?? 0, 6)
	})

	test("leaves out a plan with no cache split", () => {
		const points = valuePoints([figure()], [usage()])
		const rows = [{ plan: "claude", rate: null }] as CachePlanRow[]
		expect(cachePoints(points, rows)).toEqual([])
	})

	test("keeps a scaled dot's key, plan and provenance", () => {
		const points = valuePoints(
			[figure({ key: "claude:Pro", tier: "Pro", scaledFrom: "Max", factor: 0.2 })],
			[usage()],
		)
		const rows = [{ plan: "claude", rate: 0.5 }] as CachePlanRow[]
		const dot = cachePoints(points, rows)[0]
		expect(dot).toMatchObject({
			key: "claude:Pro",
			plan: "claude",
			label: "Claude Pro",
			estimated: true,
			scaledFrom: "Max",
			factor: 0.2,
		})
	})
})
