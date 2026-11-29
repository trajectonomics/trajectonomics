import { describe, expect, test } from "bun:test"
import type { CheckInLine, LinePoint } from "./month-line"
import { ANSWER_BAND, checkInGeometry } from "./month-line-geometry"

function mark(date: string, amount: string): LinePoint {
	return { date, amount, y: Number.parseFloat(amount) }
}

function line(past: readonly LinePoint[], plan: readonly LinePoint[]): CheckInLine {
	return {
		currency: "THB",
		today: { date: "2026-10-31", amount: "1000.00" },
		past,
		plan,
		planName: plan.length === 0 ? null : "Oct 2027",
	}
}

describe("the Check in line geometry", () => {
	test("starts the scale at zero, so a small month sits near the baseline", () => {
		const small = mark("2026-09-30", "100.00")
		const geometry = checkInGeometry(line([small], []), 400, 200)
		const expected = ANSWER_BAND + ((1000 - 100) / 1000) * (200 - ANSWER_BAND)
		expect(geometry.past).toBe(`M8 ${expected} L392 64`)
		expect(geometry.area).toContain("L392 200 L8 200 Z")
	})

	test("fills down to zero, not to the bottom, when a month was below zero", () => {
		const owed = mark("2026-09-30", "-1000.00")
		const geometry = checkInGeometry(line([owed], []), 400, 200)
		const zero = ANSWER_BAND + (1000 / 2000) * (200 - ANSWER_BAND)
		expect(geometry.zeroY).toBe(zero)
		expect(geometry.area).toContain(`L392 ${zero} L8 ${zero} Z`)
	})

	test("spaces marks evenly by index, with today on the join and the plan at the inset", () => {
		const geometry = checkInGeometry(
			line([mark("1", "100.00"), mark("2", "200.00")], [mark("3", "300.00"), mark("4", "400.00")]),
			104,
			200,
		)
		expect(geometry.past.startsWith("M8 ")).toBe(true)
		expect(geometry.today).toEqual({ x: 52, y: 64 })
		expect(geometry.planEnd).toEqual({ x: 96, y: 145.6 })
		expect(geometry.plan.startsWith("M52 64")).toBe(true)
	})

	test("leaves a gap where a month failed, with a separate move for the next run", () => {
		const geometry = checkInGeometry(
			line([mark("1", "100.00"), { date: "2", amount: "", y: null }, mark("3", "100.00")], []),
			104,
			200,
		)
		expect(geometry.past.match(/M/g)?.length).toBe(2)
	})

	test("holds only today's dot when there is no history and no plan", () => {
		const geometry = checkInGeometry(line([], []), 100, 200)
		expect(geometry.today).toEqual({ x: 50, y: 64 })
		expect(geometry.past).toBe("")
		expect(geometry.area).toBe("")
		expect(geometry.plan).toBe("")
		expect(geometry.planEnd).toBeNull()
	})
})
