import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import type { MarkerStop } from "../lib/view/overview/viewing-marker"
import type { ViewingRange } from "../lib/view/viewing-date/range"
import { ViewingDraft } from "./viewing-date.svelte.js"
import { type MarkerKey, type MarkerPointer, ViewingMarkerInput } from "./viewing-marker.svelte.js"

const RANGE: ViewingRange = { first: "2024-11", asOf: "2026-10", last: "2053-12" }
const PLOT = { left: 40, right: 540, top: 0, bottom: 100 }
const STOPS: MarkerStop[] = [
	{ month: "2024-11", x: 40 },
	{ month: "2026-10", x: 290 },
	{ month: "2053-12", x: 540 },
]
const MILESTONES: MarkerStop[] = []

beforeEach(() => {
	navigations.length = 0
	setTestUrl("http://127.0.0.1/")
})
afterEach(() => jest.useRealTimers())

/** A pointer event with a hit area 500px wide whose left edge is the plot's left edge. */
function pointer(over: Partial<MarkerPointer> = {}): MarkerPointer {
	return {
		pointerId: 1,
		pointerType: "mouse",
		button: 0,
		isPrimary: true,
		clientX: 290,
		clientY: 50,
		currentTarget: {
			setPointerCapture: () => {},
			getBoundingClientRect: () => ({ left: 40, width: 500 }),
		},
		...over,
	}
}

/** A key event that counts how often the page's default was stopped. */
function key(
	name: string,
	modified: Partial<MarkerKey> = {},
): MarkerKey & { stopped: () => number } {
	let count = 0
	return {
		key: name,
		altKey: false,
		ctrlKey: false,
		metaKey: false,
		shiftKey: false,
		preventDefault: () => {
			count += 1
		},
		stopped: () => count,
		...modified,
	}
}

describe("the marker's keys", () => {
	test("a handled key stops the browser's default and drafts the next month", () => {
		const draft = new ViewingDraft()
		const event = key("ArrowRight")
		new ViewingMarkerInput().key(event, "2026-10", RANGE, draft)
		expect(event.stopped()).toBe(1)
		expect(draft.month).toBe("2026-11")
	})

	test("an arrow key moves exactly one month past a Milestone and never snaps", () => {
		const draft = new ViewingDraft()
		new ViewingMarkerInput().key(key("ArrowRight"), "2031-01", RANGE, draft)
		expect(draft.month).toBe("2031-02")
	})

	test("alt, ctrl, meta and shift keys are left to the browser", () => {
		for (const modified of [
			{ altKey: true },
			{ ctrlKey: true },
			{ metaKey: true },
			{ shiftKey: true },
		]) {
			const draft = new ViewingDraft()
			const event = key("ArrowLeft", modified)
			new ViewingMarkerInput().key(event, "2026-10", RANGE, draft)
			expect(event.stopped()).toBe(0)
			expect(draft.month).toBeNull()
		}
	})
})

describe("the marker's snap", () => {
	// The month beside the Milestone's is nearer to the pointer; the snap must still win inside 6 px.
	const around: MarkerStop[] = [
		{ month: "2031-01", x: 280 },
		{ month: "2031-02", x: 283 },
	]
	const milestone: MarkerStop[] = [{ month: "2031-01", x: 280 }]

	test("a drag within 6px takes the Milestone even when another month is nearer", () => {
		const draft = new ViewingDraft()
		new ViewingMarkerInput().down(pointer({ clientX: 285 }), draft, around, milestone, PLOT)
		expect(draft.month).toBe("2031-01")
	})

	test("a drag 7px away takes the nearest month", () => {
		const draft = new ViewingDraft()
		new ViewingMarkerInput().down(pointer({ clientX: 287 }), draft, around, milestone, PLOT)
		expect(draft.month).toBe("2031-02")
	})
})

describe("the marker's pointer", () => {
	test("only the primary button drafts a month", () => {
		const input = new ViewingMarkerInput()
		const draft = new ViewingDraft()
		input.down(pointer({ button: 2 }), draft, STOPS, MILESTONES, PLOT)
		input.down(pointer({ isPrimary: false }), draft, STOPS, MILESTONES, PLOT)
		expect(draft.month).toBeNull()
	})

	test("a pointer press stops a pending key write before it can write mid-drag", () => {
		jest.useFakeTimers()
		const draft = new ViewingDraft()
		draft.show("2031-03", RANGE)
		new ViewingMarkerInput().down(pointer(), draft, STOPS, MILESTONES, PLOT)
		jest.advanceTimersByTime(1000)
		expect(navigations).toEqual([])
		expect(draft.month).toBe("2026-10")
	})

	test("a vertical touch swipe never drafts, and a cancel writes nothing", () => {
		jest.useFakeTimers()
		const input = new ViewingMarkerInput()
		const draft = new ViewingDraft()
		input.down(pointer({ pointerType: "touch", clientY: 100 }), draft, STOPS, MILESTONES, PLOT)
		expect(draft.month).toBeNull()
		input.move(
			pointer({ pointerType: "touch", clientX: 292, clientY: 60 }),
			draft,
			STOPS,
			MILESTONES,
			PLOT,
		)
		expect(draft.month).toBeNull()
		input.cancel(draft)
		input.up(
			pointer({ pointerType: "touch", clientX: 292, clientY: 20 }),
			RANGE,
			draft,
			STOPS,
			MILESTONES,
			PLOT,
		)
		jest.advanceTimersByTime(1000)
		expect(navigations).toEqual([])
		expect(draft.month).toBeNull()
	})

	test("a touch that moves sideways follows the finger, and a tap picks where it landed", () => {
		const input = new ViewingMarkerInput()
		const draft = new ViewingDraft()
		input.down(pointer({ pointerType: "touch", clientX: 290 }), draft, STOPS, MILESTONES, PLOT)
		input.move(pointer({ pointerType: "touch", clientX: 540 }), draft, STOPS, MILESTONES, PLOT)
		expect(draft.month).toBe("2053-12")
		input.up(pointer({ pointerType: "touch", clientX: 540 }), RANGE, draft, STOPS, MILESTONES, PLOT)
		expect(navigations.at(-1)).toBe("/?at=2053-12")
		const tap = new ViewingDraft()
		input.down(pointer({ pointerType: "touch", clientX: 540 }), tap, STOPS, MILESTONES, PLOT)
		input.up(pointer({ pointerType: "touch", clientX: 540 }), RANGE, tap, STOPS, MILESTONES, PLOT)
		expect(navigations.at(-1)).toBe("/?at=2053-12")
	})
})
