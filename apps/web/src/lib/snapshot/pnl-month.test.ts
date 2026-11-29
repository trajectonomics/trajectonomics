import { describe, expect, test } from "bun:test"
import { pnlMonthAnswer, pnlMonthRange, pnlMonthRead, pnlMonthRequest } from "./pnl-month"

const PARAMS = {
	asOf: "2026-10-31",
	historyDates: ["2025-06-30", "2026-10-31"],
}

describe("the P&L month request", () => {
	test("is one month, alone and strict", () => {
		expect(pnlMonthRequest.safeParse({ month: "2026-10" }).success).toBe(true)
		expect(pnlMonthRequest.safeParse({ month: "2026-13" }).success).toBe(false)
		expect(pnlMonthRequest.safeParse({ month: "2026-1" }).success).toBe(false)
		expect(pnlMonthRequest.safeParse({ month: "2026-10-31" }).success).toBe(false)
		expect(pnlMonthRequest.safeParse({ month: "2026-10", until: "2026-10-31" }).success).toBe(false)
	})

	test("answers one Read, or a refusal", () => {
		const data = { since: "2025-06-01", until: "2025-06-30", project: null, rows: [], totals: [] }
		expect(pnlMonthAnswer.safeParse({ ok: true, pnl: { argv: [], ok: true, data } }).success).toBe(
			true,
		)
		expect(
			pnlMonthAnswer.safeParse({
				ok: false,
				error: { code: "invalid_pnl_month", exitCode: 1, message: "No." },
			}).success,
		).toBe(true)
		expect(pnlMonthAnswer.safeParse({ ok: true, pnl: {} }).success).toBe(false)
	})
})

describe("the P&L month argv", () => {
	test("the As-of month runs to the As-of date", () => {
		expect(pnlMonthRead("2026-10-31", "2026-10")).toEqual([
			"report",
			"pnl",
			"--since",
			"2026-10-01",
			"--until",
			"2026-10-31",
			"--json",
		])
	})

	test("a past month runs to its month-end", () => {
		expect(pnlMonthRead("2026-10-31", "2025-06")).toEqual([
			"report",
			"pnl",
			"--since",
			"2025-06-01",
			"--until",
			"2025-06-30",
			"--json",
		])
	})

	test("a leap February runs to the 29th", () => {
		expect(pnlMonthRead("2026-10-31", "2024-02")).toContain("2024-02-29")
	})
})

describe("the P&L month range", () => {
	test("starts at the first history month and ends at the As-of month", () => {
		expect(pnlMonthRange(PARAMS)).toEqual({ first: "2025-06", last: "2026-10" })
	})

	test("with no history has only the As-of month", () => {
		expect(pnlMonthRange({ asOf: "2026-10-31", historyDates: [] })).toEqual({
			first: "2026-10",
			last: "2026-10",
		})
	})
})
