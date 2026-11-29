import { describe, expect, test } from "bun:test"
import { yearStartFor } from "./year-start"

describe("the hosted Reporting-year start", () => {
	test("is January with no note, even when a month is stored", () => {
		for (const search of ["", "?demo=1", "?cash=month"])
			expect(yearStartFor(search, 4)).toEqual({ yearStart: 1, demoNote: false })
	})
})
