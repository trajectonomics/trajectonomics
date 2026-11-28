import { describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../../contract"
import { projectionRunFixture } from "../projection/fixtures.test-support"
import { reportingRunFixture } from "./fixtures.test-support"
import { monthSpans, yearSpans } from "./span"

const SALARY = { group: "income", id: "salary", account: null, category: null } as const
const SPAN = { year: 2026, from: "2026-10-31", to: "2026-12-31", partial: true }

describe("a span holds the CLI's own lines and totals", () => {
	test("each year's lines are its own rows, field for field", () => {
		const [first, next] = yearSpans(reportingRunFixture())
		expect(first?.lines).toEqual([{ ...SALARY, amount: "180000.00" }])
		expect(next?.lines).toEqual([{ ...SALARY, amount: "360000.00" }])
		expect(first?.totals[0]).toEqual({ total: "money in", amount: "124500.00" })
		expect(first).toMatchObject({
			from: "2026-10-31",
			to: "2026-12-31",
			partial: true,
			month: null,
		})
	})

	test("a month the CLI states totals for and no lines is kept, empty", () => {
		const december = monthSpans(reportingRunFixture())[1]
		expect(december?.key).toBe("2026-12")
		expect(december?.lines).toEqual([])
		expect(december?.totals.length).toBeGreaterThan(0)
	})

	test("a line keeps the entry it was drawn from, even entry 0", () => {
		const run: ProjectionRun = projectionRunFixture({
			tables: [
				{
					name: "cashflowYears",
					count: 1,
					rows: [{ ...SPAN, ...SALARY, amount: "1.00", entry: 0 }],
				},
				{
					name: "cashflowYearTotals",
					count: 1,
					rows: [{ ...SPAN, total: "money in", amount: "1.00" }],
				},
			],
		})
		expect(yearSpans(run)[0]?.lines).toEqual([{ ...SALARY, amount: "1.00", entry: 0 }])
	})
})
