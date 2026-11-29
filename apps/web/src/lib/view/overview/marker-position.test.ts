import { describe, expect, test } from "bun:test"
import { firstDayOf, lastDayOf } from "../viewing-date/month"
import type { ViewingRange } from "../viewing-date/range"
import { monthly, netWorthRead } from "../viewing-date/rows.test-support"
import type { PlotBox } from "./focus-chart-axis"
import { markerY } from "./marker-y"
import { markerDate, markerPointerX } from "./viewing-marker"

const RANGE: ViewingRange = { first: "2024-11", asOf: "2026-10", last: "2053-12" }
const THB = [{ currency: "THB", amount: "1214900.00" }]

describe("markerDate", () => {
	test("takes the last row of the month, then the month's own end or first day", () => {
		const rows = [
			{ to: "2031-01-28", y: 0 },
			{ to: "2031-01-31", y: 1 },
			{ to: "2031-02-28", y: 2 },
		]
		expect(markerDate("2031-01", RANGE, rows)).toBe("2031-01-31")
		expect(markerDate("2026-01", RANGE, rows)).toBe(lastDayOf("2026-01"))
		expect(markerDate("2031-03", RANGE, rows)).toBe(firstDayOf("2031-03"))
	})
})

describe("markerPointerX", () => {
	const plot: PlotBox = { left: 40, right: 540, top: 0, bottom: 100 }

	test("starts a pointer's share at the plot's left edge, not at zero", () => {
		expect(markerPointerX(40, 40, 500, plot)).toBe(40)
		expect(markerPointerX(290, 40, 500, plot)).toBe(290)
		expect(markerPointerX(540, 40, 500, plot)).toBe(540)
	})
})

describe("markerY", () => {
	const plot: PlotBox = { left: 0, right: 100, top: 0, bottom: 100 }
	const rows = [
		{ to: "2026-09-30", y: 100 },
		{ to: "2026-10-31", y: 50 },
	]

	test("draws the dot for a picked figure, and none when the row has no figure", () => {
		const today = { kind: "today", read: netWorthRead("2026-10-31", THB) } as const
		expect(markerY("2026-10", rows, plot, today, "THB")).toBe(50)
		expect(markerY("2026-10", rows, plot, { kind: "missing" }, "THB")).toBeNull()
		expect(markerY("2026-10", rows, plot, { kind: "ranOut", date: "2053-02-01" }, "THB")).toBeNull()
		const future = { kind: "future", row: monthly("2027-01-31", "1.00") } as const
		const futureRows = [
			{ to: "2026-12-31", y: 100 },
			{ to: "2027-01-31", y: 50 },
		]
		expect(markerY("2027-01", futureRows, plot, future, "THB")).toBe(50)
	})
})
