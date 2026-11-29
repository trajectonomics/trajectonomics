import { afterAll, afterEach, beforeEach, describe, expect, jest, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import type { Snapshot } from "../lib/contract"
import { viewingRange } from "../lib/view/viewing-date/range"
import { DEMO } from "../lib/view/what-if/fixtures.test-support"
import { setViewingDate, ViewingDraft, viewingMenuFor } from "./viewing-date.svelte.js"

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

describe("the top bar's menu", () => {
	const ready = { status: "ready" as const, url: "", snapshot: DEMO }

	test("on Tax the closed label and the matches are tax years", () => {
		setTestUrl("http://127.0.0.1/tax/?at=2030-06")
		const menu = viewingMenuFor(ready, "/tax/", "base")
		expect(menu?.closed).toBe("Tax year 2030")
		expect(menu?.options[0]?.kind).toBe("tax-year")
		expect(menu?.matches("")[0]?.label).toBe("This tax year")
		expect(menu?.matches("2032-06")[0]).toMatchObject({
			label: "Go to Tax year 2032",
			month: "2032-12",
			kind: "typed",
		})
		expect(menu?.matches("nonsense")).toEqual([])
	})

	test("on the As-of month Tax writes no ?at=", () => {
		setTestUrl("http://127.0.0.1/tax/")
		const menu = viewingMenuFor(ready, "/tax/", "base")
		expect(menu?.closed).toBe("Tax year 2026 · this year")
		expect(menu?.options[0]?.month).toBe("2026-10")
		expect(menu?.matches("Feb 2026")[0]?.month).toBe("2026-10")
	})

	test("every other page keeps months", () => {
		setTestUrl("http://127.0.0.1/cash-flow/?at=2030-06")
		const menu = viewingMenuFor(ready, "/cash-flow/", "base")
		expect(menu?.closed).toBe("Jun 2030")
		expect(menu?.matches("2032-06")[0]).toMatchObject({ label: "Go to Jun 2032", kind: "typed" })
	})

	test("Tax falls back to months when the plan states no tax years", () => {
		const base = DEMO.reads.projections["base"]
		if (base === undefined || !base.ok) throw new Error("the Demo's base projection is a read")
		const snapshot: Snapshot = {
			...DEMO,
			reads: {
				...DEMO.reads,
				projections: {
					...DEMO.reads.projections,
					base: { argv: base.argv, ok: true, data: { ...base.data, taxYears: [] } },
				},
			},
		}
		setTestUrl("http://127.0.0.1/tax/?at=2030-06")
		const menu = viewingMenuFor({ ...ready, snapshot }, "/tax/", "base")
		expect(menu?.closed).toBe("Jun 2030")
		expect(menu?.options[0]?.kind).toBe("today")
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
