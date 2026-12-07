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

/** Checks one change of a pull in the order the spec gives: author, epoch, record, fields, clock. */
export function checkOne(device: Device, change: PulledChange): Checked {
	const { seq, author } = change
	const refusal = authorProblem(device, change)
	if (refusal !== undefined) return { seq, refused: refusal }
	const keys = device.keys.get(change.epoch)
	if (keys === undefined) return { seq, refused: "unknown-epoch" }
	const plaintext = decrypt(device, change, keys)
	if (typeof plaintext === "string") return { seq, refused: plaintext }
	return inspect(device, seq, author, plaintext)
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

/** The candidate a decrypted record makes, or the refusal of its fields or its clocks. */
function inspect(device: Device, seq: number, author: string, plaintext: RecordPlaintext): Checked {
	const fields = fieldsOf(plaintext.fields)
	if (fields === undefined) return { seq, refused: "invalid-input" }
	const accepted = Object.values(fields).every(
		([, clock]) => receive(device.clock, clock, device.start.nowMs).accepted,
	)
	if (!accepted) return { seq, refused: "clock-ahead" }
	const record: RecordState = { type: plaintext.type, id: plaintext.id, fields }
	const local = device.records.get(keyOf(record.type, record.id))
	const candidate: Candidate = { seq, author, kind: kindOf(local, fields), record }
	return { seq, candidate }
}

function kindOf(local: RecordState | undefined, fields: Fields): Kind {
	if (local === undefined) return "create"
	return deletes(fields) && !deletes(local.fields) ? "delete" : "change"
}

const deletes = (fields: Fields): boolean => fields["deleted"]?.[0] === true
