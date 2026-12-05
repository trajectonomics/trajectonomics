import { describe, expect, test } from "bun:test"
import type { PlottedDot, ScatterPoint } from "./scatter"
import { scatterGeometry } from "./scatter"
import { coincidentMarks } from "./scatter-marks"

function point(key: string, label: string, x: number, y: number, price: number): ScatterPoint {
	return { key, label, x, y, plan: "claude", price }
}

function placed(key: string, label: string, cx: number, cy: number, price: number): PlottedDot {
	return { key, label, x: 0, y: 0, cx, cy, plan: "claude", price }
}

describe("coincident marks", () => {
	test("merges tiers that share a point into one label, cheapest first", () => {
		const chart = scatterGeometry([
			point("claude:Ultra", "Claude Ultra", 10, 20, 46),
			point("claude:Max", "Claude Max", 10, 20, 23),
			point("claude:Pro", "Claude Pro", 10, 20, 4.6),
		])
		if (chart === null) throw new Error("no chart")
		const marks = coincidentMarks(chart.dots)
		expect(marks).toHaveLength(1)
		expect(marks[0]?.label).toBe("Claude Pro · Max · Ultra")
		expect(marks[0]?.members.map((member) => member.key)).toEqual([
			"claude:Pro",
			"claude:Max",
			"claude:Ultra",
		])
	})

	test("keeps a separate label on every distinct point", () => {
		const chart = scatterGeometry([
			point("alpha", "Alpha", 0, 0, 1),
			point("beta", "Beta", 100, 100, 2),
		])
		if (chart === null) throw new Error("no chart")
		const marks = coincidentMarks(chart.dots)
		expect(marks.map((mark) => mark.label)).toEqual(["Alpha", "Beta"])
		expect(marks.every((mark) => mark.members.length === 1)).toBe(true)
	})

	test("merges centres a few pixels apart and leaves a distant point alone", () => {
		const marks = coincidentMarks([
			placed("claude:Pro", "Claude Pro", 0, 0, 4.6),
			placed("claude:Max", "Claude Max", 3, 0, 23),
			placed("cursor", "Cursor", 40, 0, 20),
		])
		expect(marks.map((mark) => mark.label)).toEqual(["Claude Pro · Max", "Cursor"])
	})
})
