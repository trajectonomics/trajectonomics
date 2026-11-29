import { describe, expect, test } from "bun:test"
import { focusChart } from "./focus-chart"
import type { ChartRow, FocusLine } from "./focus-chart-paths"
import { viewingAreas, viewingAreasFor } from "./viewing-area"

const ROWS: ChartRow[] = [
	{ to: "2030-12-31", y: 0 },
	{ to: "2031-12-31", y: 100 },
	{ to: "2032-12-31", y: 200 },
]
const LINE: FocusLine = { past: [], future: ROWS }
const END = "2032-12-31"
const CHART = focusChart(LINE, "2031-06-30", END, 200, 200)

function pixel(value: number): string {
	return String(Number(value.toFixed(2)))
}

describe("viewingAreas", () => {
	test("a split mid-segment starts both areas at the interpolated point", () => {
		const stop = CHART.stop
		if (stop === null) throw new Error("the chart has a stop")
		const areas = viewingAreas(CHART, stop.x)
		const at = `${pixel(stop.x)} ${pixel(stop.y)}`
		expect(areas?.after.startsWith(`M${at}`)).toBe(true)
		expect(areas?.after.endsWith("Z")).toBe(true)
		expect(areas?.before).toContain(`L${at}`)
	})

	test("an x before the first point covers everything, and one after the last is empty", () => {
		const first = CHART.first
		const last = CHART.last
		if (first === null || last === null) throw new Error("the chart has points")
		const beginning = viewingAreas(CHART, first.x - 1)
		expect(beginning?.after.startsWith(`M${pixel(first.x)}`)).toBe(true)
		expect(beginning?.before).toBe("")
		const end = viewingAreas(CHART, last.x + 1)
		expect(end?.after).toBe("")
		expect(end?.before.startsWith(`M${pixel(first.x)}`)).toBe(true)
	})

	test("a history gap keeps two subpaths in the after area", () => {
		const line: FocusLine = {
			past: [
				{ to: "2028-12-31", y: 50 },
				{ to: "2029-12-31", y: 100 },
				{ to: "2030-06-30", y: null },
				{ to: "2030-12-31", y: 150 },
			],
			future: [{ to: "2030-12-31", y: 150 }, ...ROWS],
		}
		const chart = focusChart(line, "2031-06-30", END, 200, 200)
		const areas = viewingAreas(chart, 80)
		const later = chart.pastRuns[1]?.[0]
		if (later === undefined) throw new Error("the history has a later run")
		expect(areas?.after.match(/ Z/g)).toHaveLength(2)
		expect(areas?.after.startsWith(`M${pixel(later.x)} `)).toBe(true)
	})

	test("a null x gives no areas", () => {
		expect(viewingAreas(CHART, null)).toBeNull()
	})
})

describe("viewingAreasFor", () => {
	test("keeps the old split without a viewing marker, and draws no accent for a plan with no stop", () => {
		expect(viewingAreasFor(CHART, null)).toBeNull()
		expect(viewingAreasFor(focusChart(LINE, null, END, 200, 200), 100)).toBeNull()
		expect(viewingAreasFor(CHART, 100)).not.toBeNull()
	})
})
