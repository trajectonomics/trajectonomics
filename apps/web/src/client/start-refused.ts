/** A refused save's re-read Snapshot (design I): the drafts move onto its hashes, so a retry sends the person's answers. */
import type { Snapshot } from "../lib/contract"
import { setupAnswersOf } from "../lib/view/start/answers"

/** The hashes a step stamps its drafts with. */
export interface DraftHashes {
	readonly contentHash: string | null
	readonly householdHash: string | null
}

/** The drafts re-stamped with a refused save's re-read Snapshot, instead of being dropped for its moved hashes. */
export function restampDrafts<T extends DraftHashes>(
	drafts: T | null,
	refused: Snapshot | null,
): T | null {
	if (drafts === null || refused === null) return drafts
	return { ...drafts, ...setupAnswersOf(refused).expect }
}
