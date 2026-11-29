import { describe, expect, test } from "bun:test"
import { monthStrip } from "./month-strip"
import type { CashflowSpan } from "./span"

type Amount = readonly [CashflowSpan["totals"][number]["total"], string]

function span(month: string, amounts: readonly Amount[]): CashflowSpan {
	return {
		key: month,
		year: Number(month.slice(0, 4)),
		month,
		from: `${month}-01`,
		to: `${month}-28`,
		partial: false,
		lines: [],
		totals: amounts.map(([total, amount]) => ({ total, amount })),
	}
}

const NOV = span("2026-11", [
	["money in", "90000.00"],
	["tax", "10000.00"],
	["spending", "50000.00"],
	["saving", "5000.00"],
	["left over", "25000.00"],
	["unmet", "0.00"],
])
const DEC = span("2026-12", [
	["money in", "45000.00"],
	["tax", "5000.00"],
	["spending", "20000.00"],
	["saving", "0.00"],
	["left over", "20000.00"],
	["unmet", "0.00"],
])
const SHORT = span("2026-11", [
	["money in", "90000.00"],
	["unmet", "1000.00"],
])
const ZERO = span("2026-11", [
	["money in", "0.00"],
	["tax", "0.00"],
	["spending", "0.00"],
	["saving", "0.00"],
	["left over", "0.00"],
	["unmet", "0.00"],
])

function sum(heights: readonly { height: number }[]): number {
	return heights.reduce((total, segment) => total + segment.height, 0)
}

describe("the twelve slots of a Reporting year", () => {
	test("run from January, and cross into the next year when the year starts later", () => {
		const slots = monthStrip([], 2026, 1, "", "THB", true)
		expect(slots.map((slot) => slot.month)).toEqual([
			"2026-01",
			"2026-02",
			"2026-03",
			"2026-04",
			"2026-05",
			"2026-06",
			"2026-07",
			"2026-08",
			"2026-09",
			"2026-10",
			"2026-11",
			"2026-12",
		])
		expect(slots.map((slot) => slot.name)).toEqual([
			"Jan",
			"Feb",
			"Mar",
			"Apr",
			"May",
			"Jun",
			"Jul",
			"Aug",
			"Sep",
			"Oct",
			"Nov",
			"Dec",
		])
		const crossed = monthStrip([], 2026, 4, "", "THB", true).map((slot) => slot.month)
		expect(crossed.slice(0, 3)).toEqual(["2026-04", "2026-05", "2026-06"])
		expect(crossed.slice(-3)).toEqual(["2027-01", "2027-02", "2027-03"])
	})

	test("a month the run does not state is empty, muted and untitled", () => {
		const slots = monthStrip([NOV], 2026, 1, "2026-11", "THB", false)
		expect(slots.filter((slot) => slot.stated).map((slot) => slot.month)).toEqual(["2026-11"])
		expect(slots[0]?.name).toBe("Jan")
		expect(slots[0]?.segments).toEqual([])
		expect(slots[0]?.title).toBeNull()
	})

	test("a month with unmet money draws money in with the short part on top", () => {
		const slots = monthStrip([SHORT], 2026, 1, "2026-11", "THB", true)
		expect(slots[10]?.segments.map((segment) => segment.key)).toEqual(["came in", "short"])
	})

	test("one scale serves all twelve columns, from the tallest column", () => {
		const slots = monthStrip([NOV, DEC], 2026, 1, "2026-11", "THB", true)
		expect(slots[10]?.segments.map((segment) => segment.key)).toEqual([
			"tax",
			"spending",
			"saving",
			"left over",
		])
		expect(sum(slots[10]?.segments ?? [])).toBeCloseTo(1)
		expect(sum(slots[11]?.segments ?? [])).toBeCloseTo(0.5)
	})

	test("a column of zeros draws nothing", () => {
		const slots = monthStrip([ZERO], 2026, 1, "2026-11", "THB", true)
		expect(slots[10]?.segments.every((segment) => segment.height === 0)).toBe(true)
	})
})
