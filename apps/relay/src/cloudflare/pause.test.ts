import { expect, test } from "bun:test"
import { advancePause, historyNowOf, NO_PAUSE } from "./pause"

const covered = { covered: true, lapsedAt: null }
const lapsed = (lapsedAt: number | null = null) => ({ covered: false, lapsedAt })

test("a lapse starts at the status's lapsedAt when it gives one, else at now", () => {
	expect(advancePause(NO_PAUSE, lapsed(100), 500)).toEqual({ lapsedSince: 100, pausedMs: 0 })
	expect(advancePause(NO_PAUSE, lapsed(), 500)).toEqual({ lapsedSince: 500, pausedMs: 0 })
})

test("a lapse that is already running keeps its earlier start", () => {
	const started = advancePause(NO_PAUSE, lapsed(100), 500)
	expect(advancePause(started, lapsed(), 900)).toEqual(started)
})

test("being covered again ends the lapse and adds its length to the paused time", () => {
	const started = advancePause(NO_PAUSE, lapsed(100), 500)
	expect(advancePause(started, covered, 700)).toEqual({ lapsedSince: null, pausedMs: 600 })
})

test("covered with no lapse running changes nothing", () => {
	expect(advancePause(NO_PAUSE, covered, 700)).toEqual(NO_PAUSE)
})

test("two lapses add up: each unlapse adds its own length", () => {
	let clock = advancePause(NO_PAUSE, lapsed(100), 150)
	clock = advancePause(clock, covered, 200)
	clock = advancePause(clock, lapsed(300), 320)
	clock = advancePause(clock, covered, 400)
	// The first lapse runs from 100 to 200, the second from its lapsedAt of 300 to 400.
	expect(clock).toEqual({ lapsedSince: null, pausedMs: 100 + 100 })
})

test("history is aged by a frozen clock while lapsed, and by the wall clock once covered", () => {
	const lapsing = advancePause(NO_PAUSE, lapsed(1000), 1200)
	expect(historyNowOf(lapsing, 5000)).toBe(1000)
	expect(historyNowOf(lapsing, 9000)).toBe(1000)
	const paid = advancePause(lapsing, covered, 2000)
	expect(historyNowOf(paid, 2500)).toBe(2500 - 1000)
	expect(historyNowOf(NO_PAUSE, 4000)).toBe(4000)
})
