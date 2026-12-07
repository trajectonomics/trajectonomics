import { fromHex } from "./bytes"
import { LOG_HEAD_BYTES } from "./change"
import { SyncError } from "./errors"
import { hexOfLength } from "./log-entry"
import { canWrite } from "./log-rules"
import { type LogState, memberOf } from "./log-state"

/** A change as a device reads it: its author, the log head it names, and whether its signature verified. */
export type ChangeClaim = {
	readonly author: string
	readonly logHead: string
	readonly verified: boolean
}

export type Validity = {
	readonly valid: boolean
	readonly warnings: readonly "unknown-head"[]
}

/** The Ed25519 key a member signs with at the state's head, or `undefined` for a non-member. */
export function currentKeyOf(state: LogState, author: string): Uint8Array | undefined {
	const member = memberOf(state, author)
	return member === undefined ? undefined : fromHex(member.public_keys.ed25519)
}

/**
 * A change is valid only when its author holds a writing role at the device's current head and the
 * caller verified the signature under that author's current key (ADR 0004, decision 3). The head
 * the change names is never enough on its own: a removed member's old key still verifies, so the
 * role test runs against the current state. A head the device has never seen is a warning only.
 * Throws `invalid-input` for a malformed log head, which is not a change to judge at all.
 */
export function checkChange(
	claim: ChangeClaim,
	state: LogState,
	knownHeads: readonly string[],
): Validity {
	if (hexOfLength(claim.logHead, LOG_HEAD_BYTES) === undefined) {
		throw new SyncError("invalid-input", "a log head is 32 bytes of hex")
	}
	const role = memberOf(state, claim.author)?.role
	const valid = claim.verified && role !== undefined && canWrite(role)
	const warnings: "unknown-head"[] = knownHeads.includes(claim.logHead) ? [] : ["unknown-head"]
	return { valid, warnings }
}
