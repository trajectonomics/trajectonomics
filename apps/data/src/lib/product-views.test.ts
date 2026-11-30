import { describe, expect, test } from "bun:test"
import {
	type ViewDay,
	viewBarTitle,
	viewDate,
	viewShortDate,
	viewsChart,
	viewsLabel,
	viewsLatestLabel,
	viewsSummary,
} from "./product-views"

function days(from: string, values: readonly number[]): ViewDay[] {
	const start = Date.parse(`${from}T00:00:00.000Z`)
	return values.map((value, index) => ({
		day: new Date(start + index * 86_400_000).toISOString().slice(0, 10),
		value,
	}))
}

describe("viewsSummary", () => {
	test("sums the 30 days ending on the latest day", () => {
		const daily = days(
			"2026-11-01",
			Array.from({ length: 30 }, (_, index) => index + 1),
		)
		const summary = viewsSummary(daily)
		expect(summary?.total).toBe(465)
		expect(summary?.window).toHaveLength(30)
		expect(summary?.latest.value).toBe(30)
		expect(summary?.complete).toBe(true)
		expect(viewsLabel(summary!)).toBe("Website page views, last 30 days")
	})

	test("never sums more than 30 days", () => {
		const daily = days(
			"2026-10-01",
			Array.from({ length: 62 }, () => 2),
		)
		const summary = viewsSummary(daily)
		expect(summary?.window).toHaveLength(30)
		expect(summary?.total).toBe(60)
	})

	test("labels a younger series from its first day", () => {
		const summary = viewsSummary(days("2026-11-17", [3, 0, 4]))
		expect(summary?.complete).toBe(false)
		expect(viewsLabel(summary!)).toBe("Website page views since 17 Nov 2026")
		expect(viewsLatestLabel(summary!)).toBe("4 so far on 19 Nov 2026")
	})

	test("is null with no day", () => {
		expect(viewsSummary([])).toBeNull()
	})
})

describe("viewsChart", () => {
	const daily = days("2026-11-24", [0, 5, 10, 2])

	test("draws one bar per day and keeps a stub for a zero day", () => {
		const chart = viewsChart(daily, 100, 30)
		expect(chart.bars).toHaveLength(4)
		expect(chart.bars[0]?.zero).toBe(true)
		expect(chart.bars[0]?.height).toBe(0.8)
		expect(chart.bars[0]?.y).toBe(29.2)
		expect(chart.bars[1]?.height).toBe(15)
		expect(chart.bars[2]?.height).toBe(30)
		expect(chart.bars[2]?.y).toBe(0)
	})

	test("names the highest bar as the peak, first among equals", () => {
		expect(viewsChart(daily).peak).toEqual({ index: 2, day: "2026-11-26", value: 10 })
		expect(viewsChart(days("2026-11-24", [0, 0])).peak).toBeNull()
	})

	test("keeps a measured bar at least a hairline tall", () => {
		const chart = viewsChart(days("2026-11-24", [1, 1000]), 100, 30)
		expect(chart.bars[0]?.height).toBe(1)
	})

	test("draws nothing with no days", () => {
		expect(viewsChart([])).toEqual({ bars: [], peak: null })
	})
})

describe("the view labels", () => {
	test("write the day in UTC and the bar's exact count", () => {
		expect(viewDate("2026-11-17")).toBe("17 Nov 2026")
		expect(viewShortDate("2026-11-17")).toBe("17 Nov")
		expect(
			viewBarTitle({
				day: "2026-11-17",
				value: 1234,
				x: 0,
				y: 0,
				width: 1,
				height: 1,
				zero: false,
			}),
		).toBe("17 Nov 2026: 1,234 views")
	})
})
