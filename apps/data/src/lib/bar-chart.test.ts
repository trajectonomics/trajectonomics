import { describe, expect, test } from "bun:test"
import {
	BAR_HEIGHT,
	BAR_INSET,
	BAR_MIN_SLOT,
	BAR_WIDTH,
	barGeometry,
	barMax,
	barMinWidth,
} from "./bar-chart"
import { barLabelMetrics } from "./bar-label-size"
import type { PlanBar } from "./plan-bars"

function bar(overrides: Partial<PlanBar> = {}): PlanBar {
	return {
		plan: "claude",
		key: "claude:Max",
		planName: "Claude",
		tier: "Max",
		unit: "tokens",
		kind: "estimate",
		tokens: 10,
		low: 5,
		high: 40,
		rough: false,
		points: null,
		derived: false,
		scaledFrom: null,
		factor: null,

		mixScaled: false,
		model: null,
		mix: [],
		collecting: null,
		...overrides,
	}
}

describe("barGeometry", () => {
	test("has nothing to draw without a plan", () => {
		expect(barGeometry([])).toBeNull()
	})

	test("scales the bars and their whiskers to one rounded maximum", () => {
		const chart = barGeometry([bar(), bar({ plan: "cursor", kind: "fallback", tokens: 20 })])
		if (chart === null) throw new Error("no chart")
		expect(chart.width).toBe(BAR_WIDTH)
		expect(chart.height).toBe(BAR_HEIGHT)
		expect(chart.max).toBe(40)
		expect(chart.bars[0]?.height).toBeCloseTo(71, 6)
		expect(chart.bars[0]?.lowY).toBeCloseTo(292.5, 6)
		expect(chart.bars[0]?.highY).toBeCloseTo(44, 6)
		expect(chart.yTicks.map((tick) => tick.value)).toEqual([40, 32, 24, 16, 8, 0])
	})

	test("gives every bar its own slot", () => {
		const chart = barGeometry([bar(), bar({ plan: "cursor" })])
		if (chart === null) throw new Error("no chart")
		expect(chart.bars[1]?.center).toBeGreaterThan(chart.bars[0]?.center ?? 0)
	})

	test("grows the viewBox so a crowded chart keeps a full slot per bar", () => {
		const many = Array.from({ length: 14 }, (_, index) =>
			bar({ plan: `plan${index}`, key: `plan${index}:Max` }),
		)
		const chart = barGeometry(many)
		if (chart === null) throw new Error("no chart")
		expect(barMinWidth(many.length)).toBe(14 * BAR_MIN_SLOT + BAR_INSET.left + BAR_INSET.right)
		expect(chart.width).toBe(14 * 56 + 72)
		expect(chart.bars[1]!.center - chart.bars[0]!.center).toBe(BAR_MIN_SLOT)
	})

	test("keeps the 720 viewBox until the bars need more room", () => {
		const chart = barGeometry(Array.from({ length: 11 }, (_, index) => bar({ plan: `p${index}` })))
		if (chart === null) throw new Error("no chart")
		expect(chart.width).toBe(BAR_WIDTH)
	})

	test("keeps a collecting window a flat stub at the baseline", () => {
		const chart = barGeometry([
			bar({
				kind: "collecting",
				tokens: null,
				low: null,
				high: null,
				collecting: { seen: 3, of: 7 },
			}),
		])
		if (chart === null) throw new Error("no chart")
		expect(chart.bars[0]?.height).toBe(0)
		expect(chart.bars[0]?.y).toBe(chart.bars[0]?.base)
	})

	test("marks an estimate with no upper bound as open ended", () => {
		const chart = barGeometry([bar({ high: null })])
		if (chart === null) throw new Error("no chart")
		expect(chart.bars[0]?.openHigh).toBe(true)
		expect(chart.bars[0]?.highY).toBeNull()
		expect(chart.bars[0]?.lowY).not.toBeNull()
	})

	test("leaves a most-we-used figure without a whisker", () => {
		const chart = barGeometry([bar({ kind: "fallback", low: null, high: null })])
		if (chart === null) throw new Error("no chart")
		expect(chart.bars[0]?.lowY).toBeNull()
		expect(chart.bars[0]?.openHigh).toBe(false)
	})

	test("writes token ticks in the token unit", () => {
		const chart = barGeometry([bar()])
		if (chart === null) throw new Error("no chart")
		expect(chart.yTicks.map((tick) => tick.label)).toEqual(["40", "32", "24", "16", "8", "0"])
	})

	test("writes dollar ticks in the API $ unit", () => {
		const chart = barGeometry([bar({ unit: "usd", tokens: 1.2, low: 1, high: 1.6 })])
		if (chart === null) throw new Error("no chart")
		expect(chart.max).toBe(2)
		expect(chart.yTicks.map((tick) => tick.label)).toEqual([
			"$2",
			"$1.6",
			"$1.2",
			"$0.8",
			"$0.4",
			"$0",
		])
	})

	test("keeps a rough bar's value label above its own whisker cap on a phone", () => {
		const rough = bar({ tokens: 30, low: 10, high: 40, rough: true })
		// A 360px phone with the page's gutters leaves the plot 328 CSS pixels wide.
		const metrics = barLabelMetrics([rough], [{ label: "40" }], BAR_WIDTH, 328)
		const chart = barGeometry([rough], { left: metrics.left, top: metrics.plotTop })
		if (chart === null) throw new Error("no chart")
		const mark = chart.bars[0]
		if (mark === undefined || mark.highY === null) throw new Error("no whisker")
		// The "barely used" line sits above the value, so the rough headroom moves the plot down:
		// the label's baseline must stay above (a smaller y than) its own whisker cap.
		const baseline = Math.max(mark.valueY, metrics.top)
		expect(baseline).toBeLessThan(mark.highY)
	})
})

describe("barMax", () => {
	test("keeps a tight round maximum above the largest bar", () => {
		expect(barMax(110_000_000)).toBe(125_000_000)
		expect(barMax(100_000_000)).toBe(100_000_000)
		expect(barMax(54_000_000)).toBe(60_000_000)
	})

	test("has a one-unit scale for an empty chart", () => {
		expect(barMax(0)).toBe(1)
	})
})
