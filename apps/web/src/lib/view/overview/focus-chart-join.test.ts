import { describe, expect, test } from "bun:test"
import { focusChart } from "./focus-chart"
import type { FocusLine } from "./focus-chart-paths"

const END = "2032-12-31"

describe("the As-of mark on the focus chart", () => {
	test("is not drawn on a plan month when the As-of states no value", () => {
		const line: FocusLine = {
			past: [
				{ to: "2029-12-31", y: 50 },
				{ to: "2030-12-31", y: null },
			],
			future: [
				{ to: "2030-12-31", y: null },
				{ to: "2031-12-31", y: 100 },
				{ to: "2032-12-31", y: 200 },
			],
		}
		expect(focusChart(line, null, END, 200, 200).join).toBeNull()
	})

	test("is not drawn with no history before the As-of to join", () => {
		const asOf = { to: "2030-12-31", y: 0 }
		const line: FocusLine = { past: [asOf], future: [asOf, { to: "2032-12-31", y: 200 }] }
		expect(focusChart(line, null, END, 200, 200).join).toBeNull()
	})
})
