import { describe, expect, test } from "bun:test"
import type { ProjectionRun } from "../contract"
import { DEMO } from "../view/what-if/fixtures.test-support"
import {
	breakdownAnswer,
	breakdownFiles,
	breakdownRead,
	breakdownRequest,
	breakdownYearRange,
	DEMO_BREAKDOWN_ROOT,
	reportingYearOf,
	sameProjection,
	snapshotBreakdownFlags,
} from "./breakdown"
import { checkParams } from "./params"

const checked = checkParams({
	asOf: "2026-10-31",
	horizon: "2053-12-31",
	scenarios: [],
	compare: null,
	birthDate: null,
	ages: [],
	monthly: false,
	carryIn: false,
	returnModel: "model.json",
	paths: 200,
	seed: "0123456789abcdef",
})
if (!checked.ok) throw new Error(checked.error.message)
const params = checked.params

function projectionOf(plan: string): ProjectionRun {
	const read = DEMO.reads.projections[plan]
	if (!read?.ok) throw new Error(`the Demo lacks a projection of ${plan}`)
	return read.data
}
const base = projectionOf("base")

describe("breakdownRead", () => {
	test("January asks for one year's months, with no --breakdown-years", () => {
		expect(breakdownRead(params, "base", 1, 2030).argv).toEqual([
			"projection",
			"run",
			"--scenario=base",
			"--as-of",
			"2026-10-31",
			"--horizon",
			"2053-12-31",
			"--breakdown-months=2030",
			"--year-start=1",
			"--json",
		])
		expect(breakdownRead(params, "base", 1, 2030).carryInFor).toEqual([])
	})

	test("another start also asks for the years, in the same place pathRead puts its flags", () => {
		expect(breakdownRead(params, "base", 4, 2030).argv).toEqual([
			"projection",
			"run",
			"--scenario=base",
			"--as-of",
			"2026-10-31",
			"--horizon",
			"2053-12-31",
			"--breakdown-years",
			"--breakdown-months=2030",
			"--year-start=4",
			"--json",
		])
	})

	test("a name that starts with a dash stays in its token, and Carry-in goes on standard input", () => {
		const planned = breakdownRead({ ...params, carryIn: true }, "--help", 4, 2030)
		expect(planned.argv).toContain("--scenario=--help")
		expect(planned.argv).toContain("--carry-in")
		expect(planned.carryInFor).toEqual(["--help"])
	})
})

describe("the breakdown request", () => {
	test("takes a plan the Dashboard may send, a month and a four-digit year", () => {
		expect(breakdownRequest.safeParse({ plan: "base", yearStart: 1, year: 2030 }).success).toBe(
			true,
		)
		expect(breakdownRequest.safeParse({ plan: " base", yearStart: 12, year: 1000 }).success).toBe(
			true,
		)
		expect(breakdownRequest.safeParse({ plan: "base", yearStart: 1, year: 9999 }).success).toBe(
			true,
		)
	})

	test.each([
		["a plan that starts with a dash", { plan: "--help", yearStart: 1, year: 2030 }],
		["an empty plan", { plan: "", yearStart: 1, year: 2030 }],
		["a plan with a line break", { plan: "a\nb", yearStart: 1, year: 2030 }],
		["a month of 0", { plan: "base", yearStart: 0, year: 2030 }],
		["a month of 13", { plan: "base", yearStart: 13, year: 2030 }],
		["a fractional month", { plan: "base", yearStart: 1.5, year: 2030 }],
		["a year of 999", { plan: "base", yearStart: 1, year: 999 }],
		["a year of 10000", { plan: "base", yearStart: 1, year: 10000 }],
		["a year as text", { plan: "base", yearStart: 1, year: "2030" }],
		["another field", { plan: "base", yearStart: 1, year: 2030, extra: true }],
	])("refuses %s", (_name, body) => {
		expect(breakdownRequest.safeParse(body).success).toBe(false)
	})
})

describe("breakdownYearRange", () => {
	test("the Demo's dates span 2026 to 2053 at a January start", () => {
		expect(breakdownYearRange(params, 1)).toEqual({ first: 2026, last: 2053 })
	})

	test("an As-of before the year's start belongs to the year before", () => {
		expect(breakdownYearRange({ ...params, asOf: "2026-03-31" }, 4)).toEqual({
			first: 2025,
			last: 2053,
		})
	})
})

describe("sameProjection", () => {
	test("holds for the same run", () => {
		expect(sameProjection(base, base)).toBe(true)
	})

	test("holds for an equal run read again, annual table included", () => {
		const again: ProjectionRun = {
			...base,
			tables: base.tables.map((table) =>
				table.name === "annual" ? { ...table, rows: table.rows.map((row) => ({ ...row })) } : table,
			),
		}
		expect(sameProjection(base, again)).toBe(true)
	})

	test.each([
		["plan content", { scenario: { ...base.scenario, effectiveContentHash: "jcs1:sha256:z" } }],
		["As-of", { asOf: "2026-11-30" }],
		["horizon", { horizon: "2030-12-31" }],
	])("fails when the %s differs", (_name, patch) => {
		expect(sameProjection(base, { ...base, ...patch })).toBe(false)
	})

	// #1017: account values recorded since the Snapshot leave the plan hash untouched but move the annual rows.
	test("fails when the annual table differs, though hash and dates match", () => {
		const changed: ProjectionRun = {
			...base,
			tables: base.tables.map((table) =>
				table.name === "annual"
					? {
							...table,
							rows: table.rows.map((row, index) =>
								index === 1 ? { ...row, openingNetWorth: "1.00" } : row,
							),
						}
					: table,
			),
		}
		expect(sameProjection(base, changed)).toBe(false)
	})
})

describe("the breakdown answer", () => {
	test("takes a Read of the year's run, or a refusal, and nothing else", () => {
		const read = { argv: [], ok: true, data: base } as const
		expect(breakdownAnswer.safeParse({ ok: true, breakdown: read }).success).toBe(true)
		const error = { code: "unknown_plan", exitCode: 1, message: "No." }
		expect(breakdownAnswer.safeParse({ ok: false, error }).success).toBe(true)
		expect(breakdownAnswer.safeParse({ ok: true, path: read }).success).toBe(false)
	})
})

describe("breakdownFiles", () => {
	test("lists every Reporting year of every plan the Demo read, in the CLI's order", () => {
		const files = breakdownFiles(DEMO)
		expect(files).toHaveLength(112)
		expect(files[0]).toEqual({ plan: "base", year: 2026, file: "base/1/2026.json" })
		expect(files.every(({ file }) => /^[^/]+\/1\/\d{4}\.json$/.test(file))).toBe(true)
	})

	test("the hosted root names no base", () => {
		expect(DEMO_BREAKDOWN_ROOT).toBe("/demo/breakdown/")
	})
})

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
