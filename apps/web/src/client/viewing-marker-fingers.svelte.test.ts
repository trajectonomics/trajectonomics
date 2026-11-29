import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import type { MarkerStop } from "../lib/view/overview/viewing-marker"
import type { ViewingRange } from "../lib/view/viewing-date/range"
import { ViewingDraft } from "./viewing-date.svelte.js"
import { type MarkerPointer, ViewingMarkerInput } from "./viewing-marker.svelte.js"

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

/** A touch on a hit area 500px wide whose left edge is the plot's left edge. */
function touch(over: Partial<MarkerPointer> = {}): MarkerPointer {
	return {
		pointerId: 1,
		pointerType: "touch",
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

describe("the marker's fingers", () => {
	test("a touch that moved mostly up or down, then lifted, writes nothing", () => {
		jest.useFakeTimers()
		const input = new ViewingMarkerInput()
		const draft = new ViewingDraft()
		input.down(touch({ clientY: 50 }), draft, STOPS, MILESTONES, PLOT)
		input.move(touch({ clientX: 292, clientY: 64 }), draft, STOPS, MILESTONES, PLOT)
		input.up(touch({ clientX: 292, clientY: 64 }), RANGE, draft, STOPS, MILESTONES, PLOT)
		jest.advanceTimersByTime(1000)
		expect(navigations).toEqual([])
		expect(draft.month).toBeNull()
	})

	test("a second finger neither moves the draft nor writes it", () => {
		jest.useFakeTimers()
		const input = new ViewingMarkerInput()
		const draft = new ViewingDraft()
		input.down(touch({ clientX: 290 }), draft, STOPS, MILESTONES, PLOT)
		input.move(touch({ clientX: 40 }), draft, STOPS, MILESTONES, PLOT)
		expect(draft.month).toBe("2024-11")
		input.move(touch({ pointerId: 2, clientX: 540 }), draft, STOPS, MILESTONES, PLOT)
		expect(draft.month).toBe("2024-11")
		input.up(touch({ pointerId: 2, clientX: 540 }), RANGE, draft, STOPS, MILESTONES, PLOT)
		jest.advanceTimersByTime(1000)
		expect(navigations).toEqual([])
	})

	test("only the held pointer's cancel clears the draft", () => {
		const input = new ViewingMarkerInput()
		const draft = new ViewingDraft()
		input.down(touch({ pointerType: "mouse" }), draft, STOPS, MILESTONES, PLOT)
		input.cancel(draft, 2)
		expect(draft.month).toBe("2026-10")
		input.cancel(draft, 1)
		expect(draft.month).toBeNull()
	})
})
