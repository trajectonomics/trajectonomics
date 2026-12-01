import { goto } from "$app/navigation"
import type { Snapshot } from "../lib/contract"
import { setupEditSchema } from "../lib/edit/setup-edit"
import { type SetupRefusal, setupRefusal } from "../lib/edit/setup-refusal"
import { setupAnswersOf } from "../lib/view/start/answers"
import { defaultLife } from "../lib/view/start/defaults"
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
import { editSession } from "./edit.svelte.js"

/**
 * Step You of this tab: the people the form edits, the life guesses a gender moves only while untouched, and the
 * one `save-setup` Next sends. Nothing is stored, so a reload reads the answers back from the ledger. The write
 * path is `edit.svelte.ts`.
 */
class StartYouSession {
	/** The people as they stand in this tab, or null before anyone touched them: the Snapshot's answers then. */
	people = $state<readonly SetupPerson[] | null>(null)
	/** The people whose life select the person changed, which a later gender does not move. */
	private lifeTouched = $state<ReadonlySet<string>>(new Set())
	/** What the last Next was refused with, or null. */
	refusal = $state<SetupRefusal | null>(null)
	/** Whether the phone's picture sheet is open. */
	sheetOpen = $state(false)

	/** The people the form shows: what this tab holds, else the Snapshot's read-back. */
	peopleOf(snapshot: Snapshot): readonly SetupPerson[] {
		return this.people ?? setupAnswersOf(snapshot).people
	}

	/** One person's answered field, from the seed the page showed; a value the person holds is no write. */
	change(seed: readonly SetupPerson[], id: string, change: PersonChange): void {
		if (seed.some((one) => one.id === id && holdsChange(one, change))) return
		this.refusal = null
		this.people = changePerson(seed, id, change)
	}

	/** A gender moves the life guess only while that person's life select is untouched. */
	setGender(seed: readonly SetupPerson[], id: string, gender: SetupGender, asOf: string): void {
		const person = seed.find((one) => one.id === id)
		if (person === undefined) return
		const life = this.lifeTouched.has(id)
			? {}
			: { lifeExpectancy: defaultLife({ ...person, role: person.role, gender, asOf }) }
		this.change(seed, id, { gender, ...life })
	}

	/** A dependent's relation moves the life guess the same way a gender does, while the select is untouched. */
	setRelation(
		seed: readonly SetupPerson[],
		id: string,
		relation: SetupRelation,
		asOf: string,
	): void {
		const person = seed.find((one) => one.id === id)
		if (person === undefined) return
		const life = this.lifeTouched.has(id)
			? {}
			: { lifeExpectancy: defaultLife({ ...person, role: person.role, relation, asOf }) }
		this.change(seed, id, { relation, ...life })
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
		const storedIds = setupAnswersOf(snapshot).people.map((person) => person.id)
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
		const body = bodyWithPeople(setupAnswersOf(snapshot), this.peopleOf(snapshot))
		const checked = setupEditSchema.safeParse(body)
		if (!checked.success) {
			this.refusal = problemOf(checked.error, body)
			return
		}
		if (await editSession.run(checked.data)) {
			// The tab's people are this visit's: a step visited again reads the answers back from the ledger.
			this.people = null
			this.lifeTouched = new Set()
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
