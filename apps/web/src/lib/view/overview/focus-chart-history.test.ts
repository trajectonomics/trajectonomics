import { describe, expect, test } from "bun:test"
import { dayNumber } from "../../chart/date-position"
import { focusChart } from "./focus-chart"
import type { ChartRow, FocusLine } from "./focus-chart-paths"

/** Three closes, a year apart, rising from zero to 200; the axis ends at the last one. */
const ROWS: ChartRow[] = [
	{ to: "2030-12-31", y: 0 },
	{ to: "2031-12-31", y: 100 },
	{ to: "2032-12-31", y: 200 },
]
const END = "2032-12-31"
const WIDTH = 200
const HEIGHT = 200

function pixel(value: number): string {
	return String(Number(value.toFixed(2)))
}

describe("the history on the focus chart", () => {
	test("dates the second history point from the first, even when the first has no value", () => {
		const line: FocusLine = {
			past: [
				{ to: "2028-12-31", y: null },
				{ to: "2029-12-31", y: 100 },
			],
			future: [{ to: "2030-12-31", y: 0 }, ...ROWS],
		}
		const chart = focusChart(line, null, END, WIDTH, HEIGHT)
		const second = chart.points[0]
		if (second === undefined) throw new Error("the line has a second history point")
		const start = dayNumber("2028-12-31")
		const share = (dayNumber("2029-12-31") - start) / (dayNumber(END) - start)
		expect(second.x).toBeCloseTo(chart.plot.left + share * (chart.plot.right - chart.plot.left), 9)
		expect(second.x).toBeGreaterThan(chart.plot.left)
	})

	test("keeps the history's lowest value in the y extent", () => {
		const line: FocusLine = { past: [{ to: "2030-12-31", y: -100 }], future: ROWS }
		const chart = focusChart(line, null, END, WIDTH, HEIGHT)
		expect(chart.points[0]?.y).toBe(chart.plot.bottom)
		expect(chart.zeroY).toBeLessThan(chart.plot.bottom)
	})

	test("paints a lone point in the history, between gaps and at its ends", () => {
		const line: FocusLine = {
			past: [
				{ to: "2028-12-31", y: 50 },
				{ to: "2029-06-30", y: null },
				{ to: "2030-06-30", y: 80 },
				{ to: "2030-12-31", y: 90 },
				{ to: "2031-06-30", y: null },
				{ to: "2031-12-31", y: 120 },
			],
			future: [
				{ to: "2031-12-31", y: 120 },
				{ to: "2032-12-31", y: 200 },
			],
		}
		const runs = focusChart(line, null, END, WIDTH, HEIGHT).pastLine.split(" M")
		expect(runs).toHaveLength(3)
		expect(runs[0]?.endsWith(" h0")).toBe(true)
		expect(runs[1]).not.toContain("h0")
		expect(runs[2]?.endsWith(" h0")).toBe(true)
	})

	test("skips a history row with no value when it places the stop", () => {
		const line: FocusLine = {
			past: [
				{ to: "2030-12-31", y: 0 },
				{ to: "2031-06-30", y: null },
				{ to: "2031-12-31", y: 100 },
			],
			future: [{ to: "2031-12-31", y: 100 }],
		}
		const chart = focusChart(line, "2031-09-30", END, WIDTH, HEIGHT)
		const [before, after] = chart.points
		if (before === undefined || after === undefined || chart.stop === null) {
			throw new Error("the chart has a stop between two points")
		}
		const from = dayNumber("2030-12-31")
		const share = (dayNumber("2031-09-30") - from) / (dayNumber("2031-12-31") - from)
		expect(chart.stop.y).toBeCloseTo(before.y + (after.y - before.y) * share, 9)
	})

	test("starts the fill at the As-of, leaving the history as a line", () => {
		const line: FocusLine = {
			past: [
				{ to: "2028-12-31", y: 50 },
				{ to: "2030-12-31", y: 0 },
			],
			future: [{ to: "2030-12-31", y: 0 }, ...ROWS.slice(1)],
		}
		const chart = focusChart(line, "2031-06-30", END, WIDTH, HEIGHT)
		const join = chart.join
		if (join === undefined || join === null) throw new Error("the line has an As-of point")
		expect(join.x).toBeGreaterThan(chart.plot.left)
		expect(chart.foreground.area.startsWith(`M${pixel(join.x)} ${pixel(join.y)}`)).toBe(true)
	})

	test("marks the As-of where the muted history joins the plan", () => {
		const line: FocusLine = {
			past: [
				{ to: "2028-12-31", y: 50 },
				{ to: "2030-12-31", y: 0 },
			],
			future: [{ to: "2030-12-31", y: 0 }, ...ROWS.slice(1)],
		}
		const chart = focusChart(line, null, END, WIDTH, HEIGHT)
		const second = chart.points[1]
		if (second === undefined) throw new Error("the line has a second point")
		expect(chart.join).toEqual(second)
		expect(chart.join?.x).toBeGreaterThan(chart.plot.left)
		expect(chart.join?.x).toBeLessThan(chart.plot.right)
	})
})
