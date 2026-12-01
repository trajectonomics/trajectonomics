/**
 * Step Spending's edits, apart from its state so each source file stays short: one category's amount or owner, the
 * free rows a person adds and removes, and one dependent's cost. Nothing is written here.
 */
import type { Snapshot } from "../lib/contract"
import { setupAnswersOf } from "../lib/view/start/answers"
import { defaultOwner, hasPartnerOf, type SpendFreeRow } from "../lib/view/start/spend"
import { nextCostId } from "../lib/view/start/work-ids"
import type { SetupOwner } from "../lib/view/start/you"
import type { StartSpendSession } from "./start-spend.svelte.js"
import { idsOf } from "./start-spend-dependent.js"

/** One edit of a category row: a field the caller leaves out is unchanged. */
export interface CategoryChange {
	readonly amount?: string
	readonly owner?: SetupOwner
}

/** One edit of a free row. */
export interface FreeChange {
	readonly label?: string
	readonly amount?: string
	readonly frequency?: "monthly" | "annual"
	readonly owner?: SetupOwner
}

/** Sets one category's amount or owner, giving the row an id the first time it holds an amount. */
export function setCategory(
	session: StartSpendSession,
	snapshot: Snapshot,
	name: string,
	change: CategoryChange,
): void {
	session.refusal = null
	session.problems = new Map()
	session.edit(snapshot, (drafts) => {
		let issued = drafts.issued
		const categories = drafts.answers.categories.map((row) => {
			if (row.name !== name) return row
			const next = { ...row, ...change }
			if (next.id !== null || next.amount.trim() === "") return next
			const id = nextCostId(idsOf(snapshot, drafts))
			issued = [...issued, id]
			return { ...next, id }
		})
		return { ...drafts, issued, answers: { ...drafts.answers, categories } }
	})
}

/** Adds an empty monthly row, answering the id it took so the form can put the caret in its name. */
export function addFree(session: StartSpendSession, snapshot: Snapshot): `out-${number}` {
	session.refusal = null
	session.problems = new Map()
	let added: `out-${number}` = "out-1"
	session.edit(snapshot, (drafts) => {
		const id = nextCostId(idsOf(snapshot, drafts))
		added = id
		const owner = defaultOwner(hasPartnerOf(setupAnswersOf(snapshot).people))
		const row: SpendFreeRow = {
			id,
			label: "",
			amount: "",
			frequency: "monthly",
			owner,
			until: null,
			order: -1,
		}
		return {
			...drafts,
			issued: [...drafts.issued, id],
			answers: { ...drafts.answers, free: [...drafts.answers.free, row] },
		}
	})
	return added
}

/** One free row changed. */
export function setFree(
	session: StartSpendSession,
	snapshot: Snapshot,
	id: string,
	change: FreeChange,
): void {
	session.refusal = null
	session.problems = new Map([...session.problems].filter(([key]) => key !== id))
	session.edit(snapshot, (drafts) => ({
		...drafts,
		answers: {
			...drafts.answers,
			free: drafts.answers.free.map((row) => (row.id === id ? { ...row, ...change } : row)),
		},
	}))
}

/** A free row removed. */
export function removeFree(session: StartSpendSession, snapshot: Snapshot, id: string): void {
	session.refusal = null
	session.edit(snapshot, (drafts) => ({
		...drafts,
		answers: { ...drafts.answers, free: drafts.answers.free.filter((row) => row.id !== id) },
	}))
	session.problems = new Map([...session.problems].filter(([key]) => key !== id))
}
