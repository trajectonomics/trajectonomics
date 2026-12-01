import { describe, expect, test } from "bun:test"
import { defaultLife } from "./defaults"
import type { SetupPerson } from "./you"
import { changeWithLife } from "./you-life"

const AS_OF = "2026-12-01"

/** The holder as a saved plan reads back: a woman born June 2003, with the given life expectancy. */
function holder(lifeExpectancy: number): SetupPerson[] {
	return [
		{ id: "me", name: "Ploy", role: "holder", gender: "woman", born: "2003-06", lifeExpectancy },
	]
}

describe("the life guess a card edit moves", () => {
	test("follows a birth-date edit while the life is still the guess", () => {
		const guess = defaultLife({ role: "holder", gender: "woman", born: "2003-06", asOf: AS_OF })
		const change = changeWithLife(holder(guess), "me", { born: "1950-06" }, false, AS_OF)
		expect(change?.lifeExpectancy).toBe(
			defaultLife({ role: "holder", gender: "woman", born: "1950-06", asOf: AS_OF }),
		)
	})

	test("keeps a life chosen on a saved visit, though this visit has not touched it", () => {
		expect(changeWithLife(holder(75), "me", { born: "2003-07" }, false, AS_OF)).toEqual({
			born: "2003-07",
		})
		expect(changeWithLife(holder(75), "me", { gender: "man" }, false, AS_OF)).toEqual({
			gender: "man",
		})
	})
})
