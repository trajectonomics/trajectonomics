import { describe, expect, test } from "bun:test"
import { monthChoices } from "./months"
import type { ViewingRange } from "./range"

const RANGE: ViewingRange = { first: "2030-11", asOf: "2031-01", last: "2031-02" }

describe("monthChoices", () => {
	test("lists every month in the range, oldest first, with the page's month label", () => {
		expect(monthChoices(RANGE)).toEqual([
			{ id: "month:2030-11", label: "Nov 2030", detail: "", month: "2030-11", kind: "month" },
			{ id: "month:2030-12", label: "Dec 2030", detail: "", month: "2030-12", kind: "month" },
			{ id: "month:2031-01", label: "Jan 2031", detail: "", month: "2031-01", kind: "month" },
			{ id: "month:2031-02", label: "Feb 2031", detail: "", month: "2031-02", kind: "month" },
		])
	})

	test("holds the As-of month and both ends of the range", () => {
		const choices = monthChoices(RANGE)
		expect(choices.map((one) => one.month)).toContain(RANGE.asOf)
		expect(choices[0]?.month).toBe(RANGE.first)
		expect(choices.at(-1)?.month).toBe(RANGE.last)
	})

	test("offers one month when the range holds only the As-of month", () => {
		expect(monthChoices({ first: "2031-01", asOf: "2031-01", last: "2031-01" })).toEqual([
			{ id: "month:2031-01", label: "Jan 2031", detail: "", month: "2031-01", kind: "month" },
		])
	})

	test("crosses a year boundary without skipping a month", () => {
		const choices = monthChoices({ first: "2030-12", asOf: "2031-01", last: "2031-01" })
		expect(choices.map((one) => one.label)).toEqual(["Dec 2030", "Jan 2031"])
	})
})
