/**
 * The answers a refused `save-setup` sent, kept for its retry (web ADR 0053): the page shows what the person had and
 * sends it again under the hashes the refusal re-read, rather than saving the stripped household the partial write
 * left. The base is set only when the refusal says the re-read is exactly what this save's own writes left; a
 * successful save clears it, and a Snapshot that moved past its hashes drops it.
 */
import type { Snapshot } from "../lib/contract"
import type { EditInput } from "../lib/edit/edit"
import type { EditOutcome } from "../lib/edit/outcome"
import type { SetupBody } from "../lib/edit/setup-edit"
import { setupAnswersOf } from "../lib/view/start/answers"
import { SETUP_PLAN_NAME } from "../lib/view/start/setup"

/** The two hashes a save carries, as the Snapshot's plan states them; null for a ledger with no plan. */
export interface SetupHashes {
	readonly contentHash: string | null
	readonly householdHash: string | null
}

/** The body a refused save sent, and the hashes of the Snapshot the refusal re-read. */
interface RetryBase {
	readonly body: SetupBody
	readonly expect: SetupHashes
}

const kept = $state<{ base: RetryBase | null }>({ base: null })

/** The hashes of the setup plan a Snapshot states. */
export function setupHashesOf(snapshot: Snapshot): SetupHashes {
	const read = snapshot.reads.documents[SETUP_PLAN_NAME]
	const show = read?.ok === true ? read.data.scenario : null
	return { contentHash: show?.contentHash ?? null, householdHash: show?.householdHash ?? null }
}

function same(left: SetupHashes, right: SetupHashes): boolean {
	return left.contentHash === right.contentHash && left.householdHash === right.householdHash
}

/** The retry base while it belongs to this Snapshot; null once the Snapshot moved past its hashes. */
function retryBaseOf(snapshot: Snapshot): RetryBase | null {
	const base = kept.base
	return base !== null && same(base.expect, setupHashesOf(snapshot)) ? base : null
}

/** Whether the retry base belongs to this Snapshot, so a step's answers are the ones the refused save sent. */
export function retryBaseLive(snapshot: Snapshot): boolean {
	return retryBaseOf(snapshot) !== null
}

/** Every answer a step reads back: the refused save's body under the new hashes while it belongs here, else stored. */
export function startAnswersOf(snapshot: Snapshot): SetupBody {
	const base = retryBaseOf(snapshot)
	return base === null
		? setupAnswersOf(snapshot)
		: { ...base.body, asOf: snapshot.params.asOf, expect: { ...base.expect } }
}

/** A refusal, as the base's rules read it. */
type Refused = Extract<EditOutcome, { kind: "refused" }>

/**
 * Keeps the answers a refused save sent when the refusal says its re-read is exactly what this save's own writes left,
 * the plan did not change under it, and the body was built from the Snapshot the page held.
 */
export function keepRefusedAnswers(edit: EditInput, held: Snapshot, outcome: Refused): void {
	if (edit.kind !== "save-setup" || !outcome.resumable) return
	if (outcome.error.code === "scenario_changed" || outcome.snapshot === null) return
	if (!same(edit.expect, setupHashesOf(held))) return
	kept.base = { body: edit, expect: setupHashesOf(outcome.snapshot) }
}

/** Forgets the retry base: a successful save. */
export function forgetRetryBase(): void {
	kept.base = null
}

/** Drops the base as soon as a Snapshot's hashes differ from its `expect`, as when another process wrote. */
export function dropStaleRetryBase(snapshot: Snapshot): void {
	const base = kept.base
	if (base !== null && !same(base.expect, setupHashesOf(snapshot))) kept.base = null
}
