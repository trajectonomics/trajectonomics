import { describe, expect, test } from "bun:test"
import { parseYearStart, serializeYearStart, YEAR_START_KEY } from "./preferences"

describe("the stored Reporting-year start", () => {
	test("names the storage key the display setting writes", () => {
		expect(YEAR_START_KEY).toBe("traj.yearStart")
	})

	test("reads the twelve month strings", () => {
		for (let month = 1; month <= 12; month++) expect(parseYearStart(String(month))).toBe(month)
		expect(parseYearStart("1")).toBe(1)
		expect(parseYearStart("12")).toBe(12)
	})

	test("falls back to January for anything else", () => {
		for (const raw of [null, "", "0", "13", "4.5", " 4", "04", "January", "-1", "  ", "1e1"])
			expect(parseYearStart(raw)).toBe(1)
	})

	test("writes a month as its number", () => {
		expect(serializeYearStart(4)).toBe("4")
		expect(serializeYearStart(12)).toBe("12")
		expect(parseYearStart(serializeYearStart(11))).toBe(11)
	})
})
