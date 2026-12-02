/**
 * Step Tax of this tab: the drafts this visit made, stamped with the Snapshot's hashes. A Snapshot whose hashes move
 * drops the drafts, and a save clears them unless it landed unread. Nothing is stored in the browser.
 */
import type { Snapshot } from "../lib/contract"
import type { SetupRefusal } from "../lib/edit/setup-refusal"
import { bodyWithTax, taxDraftsOf, taxModel } from "../lib/view/start/tax"
import type { TaxDrafts, TaxModel } from "../lib/view/start/tax-types"
import { startAnswersOf } from "./setup-retry.svelte.js"
import { saveTax } from "./start-tax-save.svelte.js"

/** What this visit changed, the hashes it started from, and whether any field was touched. */
export interface TaxStamp {
	readonly contentHash: string | null
	readonly householdHash: string | null
	readonly drafts: TaxDrafts
	readonly edited: boolean
}

export class StartTaxSession {
	private stamp = $state<TaxStamp | null>(null)
	/** What the last Next was refused with, or null. */
	refusal = $state<SetupRefusal | null>(null)
	/** The field message a local rule left, by the field id the form draws. */
	problems = $state<ReadonlyMap<string, string>>(new Map())
	/** Whether the phone's picture sheet is open. */
	sheetOpen = $state(false)

	/** The drafts the Snapshot's stored answers start from. */
	private startOf(snapshot: Snapshot): TaxStamp {
		const body = startAnswersOf(snapshot)
		return { ...body.expect, drafts: taxDraftsOf(body), edited: false }
	}

	/** The drafts that still belong to this Snapshot, or null after it moved on. */
	private live(snapshot: Snapshot): TaxStamp | null {
		const stamp = this.stamp
		if (stamp === null) return null
		const expect = startAnswersOf(snapshot).expect
		return stamp.contentHash === expect.contentHash && stamp.householdHash === expect.householdHash
			? stamp
			: null
	}

	/** The drafts the page holds now: this visit's, or the ones the stored answers start from. */
	private current(snapshot: Snapshot): TaxDrafts {
		return (this.live(snapshot) ?? this.startOf(snapshot)).drafts
	}

	/** The page model of the stored answers and the current drafts. */
	modelOf(snapshot: Snapshot): TaxModel {
		return taxModel(startAnswersOf(snapshot), this.current(snapshot))
	}

	/** The body this visit's answers would save, with every other answer from the stored save. */
	bodyOf(snapshot: Snapshot): ReturnType<typeof bodyWithTax> {
		return bodyWithTax(startAnswersOf(snapshot), this.current(snapshot))
	}

	/** Whether this visit changed a field from the answers the Snapshot states. */
	changed(snapshot: Snapshot): boolean {
		return this.live(snapshot)?.edited === true
	}

	/** The drafts with a change applied, stamped to this Snapshot and marked edited. */
	edit(snapshot: Snapshot, change: (drafts: TaxDrafts) => TaxDrafts): TaxDrafts {
		const drafts = change(this.current(snapshot))
		this.stamp = { ...startAnswersOf(snapshot).expect, drafts, edited: true }
		return drafts
	}

	/** After a re-read: the drafts stay, stamped to the Snapshot it now holds. */
	reconcile(snapshot: Snapshot): void {
		if (this.stamp === null) return
		this.stamp = {
			...startAnswersOf(snapshot).expect,
			drafts: this.stamp.drafts,
			edited: this.stamp.edited,
		}
	}

	save(snapshot: Snapshot): Promise<void> {
		return saveTax(this, snapshot)
	}

	/** Forgets everything, so the next visit starts from the Snapshot again. */
	reset(): void {
		this.stamp = null
		this.refusal = null
		this.problems = new Map()
		this.sheetOpen = false
	}
}

/** The one step Tax of the page. */
export const startTax = new StartTaxSession()
