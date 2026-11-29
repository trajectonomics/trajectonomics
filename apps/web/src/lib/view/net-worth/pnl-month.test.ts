import { describe, expect, test } from "bun:test"
import type { Pnl, Read, Snapshot } from "../../contract"
import { FUTURE_PNL_NOTE, pnlMonthView } from "./pnl-month"

const DATA: Pnl = {
	since: "2025-06-01",
	until: "2025-06-30",
	project: null,
	rows: [],
	totals: [],
}

const READ: Read<Pnl> = { argv: ["report", "pnl"], ok: true, data: DATA }
const FAILED: Read<Pnl> = {
	argv: ["report", "pnl"],
	ok: false,
	error: { code: "unreachable", exitCode: 1, message: "Try again." },
}

/** A Snapshot whose first history month is a leap February and whose As-of is October. */
function snapshot(historyDates: string[] = ["2024-02-29", "2026-10-31"]): Snapshot {
	return { params: { asOf: "2026-10-31", historyDates } } as unknown as Snapshot
}

describe("the Net worth P&L card at one viewing month", () => {
	test("the As-of month is month to date, with the CLI's figures", () => {
		const state = pnlMonthView(snapshot(), "2026-10", READ)
		expect(state.kind).toBe("ok")
		if (state.kind !== "ok") return
		expect(state.title).toBe("P&L, Oct 2026 to date")
		expect(state.view.period).toBe("1 Jun 2025 to 30 Jun 2025")
		expect(state.read.ok).toBe(true)
	})

	test("a past month is named without 'to date'", () => {
		const state = pnlMonthView(snapshot(), "2025-06", READ)
		expect(state.kind).toBe("ok")
		if (state.kind !== "ok") return
		expect(state.title).toBe("P&L, Jun 2025")
	})

	test("loading and failed keep the month's title", () => {
		expect(pnlMonthView(snapshot(), "2025-06", "loading")).toEqual({
			kind: "loading",
			title: "P&L, Jun 2025",
		})
		expect(pnlMonthView(snapshot(), "2025-06", null)).toEqual({
			kind: "loading",
			title: "P&L, Jun 2025",
		})
		const failed = pnlMonthView(snapshot(), "2025-06", FAILED)
		expect(failed.kind).toBe("failed")
		if (failed.kind !== "failed") return
		expect(failed.title).toBe("P&L, Jun 2025")
		expect(failed.read).toBe(FAILED)
	})

	test("a future month shows the note", () => {
		expect(pnlMonthView(snapshot(), "2026-12", READ)).toEqual({
			kind: "future",
			title: "P&L, Dec 2026",
			note: FUTURE_PNL_NOTE,
		})
	})

	test("a month before the first history month has no card", () => {
		expect(pnlMonthView(snapshot(), "2024-01", READ)).toEqual({ kind: "none" })
	})

	test("with no history only the As-of month is in range", () => {
		const empty = snapshot([])
		expect(pnlMonthView(empty, "2026-10", READ).kind).toBe("ok")
		expect(pnlMonthView(empty, "2025-06", READ)).toEqual({ kind: "none" })
	})
})
