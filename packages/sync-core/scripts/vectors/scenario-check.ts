import { receive } from "../../src/clock"
import {
	checkChange,
	currentKeyOf,
	decryptRecord,
	fromHex,
	type PulledChange,
	type RecordPlaintext,
	SyncError,
	toHex,
	verifyChange,
} from "../../src/index"
import type { RecordState } from "../../src/merge"
import { fieldsOf } from "./scenario-fields"
import {
	type Candidate,
	type Checked,
	type Device,
	type Fields,
	type Keys,
	type Kind,
	keyOf,
} from "./scenario-state"

/** The most changes that may wait at once. Past it a waiting refusal is only a refusal (the CLI's MAX_WAITING). */
export const MAX_WAITING = 1000

/** Checks one change of a pull in the order the spec gives: author, epoch, record, fields, clocks. */
export function checkOne(device: Device, change: PulledChange): Checked {
	const { seq } = change
	const refusal = authorProblem(device, change)
	if (refusal !== undefined) return { seq, refused: refusal }
	const keys = device.keys.get(change.epoch)
	if (keys === undefined) return { seq, refused: "unknown-epoch" }
	const plaintext = decrypt(device, change, keys)
	if (typeof plaintext === "string") return { seq, refused: plaintext }
	return inspect(device, change, plaintext)
}

/**
 * A refusal waits rather than fails for good only when this device may be behind (ADR-0095 §8): an epoch
 * whose envelope has not arrived, or a member of this device's log whose change names a log head the
 * device has never seen. Any other refusal is for good, so a relay can't park a record with a change it
 * invented.
 */
export function waits(device: Device, change: PulledChange, refused: string): boolean {
	if (refused === "unknown-epoch") return true
	return (
		refused === "not-a-writer" &&
		currentKeyOf(device.logState, change.author) !== undefined &&
		!device.knownHeads.includes(toHex(change.log_head))
	)
}

/** The refusal for a change whose author is not a writer, or whose signature does not verify under its key. */
function authorProblem(device: Device, change: PulledChange): string | undefined {
	const { author } = change
	const key = currentKeyOf(device.logState, author)
	const verified =
		key !== undefined &&
		verifyChange({
			publicKey: key,
			signature: change.signature,
			spaceId: fromHex(device.start.spaceId),
			author,
			epoch: change.epoch,
			logHead: change.log_head,
			blindId: change.blind_id,
			ciphertext: change.ciphertext,
			cause: change.cause,
		})
	const validity = checkChange(
		{ author, logHead: toHex(change.log_head), verified },
		device.logState,
		device.knownHeads,
	)
	if (validity.valid) return undefined
	return key !== undefined && !verified ? "bad-signature" : "not-a-writer"
}

function decrypt(device: Device, change: PulledChange, keys: Keys): RecordPlaintext | string {
	try {
		return decryptRecord({
			spaceKey: keys.spaceKey,
			indexKey: keys.indexKey,
			spaceId: fromHex(device.start.spaceId),
			epoch: change.epoch,
			blindId: change.blind_id,
			ciphertext: change.ciphertext,
		})
	} catch (error) {
		if (error instanceof SyncError) return error.code
		throw error
	}
}

/** The candidate a decrypted record makes, or the refusal of its fields or its clocks. The change's cause travels with both. */
function inspect(device: Device, change: PulledChange, plaintext: RecordPlaintext): Checked {
	const { seq, author, cause } = change
	const fields = fieldsOf(plaintext.fields)
	if (fields === undefined) return { seq, refused: "invalid-input" }
	const record: RecordState = { type: plaintext.type, id: plaintext.id, fields }
	const accepted = Object.values(fields).every(
		([, clock]) => receive(device.clock, clock, device.nowMs).accepted,
	)
	const quarantine = { seq, author, blind: toHex(change.blind_id), record, cause }
	if (!accepted) return { seq, refused: "clock-ahead", quarantine }
	const local = device.records.get(keyOf(record.type, record.id))
	const candidate: Candidate = { seq, author, kind: kindOf(local, fields), record, cause }
	return { seq, candidate }
}

/** A create when the device holds no such record, a delete when the change sets `deleted` and the record did not, else a change. */
export function kindOf(local: RecordState | undefined, fields: Fields): Kind {
	if (local === undefined) return "create"
	return deletes(fields) && !deletes(local.fields) ? "delete" : "change"
}

const deletes = (fields: Fields): boolean => fields["deleted"]?.[0] === true
