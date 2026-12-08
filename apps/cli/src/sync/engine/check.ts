import {
	currentKeyOf,
	decryptRecord,
	fromHex,
	type PulledChange,
	type RecordPlaintext,
	receive,
	toHex,
	checkChange as validityOf,
	verifyChange,
} from "@trajectonomics/sync-core"
import { fieldsOf, kindOf } from "./fields"
import { codeOf, keyOf } from "./keys"
import type { Keys, Working } from "./state"
import type { Candidate, Deps, QuarantinedChange } from "./types"

/** What the check of one pulled change decided: a refusal, a candidate to settle, or a quarantine. `key` is set once it decrypted. */
export type Checked = {
	readonly seq: number
	readonly key?: string
	readonly refused?: string
	readonly candidate?: Candidate
	readonly quarantine?: QuarantinedChange
}

/** Checks one change in the order the spec gives: author and signature, epoch, decryption, fields, clocks. A throw is a refusal. */
export function checkChange(d: Working, ctx: Deps, change: PulledChange): Checked {
	try {
		return checkedOf(d, ctx, change)
	} catch (error) {
		return { seq: change.seq, refused: codeOf(error) }
	}
}

function checkedOf(d: Working, ctx: Deps, change: PulledChange): Checked {
	const { seq, author } = change
	const refusal = authorProblem(d, change)
	if (refusal !== undefined) return { seq, refused: refusal }
	const keys = d.keys.get(change.epoch)
	if (keys === undefined) return { seq, refused: "unknown-epoch" }
	const plaintext = decrypt(d, change, keys)
	if (typeof plaintext === "string") return { seq, refused: plaintext }
	return inspect(d, ctx, seq, author, plaintext)
}

/** The refusal for a change whose author is not a writer at the current head, or whose signature does not verify. */
function authorProblem(d: Working, change: PulledChange): string | undefined {
	const { author } = change
	const key = currentKeyOf(d.logState, author)
	const verified =
		key !== undefined &&
		verifyChange({
			publicKey: key,
			signature: change.signature,
			spaceId: fromHex(d.spaceId),
			author,
			epoch: change.epoch,
			logHead: change.log_head,
			blindId: change.blind_id,
			ciphertext: change.ciphertext,
			cause: change.cause,
		})
	const validity = validityOf(
		{ author, logHead: toHex(change.log_head), verified },
		d.logState,
		d.knownHeads,
	)
	if (validity.valid) return undefined
	return key !== undefined && !verified ? "bad-signature" : "not-a-writer"
}

function decrypt(d: Working, change: PulledChange, keys: Keys): RecordPlaintext | string {
	try {
		return decryptRecord({
			spaceKey: keys.spaceKey,
			indexKey: keys.indexKey,
			spaceId: fromHex(d.spaceId),
			epoch: change.epoch,
			blindId: change.blind_id,
			ciphertext: change.ciphertext,
		})
	} catch (error) {
		return codeOf(error)
	}
}

/** The candidate a decrypted record makes, or a quarantine when its clocks are too far ahead. */
function inspect(
	d: Working,
	ctx: Deps,
	seq: number,
	author: string,
	plaintext: RecordPlaintext,
): Checked {
	const fields = fieldsOf(plaintext.fields)
	if (fields === undefined) return { seq, refused: "invalid-input" }
	const record = { type: plaintext.type, id: plaintext.id, fields }
	const key = keyOf(plaintext.type, plaintext.id)
	const accepted = Object.values(fields).every(
		([, clock]) => receive(d.clock, clock, ctx.nowMs).accepted,
	)
	if (!accepted) return { seq, key, refused: "clock-ahead", quarantine: { seq, author, record } }
	const kind = kindOf(d.records.get(key), fields)
	return { seq, key, candidate: { seq, author, kind, record } }
}
