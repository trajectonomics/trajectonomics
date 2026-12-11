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
import type { Device, Keys } from "./scenario-state"

/** The refusal for a change whose author is not a writer, or whose signature does not verify under its key. */
export function authorProblem(device: Device, change: PulledChange): string | undefined {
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

export function decrypt(
	device: Device,
	change: PulledChange,
	keys: Keys,
): RecordPlaintext | string {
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
