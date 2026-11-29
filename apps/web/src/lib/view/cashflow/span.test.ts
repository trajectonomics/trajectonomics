import { describe, expect, test } from "bun:test"
import { reportingRunFixture } from "./fixtures.test-support"
import type { CashflowSpan } from "./span"
import { monthSpans, yearName, yearSpans } from "./span"

/** A span with no figures: `yearName` reads only the year and the CLI's own dates. */
function span(year: number, from: string, to: string, month: string | null = null): CashflowSpan {
	return {
		key: month ?? String(year),
		year,
		month,
		from,
		to,
		partial: true,
		lines: [],
		totals: [],
	}
}

describe("yearName", () => {
	test("a January partial year is named by its number alone", () => {
		expect(yearName(span(2026, "2026-01-31", "2026-12-31"), 1)).toBe("2026")
	})

	test("a year that starts in April is named by the months its own span covers", () => {
		expect(yearName(span(2026, "2026-11-15", "2027-03-31"), 4)).toBe("Nov 2026 to Mar 2027")
		expect(yearName(span(2027, "2027-04-01", "2028-03-31"), 4)).toBe("Apr 2027 to Mar 2028")
	})

	test("one month alone is named by that month", () => {
		expect(yearName(span(2026, "2026-10-01", "2026-10-31", "2026-10"), 4)).toBe("Oct 2026")
	})
})

describe("the spans of a run with the Reporting tables", () => {
	const run = reportingRunFixture()

	test("years come in the CLI's order, each with its own lines and totals", () => {
		const years = yearSpans(run)
		expect(years.map((entry) => entry.key)).toEqual(["2026", "2027"])
		expect(years[0]?.lines).toHaveLength(1)
		expect(years[0]?.totals).toHaveLength(9)
		expect(years[1]?.totals).toHaveLength(6)
	})

	test("the months of the first year come in the CLI's order", () => {
		const months = monthSpans(run)
		expect(months.map((entry) => entry.key)).toEqual(["2026-11", "2026-12"])
		expect(months[0]?.year).toBe(2026)
		expect(months[0]?.lines).toHaveLength(1)
	})
})
