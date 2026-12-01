/**
 * Step Work's pot edits: all together sends no pot, and each our own draws one amount per adult. Nothing is written.
 */
import type { Snapshot } from "../lib/contract"
import type { PotDraft } from "../lib/view/start/work"
import { startAnswersOf } from "./setup-retry.svelte.js"
import type { StartWorkSession } from "./start-work.svelte.js"

/** All together sends no pot; each our own draws one row per adult, with the stored amounts kept. */
export function setPotMode(
	session: StartWorkSession,
	snapshot: Snapshot,
	mode: "together" | "separate",
): void {
	session.refusal = null
	session.problems = new Map()
	if (mode === "together") {
		session.edit(snapshot, (drafts) => ({ ...drafts, pot: null }))
		return
	}
	const stored = startAnswersOf(snapshot).pot ?? []
	const rows = session.adultsOf(snapshot).map((adult) => ({
		person: adult.id,
		amount: stored.find((entry) => entry.person === adult.id)?.amount ?? "",
	}))
	session.edit(snapshot, (drafts) => ({ ...drafts, pot: rows }))
}

/** One pot amount, and the problem it had being cleared. */
export function setPotAmount(
	session: StartWorkSession,
	snapshot: Snapshot,
	seed: readonly PotDraft[],
	person: string,
	amount: string,
): void {
	session.refusal = null
	session.problems = new Map([...session.problems].filter(([key]) => key !== `pot-${person}`))
	session.edit(snapshot, (drafts) => ({
		...drafts,
		pot: seed.map((entry) => (entry.person === person ? { ...entry, amount } : entry)),
	}))
}
