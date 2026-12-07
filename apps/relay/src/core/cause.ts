import {
	type CauseClaim,
	checkCause,
	type LogEntry,
	type PushChange,
	toBase64url,
	toHex,
} from "@trajectonomics/sync-core"
import { allEntries } from "./entries"
import type { SpaceView } from "./gate"
import type { SpaceStore } from "./ports"
import { type CoreResponse, type Deps, rejected } from "./request"

/** Per change: whether its `cause` passed (exempt from the rate limit), and whether it is a re-sign (a log entry number, exempt from the size cap too). */
export type Causes = { readonly exempt: readonly boolean[]; readonly resign: readonly boolean[] }

/**
 * Checks every `cause` the batch names (relay ADR 0001, decision 6). The first one that fails refuses
 * the batch. `checkCause` replays the log, so each distinct claim is checked once per batch.
 */
export function causesOf(
	changes: readonly PushChange[],
	view: SpaceView,
	deps: Deps,
): Causes | CoreResponse {
	const entries = changes.some((change) => change.cause !== undefined) ? allEntries(view.store) : []
	const passes = causeChecker(entries)
	const exempt: boolean[] = []
	const resign: boolean[] = []
	for (const [index, change] of changes.entries()) {
		if (change.cause === undefined) {
			exempt.push(false)
			resign.push(false)
			continue
		}
		const claim = claimOf(change, view.store, deps.caller, change.cause)
		if (claim === undefined || !passes(claim)) {
			return rejected("cause-refused", { index })
		}
		exempt.push(true)
		resign.push(typeof change.cause === "number")
	}
	return { exempt, resign }
}

/**
 * `checkCause` over one log, memoised by the fields that decide a claim (the pusher is the same for
 * the whole batch), so a batch replays the log once per distinct claim, not once per change.
 */
export function causeChecker(
	entries: readonly LogEntry[],
	check: (claim: CauseClaim, entries: readonly LogEntry[]) => boolean = checkCause,
): (claim: CauseClaim) => boolean {
	const checked = new Map<string, boolean>()
	return (claim) => {
		const key = [claim.cause, claim.previousAuthor, claim.previousHeadN, claim.newHeadN].join("|")
		const known = checked.get(key)
		if (known !== undefined) return known
		const ok = check(claim, entries)
		checked.set(key, ok)
		return ok
	}
}

/**
 * The claim a change makes, from the record's current change and the heads both name. A `restore`
 * on a new record is the caller's own. A head the log lacks makes the claim `undefined`: refused.
 */
function claimOf(
	change: PushChange,
	store: SpaceStore,
	caller: string,
	cause: number | "restore",
): CauseClaim | undefined {
	const newHeadN = store.headN(toHex(change.log_head))
	const previous = store.current(toBase64url(change.blind_id))
	if (newHeadN === undefined) return undefined
	if (previous === undefined) {
		return cause === "restore"
			? { cause, pusher: caller, previousAuthor: caller, previousHeadN: 0, newHeadN }
			: undefined
	}
	const previousHeadN = store.headN(previous.log_head)
	if (previousHeadN === undefined) return undefined
	return { cause, pusher: caller, previousAuthor: previous.author, previousHeadN, newHeadN }
}
