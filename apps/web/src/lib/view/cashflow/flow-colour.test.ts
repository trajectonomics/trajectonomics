import { describe, expect, test } from "bun:test"
import { flowColour } from "./flow-colour"

describe("flowColour", () => {
	test("keeps the income colour for every source of money", () => {
		for (const key of ["income", "payout", "employer", "withdrawal", "drawn", "refund"]) {
			expect(flowColour(key, 0)).toBe("fill-success/70")
			expect(flowColour(key, 7)).toBe("fill-success/70")
		}
	})

	test("colours left over with the accent, spelled as the CLI or the flow diagram does", () => {
		expect(flowColour("left over", 3)).toBe("fill-accent")
		expect(flowColour("left-over", 3)).toBe("fill-accent")
	})

	test("gives each other use the next chart colour, cycling after five", () => {
		expect([0, 1, 2, 3, 4, 5, 6].map((index) => flowColour("spending", index))).toEqual([
			"fill-chart-5",
			"fill-chart-1",
			"fill-chart-3",
			"fill-chart-2",
			"fill-chart-4",
			"fill-chart-5",
			"fill-chart-1",
		])
		expect(flowColour("tax", 0)).toBe(flowColour("spending", 0))
		expect(flowColour("spending", -1)).toBe("fill-chart-4")
	})

	test("keeps neighbours apart, including the one before the accent's left over", () => {
		const cycle = [0, 1, 2, 3, 4].map((index) => flowColour("category", index))
		for (let index = 0; index < cycle.length; index += 1) {
			expect(cycle[index]).not.toBe(cycle[(index + 1) % cycle.length])
		}
		expect(cycle.at(-1)).not.toBe(flowColour("left-over", 5))
	})
})
