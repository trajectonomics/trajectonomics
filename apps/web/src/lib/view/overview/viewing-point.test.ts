import { describe, expect, test } from "bun:test"
import type { ViewingRange } from "../viewing-date/range"
import { monthly } from "../viewing-date/rows.test-support"
import type { ChartRow, FocusLine, PlotBox } from "./focus-chart-axis"
import { viewingPoint } from "./viewing-point"

const AS_OF: ChartRow = { to: "2026-10-31", y: 100 }
const LINE: FocusLine = { past: [AS_OF], future: [AS_OF, { to: "2027-10-31", y: 200 }] }
const PLOT: PlotBox = { left: 12, right: 188, top: 16, bottom: 144 }
const RANGE: ViewingRange = { first: "2026-10", asOf: "2026-10", last: "2027-10" }

describe("viewingPoint", () => {
	test("falls back to the As-of month and point when no marker is drawn", () => {
		const point = viewingPoint(LINE, null, null, PLOT, "THB")
		expect(point.month).toBe("2026-10")
		expect(point.stops).toEqual([])
		expect(point.rows).toHaveLength(2)
		expect(point.x).toBe(PLOT.left)
		expect(point.y).toBeCloseTo((PLOT.top + PLOT.bottom) / 2, 6)
	})

	test("uses the viewing dot's month, x and y when a marker is drawn", () => {
		const point = viewingPoint(
			LINE,
			{
				month: "2027-10",
				range: RANGE,
				at: { kind: "future", row: monthly("2027-10-31", "200.00") },
			},
			null,
			PLOT,
			"THB",
		)
		expect(point.month).toBe("2027-10")
		expect(point.stops.find((stop) => stop.month === "2027-10")?.x).toBe(PLOT.right)
		expect(point.x).toBe(PLOT.right)
		expect(point.y).toBeCloseTo(PLOT.top, 6)
	})
})
