import { describe, expect, test } from "bun:test"
import type { ProjectionRun, Snapshot } from "../contract"
import { DEMO } from "../view/what-if/fixtures.test-support"
import { breakdownAnswer, breakdownFiles, breakdownRequest, breakdownYearRange } from "./breakdown"

const demoBase = DEMO.reads.projections["base"]
if (demoBase === undefined || !demoBase.ok) throw new Error("the Demo projects base")
const base: ProjectionRun = demoBase.data
const SPAN = { from: "2026-10-31", to: "2026-12-31", partial: true }
const TOTAL = { total: "money in", amount: "0.00" } as const

/** A run whose totals state 2026 and 2027 and whose lines state 2026 only: an empty 2027 still gets a file. */
function run(): ProjectionRun {
	const line = {
		...SPAN,
		year: 2026,
		group: "income" as const,
		id: "pay",
		account: null,
		category: null,
		amount: "1.00",
	}
	const totals = [2026, 2027].map((year) => ({ ...SPAN, year, ...TOTAL }))
	return {
		...base,
		tables: [
			{ name: "cashflowYears", count: 1, rows: [line] },
			{ name: "cashflowYearTotals", count: totals.length, rows: totals },
		],
	}
}

describe("breakdownFiles beyond the Demo", () => {
	test("a year with totals and no lines has a file, a failed read has none, and a name is encoded", () => {
		const projections: Snapshot["reads"]["projections"] = {
			"a b": { argv: [], ok: true, data: run() },
			broken: { argv: [], ok: false, error: { code: "x", exitCode: 1, message: "no" } },
		}
		const snapshot: Snapshot = { ...DEMO, reads: { ...DEMO.reads, projections } }
		expect(breakdownFiles(snapshot)).toEqual([
			{ plan: "a b", year: 2026, file: "a%20b/1/2026.json" },
			{ plan: "a b", year: 2027, file: "a%20b/1/2027.json" },
		])
	})
})

describe("the edges of a breakdown request and answer", () => {
	test("the last year reads the horizon by the same year start", () => {
		expect(breakdownYearRange({ asOf: "2026-10-31", horizon: "2053-03-31" }, 4)).toEqual({
			first: 2026,
			last: 2052,
		})
	})

	test("a plan name keeps its leading space", () => {
		expect(breakdownRequest.safeParse({ plan: " base", yearStart: 1, year: 2030 }).data?.plan).toBe(
			" base",
		)
	})

	test.each([
		["a fractional year", { plan: "base", yearStart: 1, year: 2030.5 }],
		["a plan name longer than 100 characters", { plan: "a".repeat(101), yearStart: 1, year: 2030 }],
	])("refuses %s", (_name, body) => {
		expect(breakdownRequest.safeParse(body).success).toBe(false)
	})

	test("an answer whose Read is not a projection run, or that carries another key, is refused", () => {
		const read = { argv: [], ok: true, data: base }
		const error = { code: "unknown_plan", exitCode: 1, message: "No." }
		expect(
			breakdownAnswer.safeParse({ ok: true, breakdown: { argv: [], ok: true, data: {} } }).success,
		).toBe(false)
		expect(breakdownAnswer.safeParse({ ok: true, breakdown: read, extra: 1 }).success).toBe(false)
		expect(breakdownAnswer.safeParse({ ok: false, error, extra: 1 }).success).toBe(false)
	})
})
