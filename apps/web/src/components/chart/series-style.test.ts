import { describe, expect, test } from "bun:test"
import { fillOpacity } from "./series-style"

/** The lowest opacity each wide fill may take and still clear 3:1 on cream, in `WIDE_FILLS` order. */
const FLOORS = [0.5, 0.75, 0.65, 0.8] as const

describe("fillOpacity", () => {
	test("no round or fade of any colour drops under its colour's floor", () => {
		for (let index = 0; index < 8; index += 1) {
			const floor = FLOORS[index % FLOORS.length] ?? 0.8
			expect(fillOpacity(index)).toBeGreaterThanOrEqual(floor)
			expect(fillOpacity(index, true)).toBeGreaterThanOrEqual(floor)
		}
	})

	test("a faded bar is lighter than its own bar, and the second round lighter than the first", () => {
		for (let index = 0; index < 4; index += 1) {
			expect(fillOpacity(index, true)).toBeLessThan(fillOpacity(index))
			expect(fillOpacity(index + 4, true)).toBeLessThan(fillOpacity(index + 4))
			expect(fillOpacity(index + 4)).toBeLessThan(fillOpacity(index))
		}
	})
})
