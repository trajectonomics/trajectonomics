import { concernedBy } from "./cause-concern"
import { stateOf } from "./cause-state"
import { bodyKeys, bodyText } from "./log-body"
import type { LogEntry } from "./log-entry"
import { canWrite, isAdministrator } from "./log-rules"
import { type LogState, memberOf } from "./log-state"

/**
 * A push's `cause`: a log entry number or `"restore"`, the pusher, the record's previous author, the
 * number of the log head that previous change was signed at, and the number of the head this change
 * is signed at.
 */
export type CauseClaim = {
	readonly cause: number | "restore"
	readonly pusher: string
	readonly previousAuthor: string
	readonly previousHeadN: number
	readonly newHeadN: number
}

/**
 * Whether a push may skip the mass-change hold and the rate limit through its `cause` (ADR 0002,
 * decision 4). A `restore` needs an owner or admin at the head. A log entry number needs the
 * previous change to be signed before that entry and the new change at or after it but no later
 * than the log's head, so a re-sign cannot be replayed from before the entry. Then one of: a `remove`, a write-removing `set-role` or
 * a `rotate` that the owner or an admin at the head wrote and that concerns the previous author; or
 * a `key-change` that replaced the pusher's own Ed25519 key, by a pusher who writes at the head. A
 * change of the X25519 key alone leaves every signature valid, so it opens no exemption.
 *
 * Callers must first run `replayLog(entries, { spaceId, remembered })`. `checkCause` refuses a log
 * that does not replay, but it takes the space from the first entry and does not check the
 * remembered head, so it trusts the caller for both.
 */
export function checkCause(claim: CauseClaim, entries: readonly LogEntry[]): boolean {
	const head = stateOf(entries)
	if (head === undefined) return false
	if (claim.cause === "restore") return administers(head, claim.pusher)
	const index = claim.cause
	if (!bracketsEntry(claim, index, head.n)) return false
	const entry = entries[index]
	if (entry === undefined) return false
	if (entry.kind === "key-change") return ownKeyChange(entries, index, claim, head)
	return (
		administers(head, claim.pusher) &&
		entry.author === claim.pusher &&
		concernedBy(entries, index, claim.previousAuthor)
	)
}

function bracketsEntry(claim: CauseClaim, index: number, headN: number): boolean {
	return (
		Number.isSafeInteger(index) &&
		Number.isSafeInteger(claim.previousHeadN) &&
		claim.previousHeadN < index &&
		Number.isSafeInteger(claim.newHeadN) &&
		claim.newHeadN >= index &&
		claim.newHeadN <= headN
	)
}

/** A key-change that really replaced the member's signing key, re-signed by that member. */
function ownKeyChange(
	entries: readonly LogEntry[],
	index: number,
	claim: CauseClaim,
	head: LogState,
): boolean {
	const entry = entries[index] as LogEntry
	const member = bodyText(entry.body, "account_id")
	const prior = stateOf(entries.slice(0, index))
	const before = prior === undefined ? undefined : memberOf(prior, member)
	if (before === undefined) return false
	const replaced = before.public_keys.ed25519 !== bodyKeys(entry.body).ed25519
	return (
		replaced && claim.pusher === member && claim.previousAuthor === member && writes(head, member)
	)
}

function administers(state: LogState, accountId: string): boolean {
	const role = memberOf(state, accountId)?.role
	return role !== undefined && isAdministrator(role)
}

function writes(state: LogState, accountId: string): boolean {
	const role = memberOf(state, accountId)?.role
	return role !== undefined && canWrite(role)
}
