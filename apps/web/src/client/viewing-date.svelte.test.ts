import { afterAll, afterEach, beforeEach, describe, expect, jest, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import { viewingRange } from "../lib/view/viewing-date/range"
import { DEMO } from "../lib/view/what-if/fixtures.test-support"
import { setViewingDate, ViewingDraft } from "./viewing-date.svelte.js"

const RANGE = viewingRange(DEMO.params)

// The address and the recorded navigations are shared by every test file in the process, so they are put back.
beforeEach(() => {
	navigations.length = 0
	setTestUrl("http://127.0.0.1/tax/")
})
afterEach(() => {
	jest.useRealTimers()
})
afterAll(() => {
	setTestUrl("http://127.0.0.1/")
})

describe("the viewing date in the address", () => {
	test("writes the month, and keeps the page's other parameters", async () => {
		setTestUrl("http://127.0.0.1/tax/?demo=1&scenario=base")
		await setViewingDate("2030-06", RANGE)
		expect(navigations).toEqual(["/tax/?demo=1&scenario=base&at=2030-06"])
	})

	test("removes the parameter for the As-of month, and clamps a month outside the range", async () => {
		setTestUrl("http://127.0.0.1/tax/?at=2030-06")
		await setViewingDate("2026-10", RANGE)
		expect(navigations.at(-1)).toBe("/tax/")
		await setViewingDate("2099-01", RANGE)
		expect(navigations.at(-1)).toBe("/tax/?at=2053-12")
	})
})

describe("a viewing draft", () => {
	test("shows a month before it is written, writes it on commit, and then shows the address's month", async () => {
		const draft = new ViewingDraft()
		draft.show("2031-03")
		expect(draft.month).toBe("2031-03")
		await draft.commitNow(RANGE)
		expect(navigations.at(-1)).toBe("/tax/?at=2031-03")
		expect(draft.month).toBeNull()
	})

	test("writes nothing before the keys have been still for 300 ms, and writes the month at 300 ms", () => {
		jest.useFakeTimers()
		const draft = new ViewingDraft()
		draft.show("2030-06")
		draft.commitSoon(RANGE)
		jest.advanceTimersByTime(299)
		expect(navigations).toEqual([])
		jest.advanceTimersByTime(1)
		expect(navigations).toEqual(["/tax/?at=2030-06"])
	})

	test("a later show starts the wait again, so the earlier month is never written", () => {
		jest.useFakeTimers()
		const draft = new ViewingDraft()
		draft.show("2030-06")
		draft.commitSoon(RANGE)
		jest.advanceTimersByTime(200)
		draft.show("2030-07")
		jest.advanceTimersByTime(299)
		expect(navigations).toEqual([])
		jest.advanceTimersByTime(1)
		expect(navigations).toEqual(["/tax/?at=2030-07"])
	})

	test("an unmounting marker drops its pending write and the month it showed", () => {
		jest.useFakeTimers()
		const draft = new ViewingDraft()
		draft.show("2030-06", RANGE)
		jest.advanceTimersByTime(200)
		draft.cancel()
		jest.advanceTimersByTime(1000)
		expect(navigations).toEqual([])
		expect(draft.month).toBeNull()
	})
})
