import { describe, expect, test } from "bun:test"
import { dayNumber } from "../../chart/date-position"
import { focusChart, labelSide, placeholderPath } from "./focus-chart"
import { type ChartRow, type FocusLine, placeRows } from "./focus-chart-paths"

/** Three closes, a year apart, rising from zero to 200; the axis ends at the last one. */
const ROWS: ChartRow[] = [
	{ to: "2030-12-31", y: 0 },
	{ to: "2031-12-31", y: 100 },
	{ to: "2032-12-31", y: 200 },
]
/** The same plan with no history before its As-of: the line starts at the first close. */
const LINE: FocusLine = { past: [], future: ROWS }
const END = "2032-12-31"
const WIDTH = 200
const HEIGHT = 200

function pixel(value: number): string {
	return String(Number(value.toFixed(2)))
}

describe("focusChart", () => {
	test("puts the first close at the left edge and the last at the right, with zero at the bottom", () => {
		const chart = focusChart(LINE, null, END, WIDTH, HEIGHT)
		expect(chart.first).toEqual({ x: 12, y: chart.zeroY })
		expect(chart.last?.x).toBe(WIDTH - 12)
		expect(chart.zeroY).toBe(HEIGHT - 56)
	})

	test("puts the first history month-end at the left edge, whatever its value", () => {
		const line: FocusLine = {
			past: [
				{ to: "2028-12-31", y: 50 },
				{ to: "2030-12-31", y: 0 },
			],
			future: ROWS,
		}
		const chart = focusChart(line, null, END, WIDTH, HEIGHT)
		expect(chart.first).toEqual({ x: chart.plot.left, y: 112 })
		expect(chart.pastLine.startsWith("M12 ")).toBe(true)
	})

	test("dates the second history point from the first, even when the first has no value", () => {
		const line: FocusLine = {
			past: [
				{ to: "2028-12-31", y: null },
				{ to: "2029-12-31", y: 100 },
			],
			future: [{ to: "2030-12-31", y: 0 }, ...ROWS],
		}
		const chart = focusChart(line, null, END, WIDTH, HEIGHT)
		const second = chart.points[1]
		if (second === undefined) throw new Error("the line has a second point")
		const start = dayNumber("2028-12-31")
		const share = (dayNumber("2029-12-31") - start) / (dayNumber(END) - start)
		expect(second.x).toBeCloseTo(chart.plot.left + share * (chart.plot.right - chart.plot.left), 9)
		expect(second.x).toBeGreaterThan(chart.plot.left)
	})

	test("keeps the history's lowest value in the y extent", () => {
		const line: FocusLine = {
			past: [{ to: "2030-12-31", y: -100 }],
			future: ROWS,
		}
		const chart = focusChart(line, null, END, WIDTH, HEIGHT)
		expect(chart.points[0]?.y).toBe(chart.plot.bottom)
		expect(chart.zeroY).toBeLessThan(chart.plot.bottom)
	})

	test("finds the stop's x on the date axis and its y between the two rows around the date", () => {
		const plot = { left: 12, right: WIDTH - 12, top: 16, bottom: HEIGHT - 56 }
		const placement = placeRows(LINE, plot, "2031-06-30", END)
		const [before, after] = placement.points
		const stop = placement.stop
		if (before === undefined || after === undefined || stop === null) {
			throw new Error("the chart has a stop")
		}
		// The dot lies on the segment between the two closes: the two proportions are the same.
		const alongX = (stop.x - before.x) / (after.x - before.x)
		const alongY = (stop.y - before.y) / (after.y - before.y)
		expect(alongX).toBeCloseTo(alongY, 9)
		expect(stop.x).toBeGreaterThan(before.x)
		expect(stop.x).toBeLessThan(after.x)
	})

	test("splits the line and the fill into the two phases at the stop", () => {
		const chart = focusChart(LINE, "2031-06-30", END, WIDTH, HEIGHT)
		if (chart.stop === null) throw new Error("the chart has a stop")
		const at = `${pixel(chart.stop.x)} ${pixel(chart.stop.y)}`
		expect(chart.foreground.line.endsWith(`L${at}`)).toBe(true)
		expect(chart.foreground.area.endsWith("Z")).toBe(true)
		expect(chart.accent?.line.startsWith(`M${at}`)).toBe(true)
		expect(chart.accent?.area.endsWith("Z")).toBe(true)
	})

	test("breaks the history's line at a gap rather than interpolating across it", () => {
		const line: FocusLine = {
			past: [
				{ to: "2028-12-31", y: 50 },
				{ to: "2029-12-31", y: 100 },
				{ to: "2030-06-30", y: null },
				{ to: "2030-12-31", y: 150 },
			],
			future: [{ to: "2030-12-31", y: 150 }, ...ROWS],
		}
		const chart = focusChart(line, null, END, WIDTH, HEIGHT)
		const runs = chart.pastLine.split(" M")
		expect(runs).toHaveLength(2)
		expect(runs[0]).toContain("L")
		expect(runs[1]).not.toContain("L")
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

	test("starts the fill at the history's first point, so it covers the past", () => {
		const line: FocusLine = {
			past: [
				{ to: "2028-12-31", y: 50 },
				{ to: "2030-12-31", y: 0 },
			],
			future: [{ to: "2030-12-31", y: 0 }, ...ROWS.slice(1)],
		}
		const chart = focusChart(line, "2031-06-30", END, WIDTH, HEIGHT)
		const first = chart.first
		if (first === undefined) throw new Error("the line has a first point")
		expect(first.x).toBe(chart.plot.left)
		expect(chart.foreground.area.startsWith(`M${pixel(first.x)} ${pixel(first.y)}`)).toBe(true)
		expect(chart.points[1]?.x).toBeGreaterThan(first.x)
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
		expect(chart.join).toEqual(chart.points[1])
		expect(chart.join?.x).toBeGreaterThan(chart.plot.left)
		expect(chart.join?.x).toBeLessThan(chart.plot.right)
	})

	test("puts the label left of a stop past 62% of the width, and right of one before it", () => {
		expect(labelSide(61, 100)).toBe("right")
		expect(labelSide(63, 100)).toBe("left")
		const left = focusChart(LINE, "2032-12-31", END, WIDTH, HEIGHT)
		expect(left.label?.side).toBe("left")
		const right = focusChart(LINE, "2030-12-31", END, WIDTH, HEIGHT)
		expect(right.label?.side).toBe("right")
	})

	test("flags the last point, and runs the shortfall bar from the stop to the plan's end", () => {
		const chart = focusChart(LINE, "2031-06-30", END, WIDTH, HEIGHT)
		expect(chart.flag).toEqual(chart.last)
		if (chart.stop === null || chart.bar === null) throw new Error("the chart has a stop")
		expect(chart.bar).toEqual({
			x: chart.stop.x,
			width: WIDTH - 12 - chart.stop.x,
			y: chart.zeroY + 4,
			height: 10,
		})
	})

	test("draws the whole line in one phase, and no bar, when there is no stop", () => {
		const chart = focusChart(LINE, null, END, WIDTH, HEIGHT)
		expect(chart.stop).toBeNull()
		expect(chart.accent).toBeNull()
		expect(chart.bar).toBeNull()
		expect(chart.label).toMatchObject({ x: chart.last?.x, y: chart.last?.y, side: "left" })
	})

	test("has no point, no stop and no label without rows", () => {
		const chart = focusChart({ past: [], future: [] }, "2031-06-30", null, WIDTH, HEIGHT)
		expect(chart.first).toBeNull()
		expect(chart.last).toBeNull()
		expect(chart.stop).toBeNull()
		expect(chart.label).toBeNull()
		expect(chart.pastLine).toBe("")
		expect(chart.foreground.line).toBe("")
	})

	test("draws a gentle dashed placeholder across the plot", () => {
		const chart = focusChart({ past: [], future: [] }, null, null, WIDTH, HEIGHT)
		const path = placeholderPath(chart.plot)
		expect(path.startsWith("M12 ")).toBe(true)
		expect(path).toContain("L188 ")
	})
})
