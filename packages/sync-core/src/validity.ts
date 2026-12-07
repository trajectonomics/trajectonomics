import { fromHex } from "./bytes"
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
 */
export function checkChange(
	claim: ChangeClaim,
	state: LogState,
	knownHeads: readonly string[],
): Validity {
	const role = memberOf(state, claim.author)?.role
	const valid = claim.verified && role !== undefined && canWrite(role)
	const warnings: "unknown-head"[] = knownHeads.includes(claim.logHead) ? [] : ["unknown-head"]
	return { valid, warnings }
}
