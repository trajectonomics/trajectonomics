import { describe, expect, test } from "bun:test"
import { cashflowSource } from "./at"
import { demoRun } from "./at-months.test-support"
import { reportingRunFixture } from "./fixtures.test-support"

describe("cashflowSource reads only the years the Snapshot does not state", () => {
	test("the first year's months and every year come from the Snapshot", () => {
		const base = demoRun("base")
		expect(cashflowSource(base, "base", "month", "2026-10", 1)).toEqual({ kind: "snapshot" })
		expect(cashflowSource(base, "base", "year", "2030-06", 1)).toEqual({ kind: "snapshot" })
	})

	test("another year's months ask for their Reporting year", () => {
		const base = demoRun("base")
		expect(cashflowSource(base, "base", "month", "2030-06", 1)).toEqual({
			kind: "read",
			request: { plan: "base", yearStart: 1, year: 2030 },
		})
	})

	test("an As-of of 31 Dec skips to January and asks for the next year", () => {
		const run = reportingRunFixture({ asOf: "2026-12-31" })
		expect(cashflowSource(run, "base", "month", "2026-12", 1)).toEqual({
			kind: "read",
			request: { plan: "base", yearStart: 1, year: 2027 },
		})
	})

	test("another year start always reads, even for the first year's months", () => {
		const base = demoRun("base")
		expect(cashflowSource(base, "base", "month", "2026-10", 4)).toEqual({
			kind: "read",
			request: { plan: "base", yearStart: 4, year: 2026 },
		})
	})
})
