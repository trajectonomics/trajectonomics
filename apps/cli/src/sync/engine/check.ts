import {
	currentKeyOf,
	type PulledChange,
	type RecordPlaintext,
	receive,
	toHex,
} from "@trajectonomics/sync-core"
import { authorProblem, decrypt } from "./check-steps"
import { fieldsOf, kindOf } from "./fields"
import { codeOf, keyOf } from "./keys"
import type { Working } from "./state"
import type { Candidate, Deps, QuarantinedChange, WaitingChange } from "./types"

/** What the check of one pulled change decided: a refusal, a candidate to settle, a quarantine or a wait. `key` is set once it decrypted. */
export type Checked = {
	readonly seq: number
	readonly key?: string
	readonly refused?: string
	readonly candidate?: Candidate
	readonly quarantine?: QuarantinedChange
	readonly waiting?: WaitingChange
}

/** Checks one change in the order the spec gives: author and signature, epoch, decryption, fields, clocks. A throw is a refusal, and a waiting refusal keeps the change. */
export function checkChange(d: Working, ctx: Deps, change: PulledChange): Checked {
	const checked = checkedOrRefused(d, ctx, change)
	if (!waits(d, change, checked.refused)) return checked
	return { ...checked, waiting: { seq: change.seq, blind: toHex(change.blind_id), change } }
}

/** The most changes that may wait at once; past it a waiting refusal is a refusal for good. */
export const MAX_WAITING = 1000

/**
 * A refusal waits rather than fails for good only when this device may be behind (ADR-0095 §8): an
 * epoch whose envelope has not arrived, or a member of this device's log who doesn't write at a head
 * the log doesn't hold yet. An author the log has never listed, or one who doesn't write at a head
 * the device knows (a removed member, T7, T14), is refused for good, so a relay can't park a record
 * with a change it invented. The list is capped, so it can't grow without bound either.
 */
function waits(d: Working, change: PulledChange, refused: string | undefined): boolean {
	if (refused === "unknown-epoch") return true
	return (
		refused === "not-a-writer" &&
		currentKeyOf(d.logState, change.author) !== undefined &&
		!d.knownHeads.includes(toHex(change.log_head))
	)
}

function checkedOrRefused(d: Working, ctx: Deps, change: PulledChange): Checked {
	try {
		return checkedOf(d, ctx, change)
	} catch (error) {
		return { seq: change.seq, refused: codeOf(error) }
	}
}

function checkedOf(d: Working, ctx: Deps, change: PulledChange): Checked {
	const { seq } = change
	const refusal = authorProblem(d, change)
	if (refusal !== undefined) return { seq, refused: refusal }
	const keys = d.keys.get(change.epoch)
	if (keys === undefined) return { seq, refused: "unknown-epoch" }
	const plaintext = decrypt(d, change, keys)
	if (typeof plaintext === "string") return { seq, refused: plaintext }
	return inspect(d, ctx, change, plaintext)
}

/** The candidate a decrypted record makes, or a quarantine when its clocks are too far ahead. Each keeps the change's cause, when it has one. */
function inspect(d: Working, ctx: Deps, change: PulledChange, plaintext: RecordPlaintext): Checked {
	const { seq, author } = change
	const cause = change.cause === undefined ? {} : { cause: change.cause }
	const headIdx = d.knownHeads.indexOf(toHex(change.log_head))
	const headN = headIdx >= 0 ? { headN: headIdx } : {}
	const fields = fieldsOf(plaintext.fields)
	if (fields === undefined) return { seq, refused: "invalid-input" }
	const record = { type: plaintext.type, id: plaintext.id, fields }
	const key = keyOf(plaintext.type, plaintext.id)
	const accepted = Object.values(fields).every(
		([, clock]) => receive(d.clock, clock, ctx.nowMs).accepted,
	)
	if (!accepted) {
		const quarantine = { seq, author, blind: toHex(change.blind_id), record, ...cause, ...headN }
		return { seq, key, refused: "clock-ahead", quarantine }
	}
	const kind = kindOf(d.records.get(key), fields)
	return { seq, key, candidate: { seq, author, kind, record, ...cause, ...headN } }
}
