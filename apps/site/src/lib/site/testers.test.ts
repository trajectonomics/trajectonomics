import { describe, expect, it } from "bun:test"
import { TESTER_PROGRESS, TESTERS, testerProgress, testerWords } from "./testers"

describe("the progress a tester snapshot states", () => {
	it("counts the rest of the way and the bar's share", () => {
		expect(testerProgress({ goal: 30, current: 3, asOf: "2026-11-30" })).toEqual({
			current: 3,
			goal: 30,
			remaining: 27,
			percent: 10,
			isGoalReached: false,
		})
	})

	it("starts the bar at zero when no tester has joined", () => {
		const progress = testerProgress({ goal: 30, current: 0, asOf: "2026-11-30" })
		expect({ percent: progress.percent, remaining: progress.remaining }).toEqual({
			percent: 0,
			remaining: 30,
		})
	})

	it("stops the bar at 100 and the count at zero once the goal is passed", () => {
		const progress = testerProgress({ goal: 30, current: 42, asOf: "2026-11-30" })
		expect(progress).toEqual({
			current: 42,
			goal: 30,
			remaining: 0,
			percent: 100,
			isGoalReached: true,
		})
	})

	it("is reached exactly at the goal", () => {
		const progress = testerProgress({ goal: 30, current: 30, asOf: "2026-11-30" })
		expect({ reached: progress.isGoalReached, remaining: progress.remaining }).toEqual({
			reached: true,
			remaining: 0,
		})
	})

	it("holds the bar inside 0 and 100 when the count is negative", () => {
		const progress = testerProgress({ goal: 30, current: -4, asOf: "2026-11-30" })
		expect({ current: progress.current, percent: progress.percent }).toEqual({
			current: 0,
			percent: 0,
		})
	})

	it("shows no bar when a snapshot states no goal", () => {
		expect(testerProgress({ goal: 0, current: 0, asOf: "2026-11-30" })).toEqual({
			current: 0,
			goal: 0,
			remaining: 0,
			percent: 0,
			isGoalReached: true,
		})
	})

	it("rounds the bar to a whole percent", () => {
		const thirds = [1, 2].map(
			(current) => testerProgress({ goal: 3, current, asOf: "2026-11-30" }).percent,
		)
		expect(thirds).toEqual([33, 67])
	})
})

describe("the words a tester template carries", () => {
	const progress = testerProgress({ goal: 30, current: 3, asOf: "2026-11-30" })

	it("fills the three counts", () => {
		expect(testerWords("{current} / {goal}, {remaining} to go", progress)).toBe("3 / 30, 27 to go")
	})

	it("leaves a brace that names no count as it is, so a typo shows", () => {
		expect(testerWords("{current} {unknown}", progress)).toBe("3 {unknown}")
	})
})

describe("the committed tester snapshot", () => {
	it("names the 30 testers the Play Store needs", () => {
		expect(TESTERS.goal).toBe(30)
	})

	it("holds a count the bar can show", () => {
		expect(TESTERS.current).toBeGreaterThanOrEqual(0)
		expect(TESTER_PROGRESS.percent).toBeGreaterThanOrEqual(0)
		expect(TESTER_PROGRESS.percent).toBeLessThanOrEqual(100)
	})

	it("records the date it was read, so a stale snapshot says so", () => {
		expect(TESTERS.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/)
	})

	it("derives the rest of the way from the two counts", () => {
		expect(TESTER_PROGRESS.remaining).toBe(Math.max(0, TESTERS.goal - TESTERS.current))
	})
})
