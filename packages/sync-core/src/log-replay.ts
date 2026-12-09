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

/** What a device remembers of its space: the head it last saw, at entry number `n` (ADR 0004, decision 3). */
export type Remembered = { readonly n: number; readonly head: string }

/** The space every entry must belong to, and the head a device remembers, when it has one. */
export type ReplayOptions = { readonly spaceId: string; readonly remembered?: Remembered }

/**
 * Replays a space's membership log from genesis (ADR 0004, decisions 2 and 3). Every entry must
 * belong to `spaceId`, chain to the head before it, be signed by its author's current key, be
 * allowed by its author's role, and carry the epoch, commitment and envelope hash its kind requires.
 * With `remembered`, the log must also hold that head at that `n`, or the log has been truncated,
 * rewound or replaced. `at` is the failing entry's `n`, or its position when `n` is not a number.
 * The empty log has no entry, so `at` is -1. Hostile input yields a problem, never a throw.
 */
export function replayLog(entries: readonly LogEntry[], options: ReplayOptions): ReplayResult {
	if (entries.length === 0) return { ok: false, at: -1, problem: "no-genesis" }
	let state: LogState | undefined
	for (const [index, raw] of entries.entries()) {
		const step = applyEntry(state, raw, options.spaceId)
		if (!step.ok) return { ok: false, at: positionOf(raw, index), problem: step.problem }
		state = step.state
	}
	const remembered = options.remembered
	if (remembered !== undefined && !holds(entries, remembered)) {
		return { ok: false, at: remembered.n, problem: "forked" }
	}
	return { ok: true, state: state as LogState }
}

function holds(entries: readonly LogEntry[], remembered: Remembered): boolean {
	const entry = entries[remembered.n]
	return entry !== undefined && toHex(entryHash(entry)) === remembered.head
}

/** What one entry's checks leave: the state after it, or the code that refuses it. */
export type StepResult =
	| { readonly ok: true; readonly state: LogState }
	| { readonly ok: false; readonly problem: ReplayProblem }

/**
 * One entry's checks against the state before it, which `replayLog` runs for each entry in turn (ADR
 * 0004, decisions 2 and 3): the shape, the space, the link to the head before it (`state` is
 * `undefined` only for the genesis entry), the body, the author's role and signature, and the epoch,
 * `key_commit` and `envelopes_hash` the kind requires. ADR 0010, decision 5 has `authorEntry` run each
 * entry it writes through this function before it returns the entry.
 */
export function applyEntry(state: LogState | undefined, raw: unknown, spaceId: string): StepResult {
	if (!entryShapeOk(raw)) return refused("bad-shape")
	if (raw.space_id !== spaceId) return refused("wrong-space")
	const link = linkProblem(state, raw)
	if (link !== undefined) return refused(link)
	if (!bodyIsValid(raw.kind, raw.body)) return refused("bad-body")
	const outcome = state === undefined ? planGenesis(raw) : planEntry(state, raw)
	if (typeof outcome === "string") return refused(outcome)
	const next = finish(outcome, raw)
	return typeof next === "string" ? refused(next) : { ok: true, state: next }
}

function refused(problem: ReplayProblem): { readonly ok: false; readonly problem: ReplayProblem } {
	return { ok: false, problem }
}

function linkProblem(state: LogState | undefined, entry: LogEntry): ReplayProblem | undefined {
	if (state === undefined) {
		if (entry.kind !== "genesis") return "no-genesis"
		if (entry.n !== 0) return "bad-n"
		return entry.prev_hash === GENESIS_PREV_HASH ? undefined : "bad-prev-hash"
	}
	if (entry.n !== state.n + 1) return "bad-n"
	return entry.prev_hash === state.head ? undefined : "bad-prev-hash"
}

/** The epoch, commitment and envelope checks, then the state with this entry's head. A new epoch clears the leavers. */
function finish(plan: Plan, entry: LogEntry): LogState | ReplayProblem {
	const epoch = plan.state.epoch + (plan.startsEpoch ? 1 : 0)
	if (entry.epoch !== epoch) return "bad-epoch"
	if ((entry.key_commit !== undefined) !== plan.startsEpoch) return "bad-key-commit"
	if ((entry.envelopes_hash !== undefined) !== plan.envelopes) return "bad-envelopes-hash"
	const commitments =
		entry.key_commit === undefined
			? plan.state.commitments
			: [...plan.state.commitments, { epoch, key_commit: entry.key_commit }]
	const rotationPending = plan.startsEpoch ? [] : plan.state.rotationPending
	return {
		...plan.state,
		epoch,
		n: entry.n,
		head: toHex(entryHash(entry)),
		commitments,
		rotationPending,
	}
}

function positionOf(raw: unknown, index: number): number {
	const n = typeof raw === "object" && raw !== null && "n" in raw ? raw.n : undefined
	return typeof n === "number" && Number.isSafeInteger(n) ? n : index
}
