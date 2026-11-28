import { describe, expect, test } from "bun:test"
import type { ProjectionRun, Read } from "../../contract"
import { hasReporting, spanPickedKey } from "./cashflow"
import { cashflowRunFixture, reportingRunFixture } from "./fixtures.test-support"

describe("hasReporting", () => {
	test("a Read with the Reporting totals has them, and one with only the Annual tables does not", () => {
		const reporting: Read<ProjectionRun> = { argv: [], ok: true, data: reportingRunFixture() }
		const annual: Read<ProjectionRun> = { argv: [], ok: true, data: cashflowRunFixture() }
		expect(hasReporting(reporting)).toBe(true)
		expect(hasReporting(annual)).toBe(false)
	})

	test("only the Reporting year totals count, even when that table has no rows", () => {
		const run = reportingRunFixture()
		const only = (keep: (name: string) => boolean): Read<ProjectionRun> => ({
			argv: [],
			ok: true,
			data: { ...run, tables: run.tables.filter((table) => keep(table.name)) },
		})
		expect(hasReporting(only((name) => name === "cashflowYearTotals"))).toBe(true)
		expect(hasReporting(only((name) => name !== "cashflowYearTotals"))).toBe(false)
		const empty = run.tables.map((table) =>
			table.name === "cashflowYearTotals" ? { ...table, count: 0, rows: [] } : table,
		)
		expect(hasReporting({ argv: [], ok: true, data: { ...run, tables: empty } })).toBe(true)
	})

	test("a failed or missing Read has no Reporting tables", () => {
		expect(hasReporting(undefined)).toBe(false)
		const failed: Read<ProjectionRun> = {
			argv: ["projection", "run"],
			ok: false,
			error: { code: "x", exitCode: 1, message: "m" },
		}
		expect(hasReporting(failed)).toBe(false)
	})
})

describe("spanPickedKey", () => {
	test("a pick shows in the span it was made in, and not in another", () => {
		const pick = { span: "2027", key: '["income","salary",null,null]' }
		expect(spanPickedKey(pick, "2027")).toBe(pick.key)
		expect(spanPickedKey(pick, "2026")).toBeNull()
		expect(spanPickedKey(pick, "2027-03")).toBeNull()
		expect(spanPickedKey(pick, undefined)).toBeNull()
		expect(spanPickedKey(null, "2027")).toBeNull()
	})
})
