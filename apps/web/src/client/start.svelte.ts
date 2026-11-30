import type { EditInput } from "../lib/edit/edit"
import { editsShown } from "../lib/edit/shown"
import { checkAccount, type FieldProblems, type TakenName } from "../lib/view/start/form"
import { addRefusal, ledgerRefusal, type Refusal } from "../lib/view/start/refusal"
import { defaultName, type TileId } from "../lib/view/start/tiles"
import { editSession } from "./edit.svelte.js"
import { currentSearch } from "./location.svelte.js"

/** Whether the start screens may save: the server gave a token, and the page is not the Demo. */
export function startEditable(): boolean {
	return editSession.token !== null && editsShown(editSession.token, currentSearch())
}

/** What one Add came to, so the screen knows where focus goes next. */
export type AddOutcome = "added" | "invalid" | "refused" | "ignored"

/** The Welcome and Accounts screens' state: the draft, its problems, and what the last write said. */
class StartSession {
	/** Whether Accounts was shown in this visit, so Home bounces there once and no more. */
	accountsSeen = $state(false)
	tile = $state<TileId | null>(null)
	name = $state("")
	value = $state("")
	problems = $state<FieldProblems>({})
	refusal = $state<Refusal | null>(null)
	added = $state<string | null>(null)

	/** Opens a tile with its default name, or closes the one already open. */
	choose(id: TileId, names: readonly TakenName[]): void {
		if (this.tile === id) {
			this.close()
			return
		}
		this.tile = id
		this.name = defaultName(id, names)
		this.value = ""
		this.problems = {}
		this.refusal = null
		this.added = null
	}

	/** Closes the form and forgets its draft; the added sentence stays until the next tile. */
	close(): void {
		this.tile = null
		this.name = ""
		this.value = ""
		this.problems = {}
		this.refusal = null
	}

	/** Types a name, clearing the problem it had and any refusal. */
	setName(value: string): void {
		this.name = value
		const problems = { ...this.problems }
		delete problems.name
		this.problems = problems
		this.refusal = null
	}

	/** Types a value, clearing the problem it had and any refusal. */
	setValue(value: string): void {
		this.value = value
		const problems = { ...this.problems }
		delete problems.value
		this.problems = problems
		this.refusal = null
	}

	/** Forgets everything but `accountsSeen`. */
	reset(): void {
		this.close()
		this.added = null
	}

	/** Runs the one `create-ledger` Edit; a ledger another process made first is re-read, not refused. */
	async createLedger(): Promise<void> {
		if (editSession.token === null || editSession.busy) return
		this.refusal = null
		if (await editSession.run({ kind: "create-ledger" })) return
		const failure = editSession.failure
		if (failure?.code === "ledger_exists") {
			editSession.clear()
			if (await editSession.reread()) return
			this.refusal = ledgerRefusal(null, editSession.error)
			editSession.clear()
			return
		}
		this.refusal = ledgerRefusal(failure, editSession.error)
		editSession.clear()
	}

	/** Checks the draft and sends it as one `add-accounts` Edit; a refusal keeps the draft. */
	async add(asOf: string, names: readonly TakenName[]): Promise<AddOutcome> {
		const tile = this.tile
		if (tile === null || editSession.token === null) return "ignored"
		if (editSession.busy || editSession.savedUnread) return "ignored"
		const checked = checkAccount({ tile, name: this.name, value: this.value }, names)
		if (!checked.ok) {
			this.problems = checked.problems
			return "invalid"
		}
		const edit: EditInput = { kind: "add-accounts", date: asOf, accounts: [checked.row] }
		if (await editSession.run(edit)) {
			this.added = editSession.savedUnread ? null : checked.row.name
			this.close()
			return "added"
		}
		this.refusal = addRefusal(editSession.failure, editSession.error)
		editSession.clear()
		return "refused"
	}
}

/** The one start screen's state. */
export const startSession = new StartSession()
