/**
 * Step Stop of this tab: the one age this visit chose, stamped with the Snapshot's hashes. A Snapshot whose hashes move
 * drops the draft, and a save clears it unless it landed unread. Nothing is stored in the browser.
 */
import type { Snapshot } from "../lib/contract"
import type { SetupRefusal } from "../lib/edit/setup-refusal"
import { type StopModel, stopModel } from "../lib/view/start/stop-model"
import { startAnswersOf } from "./setup-retry.svelte.js"
import { saveStop } from "./start-stop-save.svelte.js"

/** The age this visit chose and the hashes it started from. */
interface StopStamp {
	readonly contentHash: string | null
	readonly householdHash: string | null
	readonly age: number
}

export class StartStopSession {
	private stamp = $state<StopStamp | null>(null)
	/** What the last Next was refused with, or null. */
	refusal = $state<SetupRefusal | null>(null)
	/** The field message a local rule left, or null. */
	problem = $state<string | null>(null)
	/** Whether the phone's picture sheet is open. */
	sheetOpen = $state(false)

	/** The stamp that still belongs to this Snapshot, or null after it moved on. */
	private live(snapshot: Snapshot): StopStamp | null {
		const stamp = this.stamp
		if (stamp === null) return null
		const expect = startAnswersOf(snapshot).expect
		return stamp.contentHash === expect.contentHash && stamp.householdHash === expect.householdHash
			? stamp
			: null
	}

	/** The age this visit chose, or null while the page shows the stored answers' default. */
	draftOf(snapshot: Snapshot): number | null {
		return this.live(snapshot)?.age ?? null
	}

	/** The page model of the stored answers and this visit's age. */
	modelOf(snapshot: Snapshot): StopModel {
		return stopModel(startAnswersOf(snapshot), snapshot, this.draftOf(snapshot))
	}

	/** Whether this visit chose an age different from the stored one. */
	changed(snapshot: Snapshot): boolean {
		const draft = this.draftOf(snapshot)
		return draft !== null && draft !== startAnswersOf(snapshot).stopAge
	}

	/** Chooses an age, stamped to this Snapshot, and clears the last local problem. */
	choose(snapshot: Snapshot, age: number): void {
		this.stamp = { ...startAnswersOf(snapshot).expect, age }
		this.problem = null
	}

	/** After a re-read: the chosen age stays, stamped to the Snapshot it now holds. */
	reconcile(snapshot: Snapshot): void {
		if (this.stamp === null) return
		this.stamp = { ...startAnswersOf(snapshot).expect, age: this.stamp.age }
	}

	save(snapshot: Snapshot): Promise<void> {
		return saveStop(this, snapshot)
	}

	/** Forgets everything, so the next visit starts from the Snapshot again. */
	reset(): void {
		this.stamp = null
		this.refusal = null
		this.problem = null
		this.sheetOpen = false
	}
}

/** The one step Stop of the page. */
export const startStop = new StartStopSession()
