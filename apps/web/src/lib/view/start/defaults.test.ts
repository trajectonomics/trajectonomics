import { describe, expect, test } from "bun:test"
import {
	birthMonthOf,
	birthYearChoices,
	birthYearOf,
	defaultBorn,
	defaultHolder,
	defaultLife,
	firstJobYear,
	LIFE_OPTIONS,
	lifeChoices,
	MONTHS,
} from "./defaults"

const AS_OF = "2026-11-30"

describe("a first jobber's defaults", () => {
	test("is 23 this year, born in June at the As-of year less 23", () => {
		expect(firstJobYear(AS_OF)).toBe(2003)
		expect(defaultBorn(AS_OF)).toBe("2003-06")
		expect(defaultHolder(AS_OF)).toEqual({
			id: "me",
			name: "",
			role: "holder",
			born: "2003-06",
			lifeExpectancy: 90,
		})
	})

	test("labels every birth year with the age it turns this year", () => {
		const choices = birthYearChoices(AS_OF, 2003)
		expect(choices).toContainEqual({ value: 2003, label: "2003 · turns 23 this year" })
		expect(choices).toContainEqual({ value: 2026, label: "2026 · turns 0 this year" })
		expect(birthYearOf("2003-06")).toBe(2003)
		expect(birthMonthOf("2003-06")).toBe("06")
	})

	test("keeps a stored year the range does not offer", () => {
		const choices = birthYearChoices(AS_OF, 1900, 100)
		expect(choices.some((choice) => choice.value === 1900)).toBe(true)
		expect(choices.map((choice) => choice.value)).toEqual(
			[...choices.map((choice) => choice.value)].sort((a, b) => a - b),
		)
	})

	test("starts on June", () => {
		expect(MONTHS.find((month) => month.value === "06")?.label).toBe("June")
	})
})

describe("the life-expectancy default", () => {
	test("is 90 for a woman, 85 for a man and 90 when not listed", () => {
		expect(defaultLife({ role: "holder", gender: "woman" })).toBe(90)
		expect(defaultLife({ role: "holder", gender: "man" })).toBe(85)
		expect(defaultLife({ role: "holder" })).toBe(90)
	})

	test("is never below the person's age this year plus five, capped at 100", () => {
		expect(defaultLife({ role: "holder", gender: "woman", born: "1940-06", asOf: AS_OF })).toBe(91)
		expect(defaultLife({ role: "holder", gender: "man", born: "1940-06", asOf: AS_OF })).toBe(91)
		expect(
			defaultLife({ role: "dependent", relation: "parent", born: "1920-06", asOf: AS_OF }),
		).toBe(100)
		expect(defaultLife({ role: "holder", gender: "woman", born: "2003-06", asOf: AS_OF })).toBe(90)
	})

	test("is 90 for a child, and 85 for a parent or someone else", () => {
		expect(defaultLife({ role: "dependent", relation: "child" })).toBe(90)
		expect(defaultLife({ role: "dependent", relation: "parent" })).toBe(85)
		expect(defaultLife({ role: "dependent", relation: "other" })).toBe(85)
	})

	test("offers 75 to 100, and a stored age the six lack", () => {
		expect(lifeChoices(90)).toEqual(LIFE_OPTIONS)
		expect(lifeChoices(83)).toEqual([75, 80, 83, 85, 90, 95, 100])
	})
})
