import { describe, expect, test } from "bun:test"
import type { PlotBox } from "./focus-chart-axis"
import { stopWordsAt } from "./focus-stop-words"

const PLOT: PlotBox = { left: 0, right: 200, top: 10, bottom: 100 }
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
		expect(stopWordsAt(FLAT, PLOT, { x: 100, y: 80 }, 200)).toMatchObject({
			x: 110,
			anchor: "start",
		})
		expect(stopWordsAt(FLAT, PLOT, { x: 150, y: 80 }, 200)).toMatchObject({
			x: 146,
			anchor: "end",
		})
	})

	test("clears the curve's highest point in the box's span by 4px", () => {
		expect(stopWordsAt(FLAT, PLOT, { x: 100, y: 80 }, 200).y).toBe(56)
	})

	test("never sits lower than the pennant's top, nor above the plot's band", () => {
		expect(stopWordsAt(HIGH, PLOT, { x: 100, y: 80 }, 200).y).toBe(22)
		expect(stopWordsAt(FLAT, PLOT, { x: 100, y: 20 }, 200).y).toBe(22)
	})
})
