import { describe, expect, test } from "bun:test"
import { type PlottedDot, type ScatterPoint, scatterAriaLabel, scatterGeometry } from "./scatter"
import { labelMode, ladders } from "./scatter-ladder"

function point(x: number, y: number, key = "claude"): ScatterPoint {
	return { key, label: key, x, y }
}

function plotted(overrides: Partial<PlottedDot> = {}): PlottedDot {
	return { key: "dot", label: "dot", x: 0, y: 0, cx: 0, cy: 0, ...overrides }
}

describe("scatterGeometry", () => {
	test("has nothing to draw without a dot", () => {
		expect(scatterGeometry([])).toBeNull()
	})

	test("puts the smallest value at the bottom left and the largest at the top right", () => {
		const chart = scatterGeometry([point(0, 0, "a"), point(100, 100, "b")])
		if (chart === null) throw new Error("no chart")
		expect(chart.dots[0]?.cx).toBeCloseTo(80, 6)
		expect(chart.dots[0]?.cy).toBeCloseTo(304, 6)
		expect(chart.dots[1]?.cx).toBeCloseTo(696, 6)
		expect(chart.dots[1]?.cy).toBeCloseTo(24, 6)
	})

	test("draws a log axis when one value dwarfs another", () => {
		const chart = scatterGeometry([point(1, 80, "a"), point(1000, 90, "b")])
		if (chart === null) throw new Error("no chart")
		expect(chart.xAxis.kind).toBe("log")
		expect(chart.yAxis.kind).toBe("linear")
	})

	test("keeps a fixed x domain", () => {
		const chart = scatterGeometry([point(50, 10)], [0, 100])
		expect(chart?.xAxis.min).toBe(0)
		expect(chart?.xAxis.max).toBe(100)
	})

	test("spreads dots across a high floor instead of crowding the right edge", () => {
		const chart = scatterGeometry([point(88, 10, "a"), point(100, 20, "b")], [88, 100])
		if (chart === null) throw new Error("no chart")
		expect(chart.dots[0]?.cx).toBeCloseTo(80, 6)
		expect(chart.dots[1]?.cx).toBeCloseTo(696, 6)
	})

	test("shades the area above the median on both axes", () => {
		const chart = scatterGeometry([point(10, 10, "a"), point(20, 20, "b"), point(30, 30, "c")])
		if (chart === null) throw new Error("no chart")
		// The median of each axis is 20, on a 0..30 domain shared by both.
		expect(chart.best.x).toBeCloseTo(80 + (20 / 30) * 616, 6)
		expect(chart.best.y).toBe(24)
		expect(chart.best.height).toBeCloseTo((1 - 20 / 30) * 280, 6)
	})

	test("shades the upper-right third when there are fewer than three dots", () => {
		const chart = scatterGeometry([point(10, 10, "a"), point(20, 20, "b")])
		if (chart === null) throw new Error("no chart")
		expect(chart.best.x).toBeCloseTo(80 + (2 / 3) * 616, 6)
		expect(chart.best.y).toBe(24)
		expect(chart.best.height).toBeCloseTo((1 / 3) * 280, 6)
	})
})

describe("scatterAriaLabel", () => {
	test("names both axes and every plan", () => {
		expect(
			scatterAriaLabel(
				[point(1, 2, "claude"), { ...point(2, 3, "cursor"), label: "Cursor" }],
				"API value per $1",
				"Tokens per $1",
			),
		).toBe(
			"Scatter chart of Tokens per $1 against API value per $1 for 2 plans. Plans: claude, Cursor.",
		)
	})
})

describe("ladders", () => {
	test("groups dots by plan and orders each plan's tiers by price", () => {
		const groups = ladders([
			plotted({ key: "claude:Pro", plan: "claude", price: 4.62, cx: 10, cy: 20 }),
			plotted({ key: "cursor:Premium", plan: "cursor", price: 46.15, cx: 30, cy: 40 }),
			plotted({ key: "claude:Max", plan: "claude", price: 23.08, cx: 50, cy: 60 }),
		])
		expect(groups.map((group) => group.plan)).toEqual(["claude", "cursor"])
		expect(groups[0]?.members).toEqual(["claude:Max", "claude:Pro"])
		expect(groups[0]?.path).toEqual([
			{ cx: 50, cy: 60 },
			{ cx: 10, cy: 20 },
		])
	})

	test("heads each ladder at its most expensive dot", () => {
		const groups = ladders([
			plotted({ key: "cheap", plan: "claude", price: 1 }),
			plotted({ key: "dear", plan: "claude", price: 2 }),
		])
		expect(groups[0]?.head).toBe("dear")
	})

	test("sorts a dot with no price last", () => {
		const groups = ladders([
			plotted({ key: "unpriced", plan: "claude", price: null }),
			plotted({ key: "priced", plan: "claude", price: 1 }),
		])
		expect(groups[0]?.members).toEqual(["priced", "unpriced"])
		expect(groups[0]?.head).toBe("priced")
	})

	test("gives a group of one an empty path", () => {
		const groups = ladders([plotted({ key: "solo", plan: "cursor", price: 10 })])
		expect(groups[0]).toMatchObject({ plan: "cursor", head: "solo", path: [], members: ["solo"] })
	})

	test("makes a dot without a plan its own group", () => {
		const groups = ladders([
			plotted({ key: "first" }),
			plotted({ key: "second", cx: 50 }),
			plotted({ key: "claude:Max", plan: "claude", price: 20 }),
		])
		expect(groups.map((group) => group.plan)).toEqual(["first", "second", "claude"])
		expect(groups[0]?.members).toEqual(["first"])
	})
})

describe("labelMode", () => {
	test("chooses hover when two dots sit 10 apart", () => {
		const group = ladders([
			plotted({ key: "a", plan: "claude", price: 2, cx: 0, cy: 0 }),
			plotted({ key: "b", plan: "claude", price: 1, cx: 10, cy: 0 }),
		])[0]
		if (group === undefined) throw new Error("no group")
		expect(labelMode(group)).toBe("hover")
	})

	test("chooses names when two dots sit 100 apart", () => {
		const group = ladders([
			plotted({ key: "a", plan: "claude", price: 2, cx: 0, cy: 0 }),
			plotted({ key: "b", plan: "claude", price: 1, cx: 100, cy: 0 }),
		])[0]
		if (group === undefined) throw new Error("no group")
		expect(labelMode(group)).toBe("names")
	})

	test("chooses names when a group has one dot", () => {
		const group = ladders([plotted({ key: "solo", plan: "claude", price: 1 })])[0]
		if (group === undefined) throw new Error("no group")
		expect(labelMode(group)).toBe("names")
	})
})
