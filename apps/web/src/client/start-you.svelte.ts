import { goto } from "$app/navigation"
import type { Snapshot } from "../lib/contract"
import { setupEditSchema } from "../lib/edit/setup-edit"
import { type SetupRefusal, setupRefusal } from "../lib/edit/setup-refusal"
import {
	changePerson,
	holdsChange,
	type PersonChange,
	removePerson,
	type SetupGender,
	type SetupPerson,
	type SetupRelation,
} from "../lib/view/start/you"
import { addDependent, addPartner } from "../lib/view/start/you-add"
import { bodyWithPeople, problemOf, setupWrittenOf } from "../lib/view/start/you-body"
import { changeWithLife } from "../lib/view/start/you-life"
import { editSession } from "./edit.svelte.js"
import { startAnswersOf } from "./setup-retry.svelte.js"

/**
 * Step You of this tab: the people the form edits, the life guesses a gender, a relation or a birth date moves only
 * while untouched, and the one `save-setup` Next sends. Nothing is stored, so a reload reads the answers back from the
 * ledger. The write path is `edit.svelte.ts`.
 */
class StartYouSession {
	/** The people as they stand in this tab, or null before anyone touched them: the Snapshot's answers then. */
	people = $state<readonly SetupPerson[] | null>(null)
	/** The people whose life select the person changed, which a later gender, relation or birth date does not move. */
	private lifeTouched = $state<ReadonlySet<string>>(new Set())
	/** What the last Next was refused with, or null. */
	refusal = $state<SetupRefusal | null>(null)
	/** Whether the phone's picture sheet is open. */
	sheetOpen = $state(false)

	/** The people the form shows: what this tab holds, else the Snapshot's read-back. */
	peopleOf(snapshot: Snapshot): readonly SetupPerson[] {
		return this.people ?? startAnswersOf(snapshot).people
	}

	/** One person's answered field, from the seed the page showed; a value the person holds is no write. */
	change(seed: readonly SetupPerson[], id: string, change: PersonChange): void {
		if (seed.some((one) => one.id === id && holdsChange(one, change))) return
		this.refusal = null
		this.people = changePerson(seed, id, change)
	}

	/** A gender, a relation or a birth date moves the life guess while the select is untouched; a name never does. */
	setGender(seed: readonly SetupPerson[], id: string, gender: SetupGender, asOf: string): void {
		const change = changeWithLife(seed, id, { gender }, this.lifeTouched.has(id), asOf)
		if (change !== null) this.change(seed, id, change)
	}

	setRelation(
		seed: readonly SetupPerson[],
		id: string,
		relation: SetupRelation,
		asOf: string,
	): void {
		const change = changeWithLife(seed, id, { relation }, this.lifeTouched.has(id), asOf)
		if (change !== null) this.change(seed, id, change)
	}

	setBorn(seed: readonly SetupPerson[], id: string, born: string, asOf: string): void {
		const change = changeWithLife(seed, id, { born }, this.lifeTouched.has(id), asOf)
		if (change !== null) this.change(seed, id, change)
	}

	/** The life select, which a later gender leaves alone. */
	setLife(seed: readonly SetupPerson[], id: string, lifeExpectancy: number): void {
		this.lifeTouched = new Set([...this.lifeTouched, id])
		this.change(seed, id, { lifeExpectancy })
	}

	/** Adds the one partner, and nothing once one exists. */
	addPartner(seed: readonly SetupPerson[], asOf: string): void {
		this.refusal = null
		this.people = addPartner(seed, asOf)
	}

	/** Adds a dependent of the chosen relation, counting the stored ids so a removed person's id is never reissued. */
	addDependent(seed: readonly SetupPerson[], relation: SetupRelation, snapshot: Snapshot): void {
		this.refusal = null
		const storedIds = startAnswersOf(snapshot).people.map((person) => person.id)
		this.people = addDependent(seed, relation, snapshot.params.asOf, storedIds)
	}

	/** Removes a person the form shows a Remove on; the holder stays. */
	remove(seed: readonly SetupPerson[], id: string): void {
		this.refusal = null
		this.people = removePerson(seed, id)
		this.lifeTouched = new Set([...this.lifeTouched].filter((one) => one !== id))
	}

	/** Sends step You's people with the rest of the answers unchanged, then opens Work; a refusal stays on the page. */
	async save(snapshot: Snapshot): Promise<void> {
		if (editSession.token === null || editSession.busy) return
		this.refusal = null
		const body = bodyWithPeople(startAnswersOf(snapshot), this.peopleOf(snapshot))
		const checked = setupEditSchema.safeParse(body)
		if (!checked.success) {
			this.refusal = problemOf(checked.error, body)
			return
		}
		if (await editSession.run(checked.data, "form", { snapshot, live: true })) {
			// The tab's people are this visit's, unless the save landed unread: a return to You then shows what landed.
			if (!editSession.savedUnread) {
				this.people = null
				this.lifeTouched = new Set()
			}
			await goto("/start/work/")
			return
		}
		this.refusal = setupRefusal(
			editSession.failure,
			editSession.error,
			setupWrittenOf(checked.data),
		)
		editSession.clear()
	}

	/** Forgets everything, so the next visit starts from the Snapshot again. */
	reset(): void {
		this.people = null
		this.lifeTouched = new Set()
		this.refusal = null
		this.sheetOpen = false
	}
}

/** The one step You of the page. */
export const startYou = new StartYouSession()
