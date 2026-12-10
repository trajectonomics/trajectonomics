import { describe, expect, test } from "bun:test"
import type { ViewingRange } from "./range"
import {
	reportingYearChoices,
	reportingYearClosed,
	reportingYearMatches,
	reportingYearMonth,
	reportingYearWords,
} from "./reporting-year"

const RANGE: ViewingRange = { first: "2026-01", asOf: "2026-10", last: "2028-12" }
const APRIL: ViewingRange = { first: "2026-01", asOf: "2026-10", last: "2028-12" }

describe("the Reporting-year menu", () => {
	test("words name the year from January, and both years when the start moves", () => {
		expect(reportingYearWords(2027, 1)).toBe("2027")
		expect(reportingYearWords(2026, 4)).toBe("2026–27")
		expect(reportingYearWords(2027, 11)).toBe("2027–28")
	})

	test("lists the As-of year first as This year, then the horizon's, with its months", () => {
		const choices = reportingYearChoices(RANGE, 1)
		expect(choices.map((one) => one.id)).toEqual(["year:2026", "year:2027", "year:2028"])
		expect(choices[0]).toEqual({
			id: "year:2026",
			label: "This year",
			detail: "Jan – Dec 2026",
			month: "2026-10",
			kind: "year",
		})
		expect(choices[1]).toMatchObject({ label: "2027", detail: "Jan – Dec 2027" })
	})

	test("the detail is clamped to the range, and a year outside it is dropped", () => {
		const short: ViewingRange = { first: "2026-11", asOf: "2026-10", last: "2027-06" }
		const choices = reportingYearChoices(short, 1)
		expect(choices.map((one) => one.id)).toEqual(["year:2026", "year:2027"])
		expect(choices[0]?.detail).toBe("Nov – Dec 2026")
		expect(choices[1]?.detail).toBe("Jan – Jun 2027")
	})

	test("the As-of year writes the As-of month; another writes its last month, clamped", () => {
		expect(reportingYearMonth(2026, 1, RANGE)).toBe("2026-10")
		expect(reportingYearMonth(2027, 1, RANGE)).toBe("2027-12")
		expect(reportingYearMonth(2099, 1, RANGE)).toBe("2028-12")
		expect(reportingYearMonth(2027, 4, APRIL)).toBe("2028-03")
	})

	test("the closed words name the Reporting year and its basis", () => {
		expect(reportingYearClosed("2026-10", RANGE, 1)).toBe("Reporting year 2026")
		expect(reportingYearClosed("2027-03", RANGE, 1)).toBe("Reporting year 2027")
		expect(reportingYearClosed("2027-02", APRIL, 4)).toBe("Reporting year 2026–27 · from April")
	})

	test("a typed year or month jumps to its Reporting year; other text filters", () => {
		const choices = reportingYearChoices(RANGE, 1)
		expect(reportingYearMatches("2027", choices, RANGE, 1)[0]).toEqual({
			id: "typed",
			label: "Go to 2027",
			detail: "",
			month: "2027-12",
			kind: "typed",
		})
		expect(reportingYearMatches("May 2028", choices, RANGE, 1)[0]?.month).toBe("2028-12")
		expect(reportingYearMatches("nonsense", choices, RANGE, 1)).toEqual([])
		expect(reportingYearMatches("2099", choices, RANGE, 1)).toEqual([])
		expect(reportingYearMatches("", choices, RANGE, 1)).toEqual(choices)
	})

	test("a typed hyphen finds the year the menu writes with a dash", () => {
		const choices = reportingYearChoices(APRIL, 4)
		const found = reportingYearMatches("2027-28", choices, APRIL, 4)
		expect(found.map((one) => one.label)).toEqual(["2027–28"])
	})

	test("at an April start the years run April to March and write March", () => {
		const choices = reportingYearChoices(APRIL, 4)
		expect(choices[0]).toMatchObject({ label: "This year", detail: "Apr 2026 – Mar 2027" })
		expect(choices[1]).toMatchObject({
			label: "2027–28",
			detail: "Apr 2027 – Mar 2028",
			month: "2028-03",
		})
		expect(choices[2]?.detail).toBe("Apr – Dec 2028")
		expect(reportingYearMatches("2027", choices, APRIL, 4)[0]?.month).toBe("2028-03")
	})
})
