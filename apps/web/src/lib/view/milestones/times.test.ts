import { describe, expect, test } from "bun:test"
import { placesOf, timesOf, timesText } from "./times"

describe("times as the form's text", () => {
	test("a whole number is num over 1, one place over 10 and two over 100", () => {
		expect(timesOf("25")).toEqual({ num: 25, den: 1 })
		expect(timesOf("27.5")).toEqual({ num: 275, den: 10 })
		expect(timesOf("0.25")).toEqual({ num: 25, den: 100 })
		expect(timesOf("1.5")).toEqual({ num: 15, den: 10 })
	})

	test("a stored ratio is shown back by the same string operations", () => {
		expect(timesText(25, 1)).toBe("25")
		expect(timesText(275, 10)).toBe("27.5")
		expect(timesText(25, 100)).toBe("0.25")
		expect(timesText(5, 100)).toBe("0.05")
		expect(timesText(7, 10)).toBe("0.7")
	})

	test("a den the form cannot show stays a ratio, and placesOf says which it can", () => {
		expect(timesText(1, 3)).toBe("1/3")
		expect(placesOf(1)).toBe(0)
		expect(placesOf(10)).toBe(1)
		expect(placesOf(100)).toBe(2)
		expect(placesOf(3)).toBeNull()
	})

	test("text that is not digits with at most two places is refused, never rounded", () => {
		for (const text of ["", " ", "1.234", "-2", "1,5", "x", ".5", "1."]) {
			expect(timesOf(text)).toBeNull()
		}
		expect(timesOf(" 2.50 ")).toEqual({ num: 250, den: 100 })
	})
})
