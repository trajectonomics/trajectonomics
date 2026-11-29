/**
 * The draft a drag or a held key shows before the address is written (web ADR 0033). The browser is reached only
 * through the query-param helper, so the hosted Demo reads the same module. The menu builders live in
 * `viewing-menu.ts` and are re-exported here for the layout and the tests that already import them.
 */

import type { ViewingRange } from "../lib/view/viewing-date/range"
import { setViewingDate } from "./viewing-menu.js"

export { setViewingDate, type ViewingMenu, viewingMenuFor } from "./viewing-menu.js"

/** How long a draft waits after the last move before it writes the address. */
const COMMIT_MS = 300

/**
 * A month a drag or a held key shows before it is written, so an address is written once the person stops moving.
 * The page draws the draft; a commit replaces the history entry, and a draft that has been shown again since keeps
 * waiting for its own write.
 */
export class ViewingDraft {
	/** The month the person is moving to, or null while the address's month is the one shown. */
	month = $state<string | null>(null)
	private timer: ReturnType<typeof setTimeout> | undefined
	private range: ViewingRange | undefined

	/**
	 * Shows a month without writing it. With a range, or with a wait already pending, this restarts that wait;
	 * a drag sets `month` directly and calls `commitNow` when it releases the pointer.
	 */
	show(month: string, range?: ViewingRange): void {
		this.month = month
		const pending = range ?? this.range
		if (pending !== undefined) this.commitSoon(pending)
	}

	/** Writes the shown month once the keys have been still for 300 ms; a later show starts the wait again. */
	commitSoon(range: ViewingRange): void {
		this.stop()
		if (this.month === null) return
		this.range = range
		this.timer = setTimeout(() => void this.commitNow(range), COMMIT_MS)
	}

	/** Drops a draft that will not be written: a cancelled pointer gesture, or the marker unmounting. */
	cancel(): void {
		this.stop()
		this.month = null
	}

	/** Writes the shown month now: a pointer release, or the pause after the last key. */
	async commitNow(range: ViewingRange): Promise<void> {
		this.stop()
		const month = this.month
		if (month === null) return
		await setViewingDate(month, range)
		if (this.month === month) this.month = null
	}

	private stop(): void {
		if (this.timer !== undefined) clearTimeout(this.timer)
		this.timer = undefined
		this.range = undefined
	}
}
