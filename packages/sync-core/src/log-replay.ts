import { toHex } from "./bytes"
import { bodyIsValid } from "./log-body"
import { entryHash, GENESIS_PREV_HASH, type LogEntry } from "./log-entry"
import { planEntry, planGenesis } from "./log-plan"
import { entryShapeOk } from "./log-shape"
import type { LogState, Plan, ReplayProblem } from "./log-state"

/** Either the state a valid log leaves, or the first entry that breaks it and why. */
export type ReplayResult =
	| { readonly ok: true; readonly state: LogState }
	| { readonly ok: false; readonly at: number; readonly problem: ReplayProblem }

/**
 * Replays a space's membership log from genesis (ADR 0004, decisions 2 and 3). Each entry must
 * chain to the head before it, be signed by its author's current key, be allowed by its author's
 * role, and carry the epoch, commitment and envelope hash its kind requires. `at` is the failing
 * entry's `n`, or its position when `n` is not a number. The empty log has no entry, so `at` is -1.
 * Hostile input yields a problem, never a throw.
 */
export function replayLog(entries: readonly LogEntry[]): ReplayResult {
	if (entries.length === 0) return { ok: false, at: -1, problem: "no-genesis" }
	let state: LogState | undefined
	for (const [index, raw] of entries.entries()) {
		const next = stepOf(state, raw)
		if (typeof next === "string") return { ok: false, at: positionOf(raw, index), problem: next }
		state = next
	}
	return { ok: true, state: state as LogState }
}

function stepOf(state: LogState | undefined, raw: unknown): LogState | ReplayProblem {
	if (!entryShapeOk(raw)) return "bad-shape"
	const link = linkProblem(state, raw)
	if (link !== undefined) return link
	if (!bodyIsValid(raw.kind, raw.body)) return "bad-body"
	const outcome = state === undefined ? planGenesis(raw) : planEntry(state, raw)
	if (typeof outcome === "string") return outcome
	return finish(outcome, raw)
}

function linkProblem(state: LogState | undefined, entry: LogEntry): ReplayProblem | undefined {
	if (state === undefined) {
		if (entry.kind !== "genesis") return "no-genesis"
		if (entry.n !== 0) return "bad-n"
		return entry.prev_hash === GENESIS_PREV_HASH ? undefined : "bad-prev-hash"
	}
	if (entry.space_id !== state.space_id) return "wrong-space"
	if (entry.n !== state.n + 1) return "bad-n"
	return entry.prev_hash === state.head ? undefined : "bad-prev-hash"
}

/** The epoch, commitment and envelope checks, then the state with this entry's head. */
function finish(plan: Plan, entry: LogEntry): LogState | ReplayProblem {
	const epoch = plan.state.epoch + (plan.startsEpoch ? 1 : 0)
	if (entry.epoch !== epoch) return "bad-epoch"
	if ((entry.key_commit !== undefined) !== plan.startsEpoch) return "bad-key-commit"
	if ((entry.envelopes_hash !== undefined) !== plan.envelopes) return "bad-envelopes-hash"
	const commitments =
		entry.key_commit === undefined
			? plan.state.commitments
			: [...plan.state.commitments, { epoch, key_commit: entry.key_commit }]
	return { ...plan.state, epoch, n: entry.n, head: toHex(entryHash(entry)), commitments }
}

function positionOf(raw: unknown, index: number): number {
	const n = typeof raw === "object" && raw !== null && "n" in raw ? raw.n : undefined
	return typeof n === "number" && Number.isSafeInteger(n) ? n : index
}
