import { describe, expect, test } from "bun:test"
import { reportingYearOf, snapshotBreakdownFlags } from "./breakdown"

describe("reportingYearOf", () => {
	test("a month before the year's start belongs to the year before", () => {
		expect(reportingYearOf("2026-03", 4)).toBe(2025)
		expect(reportingYearOf("2026-04", 4)).toBe(2026)
		expect(reportingYearOf("2026-11", 4)).toBe(2026)
	})

	test("a January year is its own calendar year", () => {
		expect(reportingYearOf("2026-01", 1)).toBe(2026)
		expect(reportingYearOf("2026-12", 1)).toBe(2026)
	})
})

describe("the Snapshot's Reporting flags", () => {
	test("always ask for the months of the first January year", () => {
		expect(snapshotBreakdownFlags()).toEqual([
			"--breakdown-years",
			"--breakdown-months",
			"first",
			"--year-start",
			"1",
		])
	})
})
