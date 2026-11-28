/**
 * The pointer and key input of the Overview's viewing-date slider (web ADR 0033). The browser is reached only
 * through the events handed in, so the component stays a rendering shell and this gesture can be tested alone.
 */
import type { PlotBox } from "../lib/view/overview/focus-chart-axis"
import {
	type MarkerStop,
	markerKey,
	markerPointerX,
	nearestMonth,
} from "../lib/view/overview/viewing-marker"
import type { ViewingRange } from "../lib/view/viewing-date/range"
import type { ViewingDraft } from "./viewing-date.svelte.js"

/** The part of a pointer event the slider uses. */
export interface MarkerPointer {
	readonly pointerId: number
	readonly pointerType: string
	readonly button: number
	readonly isPrimary: boolean
	readonly clientX: number
	readonly clientY: number
	readonly currentTarget: {
		setPointerCapture(pointerId: number): void
		getBoundingClientRect(): { left: number; width: number }
	}
}

/** The part of a keyboard event the slider uses. */
export interface MarkerKey {
	readonly key: string
	readonly altKey: boolean
	readonly ctrlKey: boolean
	readonly metaKey: boolean
	readonly shiftKey: boolean
	preventDefault(): void
}

/** A touch must move clearly sideways before it drafts; anything less is left to the page's vertical scroll. */
const SIDEWAYS_PX = 8

export class ViewingMarkerInput {
	private held: "none" | "touch" | "drag" = "none"
	private startX = 0
	private startY = 0

	/** Only an unmodified key moves the date; Alt+Left and Alt+Home stay the browser's Back and Home. */
	key(event: MarkerKey, month: string, range: ViewingRange, draft: ViewingDraft): void {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
		const next = markerKey(event.key, month, range)
		if (next === null) return
		event.preventDefault()
		if (next !== draft.month) draft.show(next, range)
	}

	/** A press stops any pending key write, then drafts a month with the mouse or waits to see a touch's direction. */
	down(
		event: MarkerPointer,
		draft: ViewingDraft,
		stops: readonly MarkerStop[],
		plot: PlotBox,
	): void {
		if (!event.isPrimary || event.button !== 0) return
		draft.cancel()
		event.currentTarget.setPointerCapture(event.pointerId)
		this.startX = event.clientX
		this.startY = event.clientY
		this.held = event.pointerType === "touch" ? "touch" : "drag"
		if (this.held === "drag") this.at(event.clientX, event.currentTarget, draft, stops, plot)
	}

	/** A touch that scrolls vertically never reaches here with a sideways move; a sideways one now follows the finger. */
	move(
		event: MarkerPointer,
		draft: ViewingDraft,
		stops: readonly MarkerStop[],
		plot: PlotBox,
	): void {
		if (this.held === "touch") {
			const dx = Math.abs(event.clientX - this.startX)
			const dy = Math.abs(event.clientY - this.startY)
			if (dx < SIDEWAYS_PX || dx <= dy) return
			this.held = "drag"
		}
		if (this.held === "drag") this.at(event.clientX, event.currentTarget, draft, stops, plot)
	}

	/** Writes once on release. A tap that never moved still picks the month it landed on. */
	up(
		event: MarkerPointer,
		range: ViewingRange,
		draft: ViewingDraft,
		stops: readonly MarkerStop[],
		plot: PlotBox,
	): void {
		if (this.held === "none") return
		const tap = this.held === "touch"
		this.held = "none"
		if (tap) this.at(event.clientX, event.currentTarget, draft, stops, plot)
		void draft.commitNow(range)
	}

	/** A cancelled gesture, including a lost capture, clears the draft without writing. */
	cancel(draft: ViewingDraft): void {
		if (this.held === "none") return
		this.held = "none"
		draft.cancel()
	}

	private at(
		clientX: number,
		target: MarkerPointer["currentTarget"],
		draft: ViewingDraft,
		stops: readonly MarkerStop[],
		plot: PlotBox,
	): void {
		const box = target.getBoundingClientRect()
		const next = nearestMonth(markerPointerX(clientX, box.left, box.width, plot), stops)
		if (next !== null) draft.month = next
	}
}
