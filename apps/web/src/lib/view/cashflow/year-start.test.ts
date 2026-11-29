import { describe, expect, test } from "bun:test"
import { yearStartFor } from "./year-start"

describe("the effective Reporting-year start", () => {
	test("the Demo groups years from January and says why when another month is stored", () => {
		expect(yearStartFor("?demo=1", 4)).toEqual({ yearStart: 1, demoNote: true })
	})

	test("the Demo with January stored needs no note", () => {
		expect(yearStartFor("?demo=1", 1)).toEqual({ yearStart: 1, demoNote: false })
	})

	test("a person's own plan uses their month, with no note", () => {
		expect(yearStartFor("", 4)).toEqual({ yearStart: 4, demoNote: false })
		expect(yearStartFor("?cash=month", 11)).toEqual({ yearStart: 11, demoNote: false })
	})
})
