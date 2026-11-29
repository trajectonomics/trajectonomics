import { describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../../contract"
import { demoMonthsNote } from "./demo-months"
import { reportingRunFixture } from "./fixtures.test-support"

function withoutMonths(): ProjectionRun {
	const run = reportingRunFixture()
	return {
		...run,
		tables: run.tables.filter(
			(table) => table.name !== "cashflowMonths" && table.name !== "cashflowMonthTotals",
		),
	}
}

describe("the Demo's missing-months note", () => {
	test("names the run's last month span and links to the year after it", () => {
		expect(demoMonthsNote(reportingRunFixture(), "2027-03")).toEqual({
			sentence: "The demo has months up to Dec 2026. Your own plan shows every month.",
			link: "See 2027 as a year →",
			href: "/cash-flow/?span=year",
		})
	})

	test("a month in a later year links to that year", () => {
		expect(demoMonthsNote(reportingRunFixture(), "2030-06")?.link).toBe("See 2030 as a year →")
	})

	test("a run with no month spans has one sentence and no link", () => {
		expect(demoMonthsNote(withoutMonths(), "2027-03")).toEqual({
			sentence: "The demo has no months to show here.",
			link: null,
			href: "/cash-flow/?span=year",
		})
	})
})
