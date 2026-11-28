import { describe, expect, test } from "bun:test"
import type { ViewingRange } from "../viewing-date/range"
import { type PlotBox, xOf } from "./focus-chart-axis"
import { type MarkerStop, markerDate, markerKey, markerStops, nearestMonth } from "./viewing-marker"

const RANGE: ViewingRange = { first: "2024-11", asOf: "2026-10", last: "2053-12" }

describe("markerKey", () => {
	test("moves one month, one year, to the As-of and to the last month", () => {
		for (const key of ["ArrowRight", "ArrowUp"])
			expect(markerKey(key, "2031-06", RANGE)).toBe("2031-07")
		for (const key of ["ArrowLeft", "ArrowDown"])
			expect(markerKey(key, "2031-06", RANGE)).toBe("2031-05")
		expect(markerKey("PageUp", "2031-06", RANGE)).toBe("2032-06")
		expect(markerKey("PageDown", "2031-06", RANGE)).toBe("2030-06")
		expect(markerKey("Home", "2031-06", RANGE)).toBe("2026-10")
		expect(markerKey("End", "2031-06", RANGE)).toBe("2053-12")
		expect(markerKey("Tab", "2031-06", RANGE)).toBeNull()
	})

	test("stops at both ends of the range", () => {
		expect(markerKey("ArrowLeft", "2024-11", RANGE)).toBe("2024-11")
		expect(markerKey("ArrowDown", "2024-11", RANGE)).toBe("2024-11")
		expect(markerKey("PageDown", "2024-11", RANGE)).toBe("2024-11")
		expect(markerKey("ArrowRight", "2053-12", RANGE)).toBe("2053-12")
		expect(markerKey("ArrowUp", "2053-12", RANGE)).toBe("2053-12")
		expect(markerKey("PageUp", "2053-12", RANGE)).toBe("2053-12")
		expect(markerKey("Home", "2053-12", RANGE)).toBe("2026-10")
		expect(markerKey("End", "2024-11", RANGE)).toBe("2053-12")
	})
})

describe("nearestMonth", () => {
	const stops: MarkerStop[] = [
		{ month: "2024-11", x: 0 },
		{ month: "2026-10", x: 10 },
		{ month: "2053-12", x: 20 },
	]

	test("picks the month whose stop is closest to an x, and nothing on an empty chart", () => {
		expect(nearestMonth(9, stops)).toBe("2026-10")
		expect(nearestMonth(14, stops)).toBe("2026-10")
		expect(nearestMonth(16, stops)).toBe("2053-12")
		expect(nearestMonth(-50, stops)).toBe("2024-11")
		expect(nearestMonth(10, [])).toBeNull()
	})
})

describe("markerStops", () => {
	test("places one stop per month on the chart's date axis", () => {
		const plot: PlotBox = { left: 12, right: 612, top: 16, bottom: 174 }
		const rows = [
			{ to: "2024-11-30", y: 0 },
			{ to: "2026-10-31", y: 1 },
			{ to: "2053-12-31", y: 2 },
		]
		const stops = markerStops(RANGE, (month) => markerDate(month, RANGE, rows), rows, null, plot)
		expect(stops).toHaveLength(350)
		expect(stops[0]?.month).toBe("2024-11")
		expect(stops[0]?.x).toBe(xOf("2024-11-30", rows, null, plot))
		expect(stops.at(-1)?.month).toBe("2053-12")
		expect(stops.at(-1)?.x).toBe(xOf("2053-12-31", rows, null, plot))
	})
})
