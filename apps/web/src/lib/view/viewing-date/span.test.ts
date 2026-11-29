import { describe, expect, test } from "bun:test"
import { SPAN_PAGES, spanOf, spanParam, usesSpan } from "./span"

describe("the span in the address", () => {
	test("only year asks for years; a missing or unknown value is a month", () => {
		expect(spanOf("year")).toBe("year")
		for (const raw of ["", "month", "yearly", "YEAR"]) expect(spanOf(raw)).toBe("month")
	})

	test("months leave the parameter out, and years write it", () => {
		expect(spanParam("month")).toBe("")
		expect(spanParam("year")).toBe("year")
	})

	test("only Cash flow honours the span", () => {
		expect(SPAN_PAGES).toEqual(["/cash-flow/"])
		expect(usesSpan("/cash-flow/")).toBe(true)
		for (const path of ["/", "/tax/", "/net-worth/", "/cash-flow", ""])
			expect(usesSpan(path)).toBe(false)
	})
})
