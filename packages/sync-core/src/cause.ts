import { bodyRole, bodyText } from "./log-body"
import type { LogEntry } from "./log-entry"
import { replayLog } from "./log-replay"
import { isAdministrator, takesRightAway } from "./log-rules"
import { memberOf } from "./log-state"

/** A push's `cause`: a log entry number or `"restore"`, the pusher, and the record's previous author. */
export type CauseClaim = {
	readonly cause: number | "restore"
	readonly pusher: string
	readonly previousAuthor: string
}

/**
 * Whether a push may skip the mass-change hold and the rate limit through its `cause` (ADR 0002,
 * decision 4). A `restore` needs an owner or admin at the head. A log entry number needs the
 * pusher to have written that entry, the entry to be a `remove`, a demoting `set-role`, the
 * `rotate` after a `leave`, or a `key-change`, and the record's previous author to be the member
 * that entry concerns.
 */
export function checkCause(claim: CauseClaim, entries: readonly LogEntry[]): boolean {
	const replay = replayLog(entries)
	if (!replay.ok) return false
	if (claim.cause === "restore") {
		const role = memberOf(replay.state, claim.pusher)?.role
		return role !== undefined && isAdministrator(role)
	}
	if (typeof claim.cause !== "number" || !Number.isSafeInteger(claim.cause)) return false
	const entry = entries[claim.cause]
	if (entry === undefined || entry.author !== claim.pusher) return false
	return concernedOf(entries, claim.cause, entry) === claim.previousAuthor
}

/** The member a log entry concerns when it is a re-sign's cause, or `undefined` when it cannot be one. */
function concernedOf(
	entries: readonly LogEntry[],
	index: number,
	entry: LogEntry,
): string | undefined {
	switch (entry.kind) {
		case "remove":
		case "key-change":
			return bodyText(entry.body, "account_id")
		case "set-role":
			return demotes(entries.slice(0, index), entry)
				? bodyText(entry.body, "account_id")
				: undefined
		case "rotate": {
			const previous = entries[index - 1]
			return previous?.kind === "leave" ? previous.author : undefined
		}
		default:
			return undefined
	}
}

/** True when the entry moves its member to a role with fewer rights, judged against the state before it. */
function demotes(before: readonly LogEntry[], entry: LogEntry): boolean {
	const replay = replayLog(before)
	const id = bodyText(entry.body, "account_id")
	const previous = replay.ok ? memberOf(replay.state, id)?.role : undefined
	return previous !== undefined && takesRightAway(previous, bodyRole(entry.body))
}
