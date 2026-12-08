import { type PulledChange, type RecordPlaintext, receive, toHex } from "@trajectonomics/sync-core"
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

/** The refusals that wait rather than fail for good: an epoch whose envelope has not arrived, or an author the log does not write (ADR-0095 §8). */
const WAITING_REFUSALS: ReadonlySet<string> = new Set(["unknown-epoch", "not-a-writer"])

/** Checks one change in the order the spec gives: author and signature, epoch, decryption, fields, clocks. A throw is a refusal, and a waiting refusal keeps the change. */
export function checkChange(d: Working, ctx: Deps, change: PulledChange): Checked {
	const checked = checkedOrRefused(d, ctx, change)
	if (checked.refused === undefined || !WAITING_REFUSALS.has(checked.refused)) return checked
	return { ...checked, waiting: { seq: change.seq, blind: toHex(change.blind_id), change } }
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

/** The candidate a decrypted record makes, or a quarantine when its clocks are too far ahead. */
function inspect(d: Working, ctx: Deps, change: PulledChange, plaintext: RecordPlaintext): Checked {
	const { seq, author } = change
	const fields = fieldsOf(plaintext.fields)
	if (fields === undefined) return { seq, refused: "invalid-input" }
	const record = { type: plaintext.type, id: plaintext.id, fields }
	const key = keyOf(plaintext.type, plaintext.id)
	const accepted = Object.values(fields).every(
		([, clock]) => receive(d.clock, clock, ctx.nowMs).accepted,
	)
	if (!accepted) {
		const quarantine = { seq, author, blind: toHex(change.blind_id), record }
		return { seq, key, refused: "clock-ahead", quarantine }
	}
	const kind = kindOf(d.records.get(key), fields)
	return { seq, key, candidate: { seq, author, kind, record } }
}
