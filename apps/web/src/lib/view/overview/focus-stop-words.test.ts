import { describe, expect, test } from "bun:test"
import type { PlotBox } from "./focus-chart-axis"
import { stopWordsAt } from "./focus-stop-words"

const PLOT: PlotBox = { left: 0, right: 400, top: 10, bottom: 100 }
const FLAT = [
	{ x: 0, y: 60 },
	{ x: 200, y: 60 },
]
const HIGH = [
	{ x: 0, y: 20 },
	{ x: 200, y: 20 },
]

describe("stopWordsAt", () => {
	test("sits right of the pole until the stop passes 62% of the width, then left", () => {
		expect(stopWordsAt(FLAT, PLOT, { x: 100, y: 80 }, 400)).toMatchObject({
			x: 110,
			anchor: "start",
		})
		expect(stopWordsAt(FLAT, PLOT, { x: 250, y: 80 }, 400)).toMatchObject({ x: 246, anchor: "end" })
	})

	test("hangs 16px under the line's lowest point in the box's span, so it reads as the pennant's", () => {
		expect(stopWordsAt(FLAT, PLOT, { x: 100, y: 60 }, 400).y).toBe(76)
		const rising = [
			{ x: 0, y: 70 },
			{ x: 200, y: 20 },
		]
		expect(stopWordsAt(rising, PLOT, { x: 100, y: 45 }, 400).y).toBe(61)
	})

	test("sits above the line when under it would leave the plot", () => {
		const low = [
			{ x: 0, y: 90 },
			{ x: 200, y: 90 },
		]
		expect(stopWordsAt(low, PLOT, { x: 100, y: 90 }, 400).y).toBe(75)
		expect(stopWordsAt(HIGH, PLOT, { x: 100, y: 95 }, 400).y).toBe(22)
	})

	test("slides left to end inside the plot when the words would run past its right edge", () => {
		const narrow: PlotBox = { left: 0, right: 320, top: 10, bottom: 100 }
		expect(stopWordsAt(FLAT, narrow, { x: 215, y: 60 }, 360)).toMatchObject({
			x: 180,
			anchor: "start",
		})
		expect(stopWordsAt(FLAT, narrow, { x: 160, y: 60 }, 360)).toMatchObject({
			x: 170,
			anchor: "start",
		})
	})
})
