import { describe, expect, test } from "bun:test"
import { setupFocus } from "./focus-cases"
import { focusChart } from "./focus-chart"
import type { ChartRow } from "./focus-chart-axis"
import { bandHeight } from "./focus-label-layout"
import { BAND_PAD, GAP } from "./focus-label-scan"
import { chartLine, focusLayout, viewingLabelAt } from "./focus-layout"

/** Three closes, a year apart, rising from zero to 200; the axis ends at the last one. */
const ROWS: ChartRow[] = [
	{ to: "2030-12-31", y: 0 },
	{ to: "2031-12-31", y: 100 },
	{ to: "2032-12-31", y: 200 },
]
const LINE = { past: [], future: ROWS }
const END = "2032-12-31"
const WIDTH = 200
const HEIGHT = 200

describe("focusLayout", () => {
	test("places the box inside the plot when it clears the line there", () => {
		const layout = focusLayout(LINE, null, END, WIDTH, HEIGHT, { width: 60, height: 20 }, false)
		expect(layout.label.band).toBe(false)
		expect(layout.height).toBe(HEIGHT)
		expect(layout.chart.plot.top).toBe(16)
	})

	test("reserves the band above the plot when the box clears the line nowhere", () => {
		const box = { width: 60, height: 120 }
		const layout = focusLayout(LINE, null, END, WIDTH, HEIGHT, box, false)
		expect(layout.label.band).toBe(true)
		expect(layout.label.y).toBe(BAND_PAD)
		expect(layout.height).toBe(HEIGHT + bandHeight(box))
		expect(layout.chart.plot.top).toBe(16 + bandHeight(box))
	})

	test("centres the setup answer and reserves no band at a page and a phone width", () => {
		const box = { width: 220, height: 72 }
		const line = chartLine(setupFocus("plan"), LINE)
		for (const width of [640, 328]) {
			const layout = focusLayout(line, null, END, width, 230, box, false)
			const { plot } = layout.chart
			expect(layout.label.band).toBe(false)
			expect(layout.label.y).toBe(plot.top)
			expect(layout.label.x).toBeCloseTo((plot.left + plot.right) / 2 - box.width / 2, 9)
			expect(layout.height).toBe(230)
		}
	})

	test("draws the line it is given outside the setup state", () => {
		const line = { past: LINE.future.slice(0, 1), future: LINE.future }
		expect(chartLine(setupFocus("first"), line)).toEqual({ past: [], future: [] })
		expect(chartLine({ ...setupFocus("plan"), kind: "unreachable" }, line)).toBe(line)
	})
})

describe("viewingLabelAt", () => {
	const chart = focusChart(LINE, null, END, WIDTH, HEIGHT)
	const box = { width: 40, height: 20 }
	const mid = chart.plot.left + (chart.plot.right - chart.plot.left) / 2

	test("sits to the right of a dot at the plot's left edge", () => {
		const place = viewingLabelAt(chart, chart.plot.left, chart.plot.bottom, box)
		expect(place.side).toBe("right")
		expect(place.x).toBeCloseTo(chart.plot.left + GAP, 6)
	})

	test("flips to the left of a dot at the plot's right edge", () => {
		const place = viewingLabelAt(chart, chart.plot.right, chart.plot.top, box)
		expect(place.side).toBe("left")
		expect(place.x).toBeCloseTo(chart.plot.right - GAP - box.width, 6)
	})

	test("sits beside a dot in the middle of the plot", () => {
		const place = viewingLabelAt(chart, mid, chart.plot.bottom, box)
		expect(place.side).toBe("right")
		expect(place.x).toBeCloseTo(mid + GAP, 6)
		expect(place.band).toBe(false)
	})

	test("sits at the plot's top, still beside the dot, when nowhere beside it clears the line", () => {
		const tall = { width: 40, height: chart.plot.bottom - chart.plot.top + 10 }
		const place = viewingLabelAt(chart, mid, chart.plot.bottom, tall)
		expect(place.band).toBe(false)
		expect(place.y).toBe(chart.plot.top)
		expect(place.x).toBeCloseTo(mid + GAP, 6)
	})
})
